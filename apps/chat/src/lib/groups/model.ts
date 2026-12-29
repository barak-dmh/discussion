/**
 * Groups & Communities — pure domain rules (no Firebase, no Svelte).
 * Spec: docs/ia/chat-groups-communities.md.
 *
 * Everything maps onto Freedi's existing data structure, so no new collection
 * and no new shared-types field:
 *   - Community     = `statements` doc, `statementType: group`, `parentId: 'top'`.
 *   - Group         = `statements` doc, `statementType: group`, `parentId: <communityId>`.
 *   - Announcements = the Group whose id is `announcementsIdOf(communityId)`.
 *   - Message       = `statements` doc, `statementType: statement`, `parentId: <groupId>`.
 *   - Branch reply  = the same as a message, but `parentId: <messageId>`. One level only.
 *   - Member        = `statementsSubscribe/{uid}--{statementId}` with a `Role`.
 */
import { Access, OPEN_ACCESS_SCOPE, Role, StatementType } from '@freedi/shared-types';
import type { Statement, StatementSubscription } from '@freedi/shared-types';

export const TOP_PARENT = 'top';
const ANNOUNCEMENTS_SUFFIX = '--announcements';

/** How a person gets into a community or group (v1 offers two choices). */
export enum JoinPolicy {
	/** Anyone signed in with the link joins at once (communities), or anyone in the community (groups). */
	open = 'open',
	/** People ask to join, an admin approves. */
	approval = 'approval',
}

/** A community's Announcements group has a fixed id, so no new field is needed to find it. */
export function announcementsIdOf(communityId: string): string {
	return `${communityId}${ANNOUNCEMENTS_SUFFIX}`;
}

export function isAnnouncements(group: Pick<Statement, 'statementId' | 'parentId'>): boolean {
	return group.statementId === announcementsIdOf(group.parentId);
}

export function isCommunity(s: Pick<Statement, 'statementType' | 'parentId'>): boolean {
	return s.statementType === StatementType.group && s.parentId === TOP_PARENT;
}

export function isGroup(s: Pick<Statement, 'statementType' | 'parentId'>): boolean {
	return s.statementType === StatementType.group && s.parentId !== TOP_PARENT;
}

export function isMessage(s: Pick<Statement, 'statementType' | 'hide'>): boolean {
	return s.statementType === StatementType.statement && !s.hide;
}

/** The screen with the replies to one message. */
export function branchPath(groupId: string, messageId: string): string {
	return `/g/${groupId}/b/${messageId}`;
}

/**
 * The `parents` of a branch reply: only the message. Freedi's functions count a
 * message as unread at every id listed here, and a side talk must not make the
 * whole group unread. The way up is still there, through `parentId`.
 */
export function branchParents(message: Pick<Statement, 'statementId'>): string[] {
	return [message.statementId];
}

/**
 * The `membership.access` a new container is stored with.
 * A community always owns its setting. A group left `open` stores none, so it
 * inherits the community's scope: only community members can read it.
 */
export function accessFor(
	policy: JoinPolicy,
	kind: 'community' | 'group',
): Access | undefined {
	if (policy === JoinPolicy.approval) return Access.moderated;

	return kind === 'community' ? Access.openForRegistered : undefined;
}

export function policyOf(s: Pick<Statement, 'membership'>): JoinPolicy {
	return s.membership?.access === Access.moderated ? JoinPolicy.approval : JoinPolicy.open;
}

const ACTIVE_ROLES: ReadonlySet<Role> = new Set([Role.admin, Role.member, Role.creator]);

export function isActiveRole(role: Role | undefined | null): boolean {
	return role != null && ACTIVE_ROLES.has(role);
}

export function isAdminRole(role: Role | undefined | null): boolean {
	return role === Role.admin || role === Role.creator;
}

/** Admins of a group, and of the community around it, may rename it and choose its admins. */
export function canManage(roleAtTarget: Role | undefined | null, roleAtCommunity: Role | undefined | null): boolean {
	if (roleAtTarget === Role.banned || roleAtCommunity === Role.banned) return false;

	return isAdminRole(roleAtTarget) || isAdminRole(roleAtCommunity);
}

/** The role a person gets when they press Join. */
export function roleOnJoin(policy: JoinPolicy): Role {
	return policy === JoinPolicy.approval ? Role.waiting : Role.member;
}

/**
 * May this person read the container's messages? Someone who was removed never
 * does, also where it is open to all: the rules do not check that. For the rest
 * it mirrors firestore.rules:
 * open scope → anyone signed in; otherwise an active role at the level that
 * governs the scope, or an admin role at the top (community admins see all).
 */
