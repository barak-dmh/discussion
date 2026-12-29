/**
 * Server-only reads for Communities & Groups (admin SDK).
 * Admin reads skip firestore.rules, so every load checks access in code with
 * `canRead` (which mirrors the rules) before returning messages.
 */
import { error } from '@sveltejs/kit';
import { Collections, Role, StatementType } from '@freedi/shared-types';
import type { Statement, StatementSubscription } from '@freedi/shared-types';
import type { UnreadGroup } from '$lib/badge';
import { withLines } from './messageBody';
import type { Suspended } from '$lib/groups/suspensions';
import { adminDb } from './firebaseAdmin';
import type { Removed } from '$lib/groups/removals';
import { removedFrom } from './removals';
import { suspensionOf } from './suspensions';
import { getStatement, toStatement, withTimeout } from './conversation';
import { votesOf } from './messageVotes';
import type { Votes } from '$lib/groups/votes';
import {
	TOP_PARENT,
	announcementsIdOf,
	branchPath,
	canCreateGroup,
	canPost,
	canReact,
	canRead,
	isActiveRole,
	isAdminRole,
	isAnnouncements,
	isCommunity,
	isGroup,
	isMessage,
	lastActivityOf,
	policyOf,
	subscriptionIdOf,
	unreadCount,
	readByAllUpTo,
	sortMembers,
	toMemberSummary,
	type JoinPolicy,
	type MemberSummary,
} from '$lib/groups/model';

const STATEMENTS = Collections.statements;
const SUBSCRIPTIONS = Collections.statementsSubscribe;
const MESSAGE_PAGE = 100;

const MAX_PUSH_TITLE = 80;

export interface ChatRow {
	group: Statement;
	communityName: string | null;
	unread: number;
	lastActivity: number;
	isAnnouncements: boolean;
}

export interface CommunityRow {
	community: Statement;
	role: Role;
	unread: number;
}

/** Roles of one person at many statements, in one multi-get. */
export async function rolesOf(uid: string, statementIds: string[]): Promise<Map<string, Role>> {
	const ids = [...new Set(statementIds.filter((id) => id && id !== TOP_PARENT))];
	const roles = new Map<string, Role>();
	if (ids.length === 0) return roles;

	const refs = ids.map((id) => adminDb.collection(SUBSCRIPTIONS).doc(subscriptionIdOf(uid, id)));
	const snaps = await withTimeout(adminDb.getAll(...refs), 'roles');
	snaps.forEach((snap, i) => {
		const role = snap.exists ? (snap.data()?.role as Role | undefined) : undefined;
		if (role) roles.set(ids[i], role);
	});

	return roles;
}

async function getMany(ids: string[]): Promise<Map<string, Statement>> {
	const unique = [...new Set(ids)];
	const out = new Map<string, Statement>();
	if (unique.length === 0) return out;

	const snaps = await withTimeout(
		adminDb.getAll(...unique.map((id) => adminDb.collection(STATEMENTS).doc(id))),
		'statements',
	);
	for (const snap of snaps) {
		if (snap.exists) out.set(snap.id, toStatement(snap.data()));
	}

	return out;
}

async function mySubscriptions(uid: string): Promise<StatementSubscription[]> {
	const snap = await withTimeout(
		adminDb
			.collection(SUBSCRIPTIONS)
			.where('userId', '==', uid)
			.where('statementType', '==', StatementType.group)
			.get(),
		'my group subscriptions',
	);

	return snap.docs
		.map((d) => d.data() as StatementSubscription)
		.filter((sub) => isActiveRole(sub.role));
}

/** Screen 1 — every group I'm in, newest activity first. */
export async function loadMyChats(uid: string): Promise<ChatRow[]> {
	const subs = (await mySubscriptions(uid)).filter((s) => s.parentId && s.parentId !== TOP_PARENT);
	const groups = await getMany(subs.map((s) => s.statementId));
	const communities = await getMany(subs.map((s) => s.parentId ?? ''));

	const rows: ChatRow[] = [];
	for (const sub of subs) {
		const group = groups.get(sub.statementId);
		if (!group || group.hide) continue;
		rows.push({
			group,
			communityName: communities.get(group.parentId)?.statement ?? null,
			unread: unreadCount(group, sub),
			lastActivity: lastActivityOf(group),
			isAnnouncements: isAnnouncements(group),
		});
	}

	return rows.sort((a, b) => b.lastActivity - a.lastActivity);
}

/**
 * My groups and the unread messages in all of them: the sum of the badges on
 * screen 1. `reading` is a group open on my screen
 * right now: its messages are being read, so they don't count.
 */
