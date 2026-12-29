/**
 * Invite links (and their QR codes) that let people straight in: whoever opens
 * one becomes a member at once, also where joining needs an admin's approval.
 * A link to a group lets them into its community too.
 *
 * Stored in `chatInvites/{statementId}`, one link per community or group. No
 * client may read it: the token is the permission. It works until it is reset.
 */
import { randomBytes } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { Collections, Role } from '@freedi/shared-types';
import type { Statement, StatementSubscription } from '@freedi/shared-types';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { countMembers, rolesOf } from './groups';
import { buildSubscription } from './groupWrites';
import { removalRef } from './removals';
import { refuseSuspended } from './suspensions';
import {
	announcementsIdOf,
	canInviteDirectly,
	isActiveRole,
	isAdminRole,
	isCommunity,
	isGroup,
	subscriptionIdOf,
} from '$lib/groups/model';
import type { SessionUser } from './writeActions';

const INVITES = 'chatInvites';
const TOKEN_BYTES = 16;
const TOKEN_PATTERN = /^[\w-]{16,64}$/;

interface Invite {
	statementId: string;
	token: string;
	createdBy: string;
	createdAt: number;
}

interface Place {
	target: Statement;
	community: Statement;
	/** Null when the link is to the community itself. */
	group: Statement | null;
}

export interface InviteLink {
	path: string;
	/** False: a plain link, where people join by the ordinary rules. */
	direct: boolean;
	canReset: boolean;
}

export interface InviteView {
	kind: 'community' | 'group';
	name: string;
	description: string;
	/** The community of the group, which is joined with it. */
	communityName: string | null;
	memberCount: number;
	/** Where the person lands once in. */
	path: string;
	isMember: boolean;
}

function pathOf({ target, group }: Place): string {
	return `/${group ? 'g' : 'c'}/${target.statementId}`;
}

async function placeOf(statementId: string): Promise<Place> {
	const target = await getStatement(statementId);
	if (!target || target.hide) throw error(404, 'Not found');
	if (isCommunity(target)) return { target, community: target, group: null };
	if (!isGroup(target)) throw error(404, 'Not found');

	const community = await getStatement(target.parentId);
	if (!community || community.hide || !isCommunity(community)) throw error(404, 'Not found');

	return { target, community, group: target };
}

/** The link to share. `reset` replaces it, so the old link and QR stop working. */
export async function getInviteLink(
	user: SessionUser,
	statementId: string,
	{ reset = false }: { reset?: boolean } = {},
): Promise<InviteLink> {
	const place = await placeOf(statementId);
	const { community, group } = place;
	const roles = await rolesOf(user.uid, [community.statementId, statementId]);
	const communityRole = roles.get(community.statementId);
	const groupRole = group ? roles.get(statementId) : null;
	const canReset = isAdminRole(communityRole) || isAdminRole(groupRole);
	if (!isActiveRole(communityRole) && !isActiveRole(groupRole)) throw error(403, 'Only members can invite');
	await refuseSuspended(user.uid, [...new Set([statementId, community.statementId])]);

	if (!canInviteDirectly(community, communityRole, group, groupRole)) {
		if (reset) throw error(403, 'Only admins can reset the link');

		return { path: pathOf(place), direct: false, canReset: false };
	}
	if (reset && !canReset) throw error(403, 'Only admins can reset the link');

	const ref = adminDb.collection(INVITES).doc(statementId);
	const token = await adminDb.runTransaction(async (tx) => {
		const known = (await tx.get(ref)).data() as Invite | undefined;
		if (known && !reset) return known.token;
		const invite: Invite = {
			statementId,
			token: randomBytes(TOKEN_BYTES).toString('base64url'),
			createdBy: user.uid,
			createdAt: Date.now(),
		};
		tx.set(ref, invite);

		return invite.token;
	});

	return { path: `/join/${token}`, direct: true, canReset };
}

async function placeOfToken(token: string): Promise<Place> {
	if (!TOKEN_PATTERN.test(token)) throw error(404, 'This invite link does not work any more');
	const snap = await adminDb.collection(INVITES).where('token', '==', token).limit(1).get();
	const invite = snap.docs[0]?.data() as Invite | undefined;
	if (!invite) throw error(404, 'This invite link does not work any more');

	return placeOf(invite.statementId);
}

/** What the person is invited to. Also shown before signing in: the link is the permission. */
export async function viewInvite(token: string, uid: string | null): Promise<InviteView> {
	const place = await placeOfToken(token);
	const { target, community, group } = place;
	const [memberCount, roles] = await Promise.all([
		countMembers(target.statementId),
		uid ? rolesOf(uid, [target.statementId, community.statementId]) : new Map<string, Role>(),
	]);

	return {
		kind: group ? 'group' : 'community',
		name: target.statement,
		description: target.description ?? '',
		communityName: group ? community.statement : null,
		memberCount,
		path: pathOf(place),
		isMember: isActiveRole(roles.get(target.statementId)) && isActiveRole(roles.get(community.statementId)),
	};
}

/**
 * Makes the person a member of everything the link opens: the community, its
 * Announcements and the group. A request that was waiting is approved by this.
 * Roles they already have are kept, and a ban is never undone.
 */
export async function acceptInvite(user: SessionUser, token: string): Promise<string> {
	const place = await placeOfToken(token);
	const { target, community, group } = place;
	const announcements = await getStatement(announcementsIdOf(community.statementId));
	const doors = [community, ...(announcements ? [announcements] : []), ...(group ? [group] : [])];
	const subscriptions = adminDb.collection(Collections.statementsSubscribe);
	const refs = doors.map((door) => subscriptions.doc(subscriptionIdOf(user.uid, door.statementId)));
	const inviteRef = adminDb.collection(INVITES).doc(target.statementId);

	await adminDb.runTransaction(async (tx) => {
		const [inviteSnap, ...found] = await tx.getAll(
			inviteRef,
			...refs,
			...doors.map((door) => removalRef(user.uid, door.statementId)),
		);
		const snaps = found.slice(0, doors.length);
		const wasRemoved = found.slice(doors.length).some((snap) => snap.exists);
		// Reset a moment ago.
		if ((inviteSnap.data() as Invite | undefined)?.token !== token) {
			throw error(404, 'This invite link does not work any more');
		}
		const roles = snaps.map((snap) => (snap.data() as StatementSubscription | undefined)?.role);
		const isBanned = doors.some((door, i) => door !== announcements && roles[i] === Role.banned);
		if (isBanned || wasRemoved) throw error(403, 'You cannot join this group');

		doors.forEach((door, i) => {
			if (isActiveRole(roles[i]) || roles[i] === Role.banned) return;
			tx.set(refs[i], buildSubscription(door, user, Role.member));
		});
	});

	return pathOf(place);
}
