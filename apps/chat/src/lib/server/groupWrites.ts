/**
 * Server-only writes for Communities & Groups (admin SDK).
 * Statements are built with `createStatementObject()` and stamped with
 * `stampAccessScope()` so Freedi's rules and triggers treat them like any
 * other statement. Memberships are ordinary `statementsSubscribe` docs.
 */
import { error } from '@sveltejs/kit';
import {
	Collections,
	Role,
	SourceApp,
	StatementType,
	createStatementObject,
	getRandomUID,
	stampAccessScope,
	statementToSimpleStatement,
} from '@freedi/shared-types';
import type { Statement, StatementSubscription, User } from '@freedi/shared-types';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { readAccessOf, rolesOf } from './groups';
import { checkMentions, mentionAudience, tellMentioned, type MentionAudience } from './mentions';
import { writeParagraphs } from './messageBody';
import { afterBranchReply, afterGroupMessage } from './withoutFunctions';
import {
	JoinPolicy,
	TOP_PARENT,
	accessFor,
	announcementsIdOf,
	branchParents,
	canCreateGroup,
	canPost,
	canReact,
	canRead,
	isActiveRole,
	isAdminRole,
	isCommunity,
	isGroup,
	isMessage,
	policyOf,
	roleOnJoin,
	subscriptionIdOf,
} from '$lib/groups/model';
import { goneText } from '$lib/groups/hidden';
import { descriptionOf, splitMessage } from '$lib/groups/messageText';
import type { Mention } from '$lib/groups/mentions';
import { slowModeOf, slowModePlace, waitsInSlowMode, type LastMessage } from '$lib/groups/slowMode';
import { writeInTurn } from './slowMode';
import { refuseSuspended } from './suspensions';
import type { SessionUser } from './writeActions';

const STATEMENTS = Collections.statements;
const SUBSCRIPTIONS = Collections.statementsSubscribe;
/** Firestore takes at most this many writes in one batch. */
const MAX_BATCH = 500;
export const MAX_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_MESSAGE_LENGTH = 4000;

function toUser(user: SessionUser): User {
	return {
		uid: user.uid,
		displayName: user.displayName ?? 'Anonymous',
		email: user.email,
		photoURL: user.photoURL,
		isAnonymous: false,
	};
}

export function cleanName(name: string): string {
	const trimmed = name.trim();
	if (!trimmed) throw error(400, 'Name cannot be empty');
	if (trimmed.length > MAX_NAME_LENGTH) throw error(400, 'Name is too long');

	return trimmed;
}

function cleanDescription(text: string | undefined): string | undefined {
	const trimmed = text?.trim();
	if (!trimmed) return undefined;
	if (trimmed.length > MAX_DESCRIPTION_LENGTH) throw error(400, 'Description is too long');

	return trimmed;
}

export function buildSubscription(statement: Statement, user: SessionUser, role: Role): StatementSubscription {
	const now = Date.now();

	return {
		statementsSubscribeId: subscriptionIdOf(user.uid, statement.statementId),
		statementId: statement.statementId,
		userId: user.uid,
		role,
		user: toUser(user),
		statement: statementToSimpleStatement(statement),
		parentId: statement.parentId,
		statementType: statement.statementType,
		topParentId: statement.topParentId || statement.statementId,
		createdAt: now,
		lastUpdate: now,
		// Joining marks everything already there as read.
		seenMessageCount: statement.descendantMessageCount ?? 0,
		getInAppNotification: true,
		getPushNotification: true,
		getEmailNotification: false,
	};
}

interface ContainerInput {
	name: string;
	description?: string;
	policy: JoinPolicy;
}

function buildContainer(
	user: SessionUser,
	input: ContainerInput & { id: string; parent: Statement | null },
): Statement {
	const { id, parent } = input;
	const kind = parent ? 'group' : 'community';
	const base = createStatementObject({
		statement: cleanName(input.name),
		statementType: StatementType.group,
		statementId: id,
		parentId: parent ? parent.statementId : TOP_PARENT,
		topParentId: parent ? parent.topParentId || parent.statementId : id,
		creatorId: user.uid,
		creator: toUser(user),
		sourceApp: SourceApp.CHAT,
	});
	if (!base) throw error(500, 'Failed to build group');

	const description = cleanDescription(input.description);
	const access = accessFor(input.policy, kind);
	const withMembership: Statement = {
		...base,
		...(description ? { description } : {}),
		...(access ? { membership: { access } } : {}),
	};

	return stampAccessScope(withMembership, parent);
}

