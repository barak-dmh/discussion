/** An admin removes a member for good, or undoes it. What keeps them out is explained in `removals.ts`. */
import { error } from '@sveltejs/kit';
import type { Transaction } from 'firebase-admin/firestore';
import { Collections, NotificationTriggerType, Role, SourceApp, StatementType } from '@freedi/shared-types';
import type { NotificationType, Statement, StatementSubscription } from '@freedi/shared-types';
import { HIDE_REASONS, type HideReason } from '$lib/groups/hidden';
import { isActiveRole, isAdminRole, isAnnouncements, subscriptionIdOf, toMemberSummary } from '$lib/groups/model';
import { removalParent, removedNoticeId } from '$lib/groups/removals';
import { maySuspend } from '$lib/groups/suspensions';
import { getStatement } from './conversation';
import { adminDb } from './firebaseAdmin';
import { buildSubscription } from './groupWrites';
import { removalRef, wasAdmin, type KeptMembership, type RemovalRecord } from './removals';
import { LOG, closeMemberReports, forgetRemoved, groupIManage, tellAdminsRemoved } from './reports';
import type { SessionUser } from './writeActions';

/** Turned off with the removal: Freedi's functions send by these. */
const NOTIFY = ['getInAppNotification', 'getPushNotification', 'getEmailNotification'] as const;

const subscriptions = () => adminDb.collection(Collections.statementsSubscribe);
const noticeRef = (uid: string, placeId: string) =>
	adminDb.collection(Collections.inAppNotifications).doc(removedNoticeId(uid, placeId));

const logError = (what: string) => (e: unknown) =>
	console.error(`[chat] ${what}:`, e instanceof Error ? e.message : e);

const logEntry = (user: SessionUser, groupId: string, memberId: string, memberName: string) => ({
	messageId: null,
	writerId: memberId,
	writerName: memberName,
	groupId,
	byUid: user.uid,
	byName: user.displayName ?? 'Anonymous',
	at: Date.now(),
});

async function membershipIn(tx: Transaction, uid: string, placeId: string): Promise<StatementSubscription | undefined> {
	return (await tx.get(subscriptions().doc(subscriptionIdOf(uid, placeId)))).data() as StatementSubscription | undefined;
}

/** Their membership in the group and the community. Asked in the transaction: both may be changing right now. */
async function around(tx: Transaction, uid: string, group: Statement) {
	const [here, above] = await Promise.all([group.statementId, group.parentId].map((id) => membershipIn(tx, uid, id)));

	return { here, above, roles: { group: here?.role, community: above?.role } };
}

/** All they have in a place: the groups of a community, and the branches they follow. */
async function allInside(tx: Transaction, uid: string, placeId: string, wide: boolean) {
	const theirs = subscriptions().where('userId', '==', uid);
	const found = await Promise.all(
		[theirs.where('parentId', '==', placeId), ...(wide ? [theirs.where('topParentId', '==', placeId)] : [])].map((q) => tx.get(q)),
	);

	return new Map(found.flatMap((snap) => snap.docs).map((doc) => [doc.id, doc.data() as StatementSubscription]));
}