export async function loadUnread(
	uid: string,
	reading?: string,
): Promise<{ unread: number; groupIds: string[]; groups: UnreadGroup[] }> {
	const subs = (await mySubscriptions(uid)).filter((s) => s.parentId && s.parentId !== TOP_PARENT);
	const groups = await getMany(subs.map((s) => s.statementId));
	const shown = subs.filter((s) => groups.has(s.statementId) && !groups.get(s.statementId)?.hide);

	const waiting: UnreadGroup[] = [];
	for (const sub of shown) {
		const group = groups.get(sub.statementId);
		const unread = group ? unreadCount(group, sub) : 0;
		if (!group || unread === 0 || sub.statementId === reading) continue;
		waiting.push({
			id: sub.statementId,
			name: group.statement,
			isAnnouncements: isAnnouncements(group),
			unread,
		});
	}

	return {
		unread: waiting.reduce((sum, group) => sum + group.unread, 0),
		groups: waiting,
		groupIds: shown.map((s) => s.statementId).sort(),
	};
}

/** Screen 2 — communities I'm in. */
export async function loadMyCommunities(uid: string): Promise<CommunityRow[]> {
	const subs = (await mySubscriptions(uid)).filter((s) => s.parentId === TOP_PARENT);
	const communities = await getMany(subs.map((s) => s.statementId));

	const rows: CommunityRow[] = [];
	for (const sub of subs) {
		const community = communities.get(sub.statementId);
		if (!community || community.hide) continue;
		rows.push({ community, role: sub.role, unread: unreadCount(community, sub) });
	}

	return rows.sort((a, b) => lastActivityOf(b.community) - lastActivityOf(a.community));
}

export interface CommunityGroupRow {
	group: Statement;
	role: Role | null;
	policy: JoinPolicy;
	isAnnouncements: boolean;
}

export interface CommunityLoad {
	community: Statement;
	role: Role | null;
	policy: JoinPolicy;
	canCreateGroup: boolean;
	groups: CommunityGroupRow[];
	waiting: StatementSubscription[];
	/** Empty for someone who is not a member. */
	members: MemberSummary[];
	memberCount: number;
	/** An admin removed me. */
	removed: Removed | null;
}

/** For who may not read it: the document has the text of its latest messages. */
const withoutPreviews = (container: Statement): Statement => ({ ...container, lastSubStatements: [] });

/** Screen 3 — a community, its groups and (for admins) people waiting to join. */
export async function loadCommunity(id: string, uid: string): Promise<CommunityLoad> {
	const community = await getStatement(id);
	if (!community || !isCommunity(community) || community.hide) throw error(404, 'Community not found');

	const role = (await rolesOf(uid, [id])).get(id) ?? null;
	const policy = policyOf(community);

	// A non-member sees the community card and a Join button, never its groups.
	if (!isActiveRole(role)) {
		return { community: withoutPreviews(community), role, policy, canCreateGroup: false, groups: [], waiting: [], members: [], memberCount: await countMembers(id), removed: await removedFrom(uid, [{ id, role, wide: true }]) };
	}

	const snap = await withTimeout(
		adminDb.collection(STATEMENTS).where('parentId', '==', id).where('statementType', '==', StatementType.group).get(),
		'community groups',
	);
	const groupDocs = snap.docs.map((d) => toStatement(d.data())).filter((g) => !g.hide);
	const groupRoles = await rolesOf(uid, groupDocs.map((g) => g.statementId));

	const groups = groupDocs
		.map((group) => ({
			group,
			role: groupRoles.get(group.statementId) ?? null,
			policy: policyOf(group),
			isAnnouncements: isAnnouncements(group),
		}))
		.sort((a, b) => {
			if (a.isAnnouncements !== b.isAnnouncements) return a.isAnnouncements ? -1 : 1;

			return lastActivityOf(b.group) - lastActivityOf(a.group);
		});

	const { active, waiting } = await membersOf(id);

	return {
		community,
		role,
		policy,
		canCreateGroup: canCreateGroup(role),
		groups,
		waiting: isAdminRole(role) ? waiting : [],
		// When each person last read is nobody else's business here.
		members: sortMembers(active, uid).map((member) => ({ ...member, lastRead: 0 })),
		memberCount: active.length,
		removed: null,
	};
}

export async function countMembers(statementId: string): Promise<number> {
	const snap = await withTimeout(
		adminDb
			.collection(SUBSCRIPTIONS)
			.where('statementId', '==', statementId)
			.where('role', 'in', [Role.admin, Role.member, Role.creator])
			.count()
			.get(),
		'member count',
	);

	return snap.data().count;
}