/** Create a community, its Announcements group, and make the creator admin of both. */
export async function createCommunity(user: SessionUser, input: ContainerInput): Promise<Statement> {
	const id = getRandomUID();
	const community = buildContainer(user, { ...input, id, parent: null });
	const announcements = buildContainer(user, {
		name: 'Announcements',
		policy: JoinPolicy.open,
		id: announcementsIdOf(id),
		parent: community,
	});

	const batch = adminDb.batch();
	batch.set(adminDb.collection(STATEMENTS).doc(community.statementId), community);
	batch.set(adminDb.collection(STATEMENTS).doc(announcements.statementId), announcements);
	for (const s of [community, announcements]) {
		const sub = buildSubscription(s, user, Role.admin);
		batch.set(adminDb.collection(SUBSCRIPTIONS).doc(sub.statementsSubscribeId), sub);
	}
	await batch.commit();

	return community;
}

/** Create a group inside a community. v1: community admins only. */
export async function createGroup(
	user: SessionUser,
	communityId: string,
	input: ContainerInput,
): Promise<Statement> {
	const community = await getStatement(communityId);
	if (!community || !isCommunity(community)) throw error(404, 'Community not found');

	const role = (await rolesOf(user.uid, [communityId])).get(communityId);
	if (!canCreateGroup(role)) throw error(403, 'Only community admins can create groups');

	const group = buildContainer(user, { ...input, id: getRandomUID(), parent: community });
	const sub = buildSubscription(group, user, Role.admin);

	const batch = adminDb.batch();
	batch.set(adminDb.collection(STATEMENTS).doc(group.statementId), group);
	batch.set(adminDb.collection(SUBSCRIPTIONS).doc(sub.statementsSubscribeId), sub);
	await batch.commit();

	return group;
}

export type JoinResult = 'joined' | 'requested' | 'already';

/**
 * Join a community or group. Open → member at once; approval → waiting.
 * Joining a community also joins its Announcements group.
 * Joining a group needs community membership first.
 */
export async function join(user: SessionUser, statementId: string): Promise<JoinResult> {
	const target = await getStatement(statementId);
	if (!target || target.hide || (!isCommunity(target) && !isGroup(target))) {
		throw error(404, 'Not found');
	}

	const parentId = isGroup(target) ? target.parentId : null;
	const roles = await rolesOf(user.uid, [statementId, ...(parentId ? [parentId] : [])]);
	const current = roles.get(statementId);
	if (current === Role.banned) throw error(403, 'You cannot join this group');
	if (isActiveRole(current)) return 'already';
	if (current === Role.waiting) return 'requested';

	if (parentId && !isActiveRole(roles.get(parentId))) {
		throw error(403, 'Join the community first');
	}

	const role = roleOnJoin(policyOf(target));
	const batch = adminDb.batch();
	const sub = buildSubscription(target, user, role);
	batch.set(adminDb.collection(SUBSCRIPTIONS).doc(sub.statementsSubscribeId), sub);

	if (isCommunity(target) && role === Role.member) {
		const announcements = await getStatement(announcementsIdOf(statementId));
		if (announcements) {
			const annSub = buildSubscription(announcements, user, Role.member);
			batch.set(adminDb.collection(SUBSCRIPTIONS).doc(annSub.statementsSubscribeId), annSub);
		}
	}
	await batch.commit();

	return role === Role.member ? 'joined' : 'requested';
}

/**
 * Join a group together with its community, for someone not in the community yet.
 * If the community needs approval, only the community request is sent: the group
 * can be joined once an admin lets them in.
 */
export async function joinWithCommunity(user: SessionUser, groupId: string): Promise<JoinResult> {
	const group = await getStatement(groupId);
	if (!group || group.hide || !isGroup(group)) throw error(404, 'Not found');

	const communityResult = await join(user, group.parentId);
	if (communityResult === 'requested') return 'requested';

	return join(user, groupId);
}

/**
 * Leave a group (or a community, which also leaves all its groups).
 * Also ends following the branches in it, which would keep sending their replies.
 * A ban is kept: leaving must not erase it, or the banned person could rejoin.
 */