/** `wide`: from the community and every group in it. */
export async function removeMember(
	user: SessionUser,
	groupId: string,
	memberId: string,
	{ reason, wide }: { reason: HideReason; wide: boolean },
): Promise<void> {
	if (memberId === user.uid) throw error(400, 'You cannot do this to yourself');
	const group = await groupIManage(user, groupId);
	// Whoever is in the community is in its Announcements.
	if (!wide && isAnnouncements(group)) throw error(400, 'Announcements follows its community');
	const place = wide ? await getStatement(group.parentId) : group;
	if (!place) throw error(404, 'Community not found');
	const placeId = place.statementId;
	const now = Date.now();

	await adminDb.runTransaction(async (tx) => {
		const [me, them, inside, earlier] = await Promise.all([
			around(tx, user.uid, group),
			around(tx, memberId, group),
			allInside(tx, memberId, placeId, wide),
			tx.get(removalRef(memberId, placeId)),
		]);
		const own = wide ? them.above : them.here;
		const known = [them.here, them.above].find((sub) => isActiveRole(sub?.role));
		// In a group without being in its community: removed from both.
		if (!known || !(isActiveRole(own?.role) || (wide && !own))) throw error(404, 'Not a member');
		if (!maySuspend(me.roles, them.roles)) throw error(403, 'You cannot remove this member');
		if (wide && !isAdminRole(me.roles.community)) throw error(403, 'Only community admins can do this');

		const ownId = subscriptionIdOf(memberId, placeId);
		if (own) inside.set(ownId, own);
		const before: KeptMembership[] = own ? [] : [{ id: ownId, role: null, on: [] }];
		if (!own) {
			const person = { uid: memberId, displayName: known.user?.displayName ?? null, email: null, photoURL: known.user?.photoURL ?? null };
			const banned = buildSubscription(place, person as SessionUser, Role.banned);
			tx.set(subscriptions().doc(ownId), { ...banned, ...Object.fromEntries(NOTIFY.map((field) => [field, false])) });
		}
		for (const [id, sub] of inside) {
			// Removed from that group before: this has its own record.
			if (sub.role === Role.banned) continue;
			const on = NOTIFY.filter((field) => sub[field]);
			before.push({ id, role: sub.role, on });
			tx.update(subscriptions().doc(id), {
				role: Role.banned,
				lastUpdate: now,
				...Object.fromEntries(on.map((field) => [field, false])),
			});
		}

		const first = (earlier.data() as RemovalRecord | undefined)?.before ?? [];
		const name = toMemberSummary(known).displayName;
		const record: RemovalRecord = {
			uid: memberId,
			name,
			placeId,
			reason,
			byUid: user.uid,
			at: now,
			// Removed before, and got round it: what they were at first counts.
			before: [...first, ...before.filter(({ id }) => !first.some((kept) => kept.id === id))],
		};
		// The reason and not who did it, as when a member is suspended.
		const notice: NotificationType = {
			userId: memberId,
			parentId: removalParent(placeId),
			parentStatement: place.statement,
			statementType: StatementType.statement,
			text: HIDE_REASONS[reason],
			creatorId: placeId,
			creatorName: place.statement,
			creatorImage: null,
			createdAt: now,
			read: false,
			notificationId: removedNoticeId(memberId, placeId),
			statementId: removalParent(placeId),
			viewedInList: false,
			viewedInContext: false,
			triggerType: NotificationTriggerType.STATEMENT_REPLY,
			sourceApp: SourceApp.CHAT,
			targetPath: wide ? `/c/${placeId}` : `/g/${groupId}`,
		};
		tx.set(removalRef(memberId, placeId), record);
		tx.set(noticeRef(memberId, placeId), notice);
		tx.set(adminDb.collection(LOG).doc(), { ...logEntry(user, groupId, memberId, name), action: 'remove', reason, wide });
	});

	// The member is out: what fails from here on is logged and undoes nothing.
	await closeMemberReports(groupId, memberId).catch(logError('reports not closed'));
	await tellAdminsRemoved(user, group, memberId, reason, now).catch(logError('admins not told of a removal'));
}

/**
 * Lets them back in as what they were, here and in the whole community. The
 * latter, and whoever was an admin, is for the community's admins.
 */
export async function undoRemoval(user: SessionUser, groupId: string, memberId: string): Promise<void> {
	if (memberId === user.uid) throw error(400, 'You cannot do this to yourself');
	const group = await groupIManage(user, groupId);
	await adminDb.runTransaction(async (tx) => {
		const [me, them, ...snaps] = await Promise.all([
			around(tx, user.uid, group),
			around(tx, memberId, group),
			...[groupId, group.parentId].map((id) => tx.get(removalRef(memberId, id))),
		]);
		const records = snaps.flatMap((snap) => (snap.exists ? [snap.data() as RemovalRecord] : []));
		// Undone by another admin meanwhile: nothing to do.
		if (records.length === 0) return;
		const wide = records.some((record) => record.placeId === group.parentId);
		if ((wide || records.some(wasAdmin)) && !isAdminRole(me.roles.community)) {
			throw error(403, 'Only community admins can do this');
		}

		const kept = records.flatMap((record) => record.before);
		const now = await Promise.all(
			kept.map(async ({ id }) => (await tx.get(subscriptions().doc(id))).data() as StatementSubscription | undefined),
		);
		const communitySub = kept.find(({ id }) => id === subscriptionIdOf(memberId, group.parentId));
		// They left the community meanwhile. A group is only for who is in it: they may join both again.
		const mayStay = isActiveRole(communitySub ? communitySub.role : them.roles.community);
		kept.forEach(({ id, role, on }, i) => {
			if (now[i]?.role !== Role.banned) return;
			const ref = subscriptions().doc(id);
			if (!role || !mayStay) tx.delete(ref);
			else tx.update(ref, { role, lastUpdate: Date.now(), ...Object.fromEntries(on.map((field) => [field, true])) });
		});
		for (const { placeId } of records) {
			tx.delete(removalRef(memberId, placeId));
			tx.delete(noticeRef(memberId, placeId));
		}
		tx.set(adminDb.collection(LOG).doc(), { ...logEntry(user, groupId, memberId, records[0].name), action: 'undoRemove' });
	});
	await forgetRemoved(group, memberId).catch(logError('admins’ notices not removed'));
}