export interface GroupLoad {
	group: Statement;
	community: Statement;
	role: Role | null;
	communityRole: Role | null;
	policy: JoinPolicy;
	communityPolicy: JoinPolicy;
	canRead: boolean;
	canPost: boolean;
	canReact: boolean;
	/** I may read, but not write, for now. */
	suspended: Suspended | null;
	/** An admin removed me, from the group or its community. */
	removed: Removed | null;
	isAdmin: boolean;
	isAnnouncements: boolean;
	messages: Statement[];
	myVotes: Votes;
	waiting: StatementSubscription[];
	members: MemberSummary[];
	/** Only for an admin of the group alone: whose messages they may not hide. */
	communityAdmins: string[];
	/** My messages up to this time are read by every other member (two ticks). */
	readByAllUpTo: number | null;
	/** When I opened the group before this visit, for the unread divider. */
	myLastRead: number;
}

/** Everyone with a membership record at this group, split into active and waiting. */
async function membersOf(statementId: string): Promise<{ active: MemberSummary[]; waiting: StatementSubscription[] }> {
	const snap = await withTimeout(
		adminDb.collection(SUBSCRIPTIONS).where('statementId', '==', statementId).get(),
		'members',
	);
	const subs = snap.docs.map((d) => d.data() as StatementSubscription);

	return {
		active: subs.filter((s) => isActiveRole(s.role)).map(toMemberSummary),
		waiting: subs.filter((s) => s.role === Role.waiting),
	};
}

/**
 * The community's admins, for a group's admin who is not one of them: what they
 * wrote cannot be hidden from there, only reported. Empty for anybody else, whose
 * screen has no use for it.
 */
export async function communityAdminsFor(
	{ role, communityRole }: { role: Role | null; communityRole: Role | null },
	communityId: string,
): Promise<string[]> {
	if (!isAdminRole(role) || isAdminRole(communityRole)) return [];
	const snap = await withTimeout(
		adminDb
			.collection(SUBSCRIPTIONS)
			.where('statementId', '==', communityId)
			.where('role', 'in', [Role.admin, Role.creator])
			.get(),
		'community admins',
	);

	return snap.docs.map((d) => (d.data() as StatementSubscription).userId);
}

/** The caller's roles around a group, and whether they may read it. */
export async function readAccessOf(
	group: Statement,
	communityId: string,
	uid: string,
): Promise<{ role: Role | null; communityRole: Role | null; readable: boolean }> {
	const scopeId = group.accessScope && group.accessScope !== 'open' ? group.accessScope : null;
	const roles = await rolesOf(uid, [group.statementId, communityId, ...(scopeId ? [scopeId] : [])]);
	const role = roles.get(group.statementId) ?? null;
	const communityRole = roles.get(communityId) ?? null;
	const roleAtScope = scopeId ? (roles.get(scopeId) ?? null) : role;

	// Most groups are read by the role in the community: someone removed from this one group has a good one there.
	return { role, communityRole, readable: role !== Role.banned && canRead(group, roleAtScope, communityRole) };
}

/** How far every other member has read, for the ticks of an open conversation. */
export async function loadReadByAllUpTo(id: string, uid: string): Promise<number | null> {
	const group = await getStatement(id);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	const { readable } = await readAccessOf(group, group.parentId, uid);
	if (!readable) throw error(403, 'Not allowed');
	const { active } = await membersOf(id);

	return readByAllUpTo(active, uid);
}

/** A group, its community, and what I may do there. */
async function openGroup(id: string, uid: string) {
	const group = await getStatement(id);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');

	const community = await getStatement(group.parentId);
	if (!community) throw error(404, 'Community not found');

	const [{ role, communityRole, readable }, suspended] = await Promise.all([
		readAccessOf(group, community.statementId, uid),
		suspensionOf(uid, [id, community.statementId]),
	]);
	const isAdmin = isAdminRole(role) || isAdminRole(communityRole);

	return {
		group,
		community,
		role,
		communityRole,
		policy: policyOf(group),
		communityPolicy: policyOf(community),
		canRead: readable,
		canPost: readable && !suspended && canPost(group, role, communityRole),
		canReact: readable && !suspended && canReact(role, communityRole),
		suspended,
		isAdmin,
		isAnnouncements: isAnnouncements(group),
	};
}