export async function leave(user: SessionUser, statementId: string): Promise<void> {
	const target = await getStatement(statementId);
	if (!target || (!isCommunity(target) && !isGroup(target))) throw error(404, 'Not found');

	const ownRef = adminDb.collection(SUBSCRIPTIONS).doc(subscriptionIdOf(user.uid, statementId));
	const own = (await ownRef.get()).data() as StatementSubscription | undefined;
	if (!own) return;
	if (own.role === Role.banned) throw error(403, 'You cannot leave while banned');

	const mine = adminDb.collection(SUBSCRIPTIONS).where('userId', '==', user.uid);
	const inside = [mine.where('parentId', '==', statementId).get()];
	if (isCommunity(target)) inside.push(mine.where('topParentId', '==', statementId).get());
	const refs = new Map([[ownRef.path, ownRef]]);
	for (const doc of (await Promise.all(inside)).flatMap((snap) => snap.docs)) {
		if ((doc.data() as StatementSubscription).role !== Role.banned) refs.set(doc.ref.path, doc.ref);
	}

	const all = [...refs.values()];
	for (let i = 0; i < all.length; i += MAX_BATCH) {
		const batch = adminDb.batch();
		for (const ref of all.slice(i, i + MAX_BATCH)) batch.delete(ref);
		await batch.commit();
	}
}

/** Admin answers a join request: approve → member (+ Announcements for a community), reject → removed. */
export async function answerJoinRequest(
	admin: SessionUser,
	statementId: string,
	memberId: string,
	approve: boolean,
): Promise<void> {
	const target = await getStatement(statementId);
	if (!target) throw error(404, 'Not found');

	const communityId = isGroup(target) ? target.parentId : statementId;
	const roles = await rolesOf(admin.uid, [statementId, communityId]);
	if (!isAdminRole(roles.get(statementId)) && !isAdminRole(roles.get(communityId))) {
		throw error(403, 'Only admins can answer join requests');
	}

	const ref = adminDb.collection(SUBSCRIPTIONS).doc(subscriptionIdOf(memberId, statementId));
	const snap = await ref.get();
	const request = snap.data() as StatementSubscription | undefined;
	if (!request || request.role !== Role.waiting) throw error(404, 'No such request');

	if (!approve) {
		await ref.delete();

		return;
	}

	const now = Date.now();
	const batch = adminDb.batch();
	batch.update(ref, { role: Role.member, lastUpdate: now });
	if (isCommunity(target)) {
		const announcements = await getStatement(announcementsIdOf(statementId));
		if (announcements) {
			const sub: StatementSubscription = {
				...buildSubscription(announcements, admin, Role.member),
				statementsSubscribeId: subscriptionIdOf(memberId, announcements.statementId),
				userId: memberId,
				user: request.user,
			};
			batch.set(adminDb.collection(SUBSCRIPTIONS).doc(sub.statementsSubscribeId), sub);
		}
	}
	await batch.commit();
}

function logMentionError(e: unknown): null {
	console.error('[chat] tagged people not told:', e instanceof Error ? e.message : e);

	return null;
}

/** The message is stored by now: a failure here must not look as if it was not sent. */
async function audienceOf(message: Statement, groupId: string): Promise<MentionAudience | null> {
	if (!message.mentions?.length) return null;

	return mentionAudience(message.mentions, message.creatorId, groupId).catch(logMentionError);
}

/**
 * Post a plain chat message in a group. `id`: the one the sender's browser shows it with already.
 * Answers with what the browser needs to count down in slow mode.
 */