export function canRead(
	target: Pick<Statement, 'accessScope'>,
	roleAtScope: Role | undefined | null,
	roleAtTop: Role | undefined | null,
): boolean {
	if (roleAtScope === Role.banned || roleAtTop === Role.banned) return false;
	const scope = target.accessScope ?? OPEN_ACCESS_SCOPE;
	if (scope === OPEN_ACCESS_SCOPE) return true;

	return isActiveRole(roleAtScope) || isAdminRole(roleAtTop);
}

/** Only admins post in Announcements; any active member posts elsewhere. */
export function canPost(
	group: Pick<Statement, 'statementId' | 'parentId'>,
	roleAtGroup: Role | undefined | null,
	roleAtCommunity: Role | undefined | null,
): boolean {
	if (roleAtGroup === Role.banned || roleAtCommunity === Role.banned) return false;
	if (isAnnouncements(group)) return isAdminRole(roleAtGroup) || isAdminRole(roleAtCommunity);

	return isActiveRole(roleAtGroup) || isAdminRole(roleAtCommunity);
}

/** Whoever belongs to the group may react, also in Announcements. */
export function canReact(
	roleAtGroup: Role | undefined | null,
	roleAtCommunity: Role | undefined | null,
): boolean {
	if (roleAtGroup === Role.banned || roleAtCommunity === Role.banned) return false;

	return isActiveRole(roleAtGroup) || isAdminRole(roleAtCommunity);
}

/**
 * May this person hand out a link that lets people in without waiting? Every
 * door the link opens (the community, and the group when it is to a group) must
 * be one they could open anyway: an open one from inside, or as its admin.
 */
export function canInviteDirectly(
	community: Pick<Statement, 'membership'>,
	roleAtCommunity: Role | undefined | null,
	group?: Pick<Statement, 'membership' | 'statementId' | 'parentId'> | null,
	roleAtGroup?: Role | undefined | null,
): boolean {
	if (roleAtCommunity === Role.banned || roleAtGroup === Role.banned) return false;
	if (isAdminRole(roleAtCommunity)) return !group || !isAnnouncements(group);
	if (!isActiveRole(roleAtCommunity) || policyOf(community) === JoinPolicy.approval) return false;
	if (!group) return true;
	if (isAnnouncements(group)) return false;

	return isAdminRole(roleAtGroup) || (isActiveRole(roleAtGroup) && policyOf(group) === JoinPolicy.open);
}

/** v1: only community admins create groups in it. [guess, see spec §7 Q4] */
export function canCreateGroup(roleAtCommunity: Role | undefined | null): boolean {
	return isAdminRole(roleAtCommunity);
}

/** Unread = server-kept message count minus what this person had seen. Never negative. */
export function unreadCount(
	statement: Pick<Statement, 'descendantMessageCount'>,
	subscription: Pick<StatementSubscription, 'seenMessageCount'> | null | undefined,
): number {
	const total = statement.descendantMessageCount ?? 0;
	const seen = subscription?.seenMessageCount ?? 0;

	return Math.max(0, total - seen);
}

/** Newest activity first; a group with no messages sorts by when it was made. */
export function lastActivityOf(s: Pick<Statement, 'lastChildUpdate' | 'createdAt'>): number {
	return s.lastChildUpdate ?? s.createdAt ?? 0;
}

export function subscriptionIdOf(uid: string, statementId: string): string {
	return `${uid}--${statementId}`;
}

/** What the UI shows about one member of a group or community. */
export interface MemberSummary {
	uid: string;
	displayName: string;
	photoURL: string | null;
	role: Role;
	/** When this person last opened the group (ms), or 0. */
	lastRead: number;
}

export function toMemberSummary(sub: StatementSubscription): MemberSummary {
	return {
		uid: sub.userId,
		// A space after the name could never be typed in a tag at the end of a message.
		displayName: sub.user?.displayName?.trim() || 'Member',
		photoURL: sub.user?.photoURL ?? null,
		role: sub.role,
		lastRead: sub.lastReadTimestamp ?? sub.createdAt ?? 0,
	};
}

/**
 * Every other active member has opened the group at or after this time, so
 * my messages up to it are read by all (two ticks). Null when I'm alone.
 */
export function readByAllUpTo(members: MemberSummary[], myUid: string): number | null {
	const others = members.filter((m) => m.uid !== myUid && isActiveRole(m.role));
	if (others.length === 0) return null;

	return Math.min(...others.map((m) => m.lastRead));
}

/** Admins first, then by name; the viewer first of all. */
export function sortMembers(members: MemberSummary[], myUid: string): MemberSummary[] {
	return [...members].sort((a, b) => {
		if (a.uid === myUid) return -1;
		if (b.uid === myUid) return 1;
		if (isAdminRole(a.role) !== isAdminRole(b.role)) return isAdminRole(a.role) ? -1 : 1;

		return a.displayName.localeCompare(b.displayName);
	});
}
