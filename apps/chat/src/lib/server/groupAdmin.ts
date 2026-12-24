/**
 * What admins may change in a group or community: its name, and who else is an
 * admin. Like every write: admin SDK, with the permission checked here.
 */
import { error } from '@sveltejs/kit';
import { Collections, Role, getRandomUID } from '@freedi/shared-types';
import type { Statement, StatementSubscription } from '@freedi/shared-types';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { rolesOf } from './groups';
import { cleanName } from './groupWrites';
import { addEvent, eventsOf, type GroupEvent } from '$lib/groups/events';
import {
	announcementsIdOf,
	canManage,
	isActiveRole,
	isAdminRole,
	isAnnouncements,
	isCommunity,
	isGroup,
	subscriptionIdOf,
} from '$lib/groups/model';
import type { SessionUser } from './writeActions';

const statementRef = (id: string) => adminDb.collection(Collections.statements).doc(id);
const subscriptionRef = (uid: string, id: string) =>
	adminDb.collection(Collections.statementsSubscribe).doc(subscriptionIdOf(uid, id));

/** The group or community, once this person is known to be an admin of it. */
async function managedBy(user: SessionUser, statementId: string): Promise<Statement> {
	const target = await getStatement(statementId);
	if (!target || target.hide || (!isCommunity(target) && !isGroup(target))) throw error(404, 'Not found');
	// Every community has one, with a fixed name, and its admins are the community's.
	if (isAnnouncements(target)) throw error(400, 'Announcements follows its community');

	const communityId = isGroup(target) ? target.parentId : statementId;
	const roles = await rolesOf(user.uid, [statementId, communityId]);
	if (!canManage(roles.get(statementId), roles.get(communityId))) throw error(403, 'Only admins can do this');

	return target;
}

/** Changes the name and leaves a grey line about it: in the group, or in the community's Announcements. */
export async function rename(user: SessionUser, statementId: string, newName: string): Promise<void> {
	const name = cleanName(newName);
	const community = isCommunity(await managedBy(user, statementId));

	const ref = statementRef(statementId);
	const linesRef = community ? statementRef(announcementsIdOf(statementId)) : ref;
	await adminDb.runTransaction(async (tx) => {
		const target = (await tx.get(ref)).data() as Statement | undefined;
		const holder = community ? ((await tx.get(linesRef)).data() as Statement | undefined) : target;
		if (!target) throw error(404, 'Not found');
		if (target.statement === name) return;

		const now = Date.now();
		const event: GroupEvent = {
			id: getRandomUID(),
			kind: 'renamed',
			target: community ? 'community' : 'group',
			from: target.statement,
			to: name,
			byUid: user.uid,
			byName: user.displayName ?? 'Anonymous',
			at: now,
		};
		tx.update(ref, { statement: name, lastUpdate: now });
		if (holder) tx.update(linesRef, { chatEvents: addEvent(eventsOf(holder), event), lastUpdate: now });
	});
}

/** Makes a member an admin, or an admin a plain member again. The creator always stays admin. */
export async function setAdmin(
	user: SessionUser,
	statementId: string,
	memberId: string,
	admin: boolean,
): Promise<void> {
	const target = await managedBy(user, statementId);
	if (memberId === user.uid) throw error(400, 'You cannot change your own role');
	if (!admin && memberId === target.creatorId) throw error(403, 'The creator always stays an admin');

	const role = admin ? Role.admin : Role.member;
	// The Announcements member list shows who the community's admins are.
	const refs = [subscriptionRef(memberId, statementId)];
	if (isCommunity(target)) refs.push(subscriptionRef(memberId, announcementsIdOf(statementId)));

	await adminDb.runTransaction(async (tx) => {
		const [own, ...others] = await Promise.all(
			refs.map(async (ref) => ({ ref, sub: (await tx.get(ref)).data() as StatementSubscription | undefined })),
		);
		// Someone waiting or banned must not get in this way.
		if (!isActiveRole(own.sub?.role)) throw error(404, 'Not a member');

		for (const { ref, sub } of [own, ...others]) {
			if (!isActiveRole(sub?.role) || isAdminRole(sub?.role) === admin) continue;
			tx.update(ref, { role, lastUpdate: Date.now() });
		}
	});
}