export async function sendGroupMessage(
	user: SessionUser,
	groupId: string,
	text: string,
	{
		id,
		replyToId,
		branchOf,
		mentions: claimed = [],
	}: { id?: string; replyToId?: string; branchOf?: string; mentions?: Mention[] } = {},
): Promise<LastMessage> {
	const body = text.trim();
	if (!body) throw error(400, 'Empty message');
	if (body.length > MAX_MESSAGE_LENGTH) throw error(400, 'Message is too long');

	const group = await getStatement(groupId);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');

	const scopeId = group.accessScope && group.accessScope !== 'open' ? group.accessScope : null;
	const roles = await rolesOf(user.uid, [groupId, group.parentId, ...(scopeId ? [scopeId] : [])]);
	const role = roles.get(groupId);
	const communityRole = roles.get(group.parentId);
	const readable = canRead(group, scopeId ? roles.get(scopeId) : role, communityRole);
	if (!readable || !canPost(group, role, communityRole)) {
		throw error(403, 'You cannot post in this group');
	}
	await refuseSuspended(user.uid, [groupId, group.parentId]);

	const branch = branchOf ? await getStatement(branchOf) : null;
	if (branchOf && (!branch || !isMessage(branch) || branch.parentId !== groupId)) {
		throw error(404, 'Message not found');
	}
	const parentId = branch?.statementId ?? groupId;

	const [replyTarget, mentions] = await Promise.all([
		replyToId ? getStatement(replyToId) : null,
		checkMentions(body, claimed, groupId),
	]);
	const { title, paragraphs } = splitMessage(body);
	const base = createStatementObject({
		statement: title,
		statementType: StatementType.statement,
		...(id ? { statementId: id } : {}),
		parentId,
		topParentId: group.topParentId || group.parentId,
		parents: branch ? branchParents(branch) : [...(group.parents ?? []), groupId],
		parentAccessScope: group.accessScope,
		creatorId: user.uid,
		creator: toUser(user),
		sourceApp: SourceApp.CHAT,
	});
	if (!base) throw error(500, 'Failed to build message');

	const message: Statement = {
		...base,
		...(replyTarget && replyTarget.parentId === parentId
			? {
					replyTo: {
						statementId: replyTarget.statementId,
						statement: replyTarget.statement.slice(0, 140),
						creatorDisplayName: replyTarget.creator?.displayName ?? 'Anonymous',
					},
				}
			: {}),
		...(paragraphs.length ? { description: descriptionOf(paragraphs) } : {}),
		...(mentions.length ? { mentions } : {}),
	};

	// `create`, not `set`: an id from a browser must never replace something that is there.
	const wait = waitsInSlowMode(role, communityRole) ? slowModeOf(group) : 0;
	const at = await writeInTurn(user.uid, slowModePlace({ groupId, branchId: branch?.statementId }), wait, (tx) => {
		tx.create(adminDb.collection(STATEMENTS).doc(message.statementId), message);
		writeParagraphs(tx, message, paragraphs);
	});
	const audience = await audienceOf(message, groupId);
	const tagged = new Set(audience?.members.map((sub) => sub.userId));
	await (branch ? afterBranchReply(message, branch, tagged) : afterGroupMessage(message, tagged));
	if (audience) {
		// Awaited: on the shared site nothing runs any more once the answer is sent.
		await tellMentioned(message, group, audience, { branch }).catch(logMentionError);
	}

	return { at, now: Date.now() };
}

/** In the group's conversation, or in a branch of it. */
export async function belongsTo(groupId: string, message: Statement): Promise<boolean> {
	return message.parentId === groupId || (await getStatement(message.parentId))?.parentId === groupId;
}

/** The group, once this person is known to belong to it. */
export async function groupOfMine(user: SessionUser, groupId: string): Promise<Statement> {
	const group = await getStatement(groupId);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	const { role, communityRole, readable } = await readAccessOf(group, group.parentId, user.uid);
	if (!readable || !canReact(role, communityRole)) throw error(403, 'You cannot do this in this group');

	return group;
}

/** A message of a group this person belongs to, or an error. */
export async function messageOfMyGroup(user: SessionUser, groupId: string, messageId: string): Promise<Statement> {
	const [message] = await Promise.all([getStatement(messageId), groupOfMine(user, groupId)]);
	if (!message || !isMessage(message) || !(await belongsTo(groupId, message))) throw error(404, 'Message not found');

	return message;
}

/** A message that this person may react to or vote on, or an error. */
export async function messageToRespondTo(user: SessionUser, groupId: string, messageId: string): Promise<Statement> {
	const [message, group] = await Promise.all([messageOfMyGroup(user, groupId, messageId), groupOfMine(user, groupId)]);
	await refuseSuspended(user.uid, [groupId, group.parentId]);

	return message;
}

/** Sets this person's reaction on a message, or removes it when `emoji` is null. */
export async function setReaction(
	user: SessionUser,
	groupId: string,
	messageId: string,
	emoji: string | null,
): Promise<void> {
	await messageToRespondTo(user, groupId, messageId);

	// Only this person's entry is written, so people reacting at once don't undo each other.
	// Read again in the transaction: a message deleted a moment ago must not get reactions back.
	const ref = adminDb.collection(STATEMENTS).doc(messageId);
	await adminDb.runTransaction(async (tx) => {
		const fresh = (await tx.get(ref)).data() as Statement | undefined;
		if (!fresh || goneText(fresh)) throw error(409, 'This message is gone');
		tx.update(ref, new FieldPath('reactions', user.uid), emoji ?? FieldValue.delete());
	});
}

/** Opening a group marks what is there as read (badge → 0). */
export async function markSeen(uid: string, statement: Statement): Promise<void> {
	const ref = adminDb.collection(SUBSCRIPTIONS).doc(subscriptionIdOf(uid, statement.statementId));
	try {
		await ref.update({ seenMessageCount: statement.descendantMessageCount ?? 0, lastReadTimestamp: Date.now() });
	} catch (e) {
		// No subscription (reading an open group without joining) is fine.
		console.info('[chat] markSeen skipped:', e instanceof Error ? e.message : e);
	}
}