/** The latest messages right under a group, or under a message (its branch), oldest first. */
async function messagesUnder(parentId: string): Promise<Statement[]> {
	const snap = await withTimeout(
		adminDb.collection(STATEMENTS).where('parentId', '==', parentId).orderBy('createdAt', 'desc').limit(MESSAGE_PAGE).get(),
		'messages',
	);

	return withLines(
		snap.docs
			.map((d) => toStatement(d.data()))
			.filter(isMessage)
			.reverse(),
	);
}

/** Screen 4 — one group and its latest messages, oldest first. */
export async function loadGroup(id: string, uid: string): Promise<GroupLoad> {
	const base = await openGroup(id, uid);
	const { isAdmin } = base;
	if (!base.canRead) {
		const removed = await removedFrom(uid, [
			{ id, role: base.role, wide: false },
			{ id: base.community.statementId, role: base.communityRole, wide: true },
		]);

		return { ...base, group: withoutPreviews(base.group), community: withoutPreviews(base.community), removed, messages: [], myVotes: {}, waiting: [], members: [], communityAdmins: [], readByAllUpTo: null, myLastRead: 0 };
	}

	const messages = await messagesUnder(id);
	const [{ active, waiting }, myVotes, communityAdmins] = await Promise.all([
		membersOf(id),
		votesOf(uid, messages),
		communityAdminsFor(base, base.community.statementId),
	]);
	const me = active.find((m) => m.uid === uid);

	return {
		...base,
		removed: null,
		messages,
		myVotes,
		waiting: isAdmin ? waiting : [],
		members: sortMembers(active, uid),
		communityAdmins,
		readByAllUpTo: readByAllUpTo(active, uid),
		myLastRead: me?.lastRead ?? 0,
	};
}

export interface BranchLoad {
	group: Statement;
	/** The message that the replies are about. */
	root: Statement;
	replies: Statement[];
	/** My votes on the message and its replies. */
	myVotes: Votes;
	members: MemberSummary[];
	/** As in `GroupLoad`. */
	communityAdmins: string[];
	role: Role | null;
	communityRole: Role | null;
	canPost: boolean;
	canReact: boolean;
	suspended: Suspended | null;
	isAnnouncements: boolean;
}

/** One message of a group with its replies, oldest first. Only for who may read the group. */
export async function loadBranch(messageId: string, uid: string): Promise<BranchLoad> {
	const found = await getStatement(messageId);
	if (!found || !isMessage(found)) throw error(404, 'Message not found');
	const [root] = await withLines([found]);
	const { group, role, communityRole, canRead: readable, canPost, canReact, suspended, isAnnouncements } = await openGroup(root.parentId, uid);
	if (!readable) throw error(403, 'Not allowed');
	const [replies, { active }, communityAdmins] = await Promise.all([
		messagesUnder(messageId),
		membersOf(group.statementId),
		communityAdminsFor({ role, communityRole }, group.parentId),
	]);
	const myVotes = await votesOf(uid, [root, ...replies]);

	return { group, root, replies, myVotes, members: sortMembers(active, uid), communityAdmins, role, communityRole, canPost, canReact, suspended, isAnnouncements };
}

/**
 * Where a group, a message or a branch reply is shown, or null for anything
 * else. Freedi's notices link to `/q/<id>` for all of them. The screen itself
 * checks who may read it.
 */
export async function groupScreenOf(id: string): Promise<string | null> {
	const statement = await getStatement(id);
	if (!statement) return null;
	if (isGroup(statement)) return `/g/${id}`;
	if (!isMessage(statement)) return null;
	const parent = await getStatement(statement.parentId);
	if (!parent) return null;
	if (isGroup(parent)) return branchPath(parent.statementId, id);
	if (!isMessage(parent)) return null;
	const above = await getStatement(parent.parentId);

	return above && isGroup(above) ? branchPath(above.statementId, parent.statementId) : null;
}

/**
 * What a phone notification is about: the group that got a message, or the
 * message that got a reply. Null for anything else. Only for who may read it.
 */
export async function pushPlaceOf(parentId: string, uid: string): Promise<{ title: string; url: string } | null> {
	const parent = await getStatement(parentId);
	if (!parent || !(isGroup(parent) || isMessage(parent))) return null;
	const groupId = isGroup(parent) ? parentId : parent.parentId;
	const { canRead: readable } = await openGroup(groupId, uid);
	if (!readable) throw error(403, 'Not allowed');

	return {
		title: parent.statement.slice(0, MAX_PUSH_TITLE),
		url: isGroup(parent) ? `/g/${parentId}` : branchPath(groupId, parentId),
	};
}

export { announcementsIdOf };
