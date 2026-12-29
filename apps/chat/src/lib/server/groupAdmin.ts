/**
 * What admins may change in a group or community: its name, a group's slow mode,
 * and who else is an admin. Like every write: admin SDK, with the permission checked here.
 */
import { error } from '@sveltejs/kit';
import { Collections, Role, StatementType, getRandomUID } from '@freedi/shared-types';
import type { Statement, StatementSubscription } from '@freedi/shared-types';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { rolesOf } from './groups';
import { cleanName } from './groupWrites';
import { addEvent, eventsOf, type GroupEvent } from '$lib/groups/events';
import { slowModeOf } from '$lib/groups/slowMode';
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

/** `chosenAdmin`: someone made this person an admin of this very group. This app's own field. */
type Membership = StatementSubscription & { chosenAdmin?: boolean };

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

/** Sets how long people wait between their messages in a group (0: not at all), with a grey line about it. */
export async function setSlowMode(user: SessionUser, groupId: string, seconds: number): Promise<void> {
	if (!isGroup(await managedBy(user, groupId))) throw error(400, 'Slow mode is for groups');

	const ref = statementRef(groupId);
	await adminDb.runTransaction(async (tx) => {
		const group = (await tx.get(ref)).data() as Statement | undefined;
		if (!group) throw error(404, 'Not found');
		const before = slowModeOf(group);
		if (before === seconds) return;

		const now = Date.now();
		const event: GroupEvent = {
			id: getRandomUID(),
			kind: 'slowMode',
			from: before,
			to: seconds,
			byUid: user.uid,
			byName: user.displayName ?? 'Anonymous',
			at: now,
		};
		tx.update(ref, { chatSlowMode: seconds, chatEvents: addEvent(eventsOf(group), event), lastUpdate: now });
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
	const community = isCommunity(target);
	if (community) refs.push(subscriptionRef(memberId, announcementsIdOf(statementId)));
	const communityId = community ? statementId : target.parentId;
	const inCommunity = adminDb
		.collection(Collections.statementsSubscribe)
		.where('userId', '==', memberId)
		.where('topParentId', '==', statementId)
		.where('statementType', '==', StatementType.group);

	await adminDb.runTransaction(async (tx) => {
		// Asked again here: another admin may be dismissing me at this very moment.
		const [here, above] = await Promise.all(
			[statementId, communityId].map(
				async (id) => ((await tx.get(subscriptionRef(user.uid, id))).data() as StatementSubscription | undefined)?.role,
			),
		);
		if (!canManage(here, above)) throw error(403, 'Only admins can do this');

		const [own, ...others] = await Promise.all(
			refs.map(async (ref) => ({ ref, sub: (await tx.get(ref)).data() as StatementSubscription | undefined })),
		);
		// Someone waiting or banned must not get in this way.
		if (!isActiveRole(own.sub?.role)) throw error(404, 'Not a member');

		// Freedi's functions copy a community's admins into every new group, as
		// admins there. Dismissed from the community, they must lose those copies
		// too. They stay admins of groups they made or were chosen for.
		const copies =
			community && !admin
				? (await tx.get(inCommunity)).docs
						.map((doc) => ({ ref: doc.ref, sub: doc.data() as Membership }))
						.filter(
							({ ref, sub }) =>
								!sub.chosenAdmin &&
								sub.statement?.creatorId !== memberId &&
								refs.every((r) => r.path !== ref.path),
						)
				: [];

		for (const { ref, sub } of [own, ...others, ...copies]) {
			if (!isActiveRole(sub?.role) || isAdminRole(sub?.role) === admin) continue;
			tx.update(ref, { role, lastUpdate: Date.now(), chosenAdmin: admin });
		}
	});
}
