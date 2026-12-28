/** An admin suspends a member for a while, or ends it early. What it stops is checked with `suspensions.ts`. */
import { error } from '@sveltejs/kit';
import { Collections, NotificationTriggerType, SourceApp, StatementType } from '@freedi/shared-types';
import type { NotificationType, Statement, StatementSubscription } from '@freedi/shared-types';
import { HIDE_REASONS, type HideReason } from '$lib/groups/hidden';
import { isAdminRole, subscriptionIdOf, toMemberSummary } from '$lib/groups/model';
import {
	SUSPEND_FOR,
	maySuspend,
	suspendedNoticeId,
	suspensionParent,
	type SuspendFor,
} from '$lib/groups/suspensions';
import { adminDb } from './firebaseAdmin';
import { rolesOf } from './groups';
import { LOG, closeMemberReports, forgetSuspended, groupIManage, tellAdminsSuspended } from './reports';
import { suspensionRef, type SuspensionRecord } from './suspensions';
import type { SessionUser } from './writeActions';

/** The group and the member, once this person is known to be allowed to suspend them. */
async function suspendable(user: SessionUser, groupId: string, memberId: string) {
	if (memberId === user.uid) throw error(400, 'You cannot do this to yourself');
	const group = await groupIManage(user, groupId);
	const places = [groupId, group.parentId];
	const [mine, theirs] = await Promise.all([user.uid, memberId].map((uid) => rolesOf(uid, places)));
	const at = (roles: typeof mine) => ({ group: roles.get(groupId), community: roles.get(group.parentId) });
	if (theirs.size === 0) throw error(404, 'Not a member');
	if (!maySuspend(at(mine), at(theirs))) throw error(403, 'You cannot suspend this member');

	return { group, isCommunityAdmin: isAdminRole(at(mine).community) };
}

async function nameOf(uid: string, group: Statement): Promise<string> {
	const subs = adminDb.collection(Collections.statementsSubscribe);
	const snaps = await adminDb.getAll(...[group.statementId, group.parentId].map((id) => subs.doc(subscriptionIdOf(uid, id))));
	const sub = snaps.find((snap) => snap.exists)?.data() as StatementSubscription | undefined;

	return sub ? toMemberSummary(sub).displayName : 'Member';
}

const noticeRef = (uid: string, placeId: string) =>
	adminDb.collection(Collections.inAppNotifications).doc(suspendedNoticeId(uid, placeId));

const logError = (what: string) => (e: unknown) =>
	console.error(`[chat] ${what}:`, e instanceof Error ? e.message : e);

const logEntry = (user: SessionUser, group: Statement, memberId: string, memberName: string) => ({
	messageId: null,
	writerId: memberId,
	writerName: memberName,
	groupId: group.statementId,
	byUid: user.uid,
	byName: user.displayName ?? 'Anonymous',
	at: Date.now(),
});

/** `wide`: in every group of the community. Suspending again replaces what was there. */
export async function suspendMember(
	user: SessionUser,
	groupId: string,
	memberId: string,
	{ length, reason, wide }: { length: SuspendFor; reason: HideReason; wide: boolean },
): Promise<void> {
	const { group, isCommunityAdmin } = await suspendable(user, groupId, memberId);
	if (wide && !isCommunityAdmin) throw error(403, 'Only community admins can do this');
	const name = await nameOf(memberId, group);
	const placeId = wide ? group.parentId : groupId;
	const now = Date.now();
	const record: SuspensionRecord = {
		uid: memberId,
		placeId,
		until: now + SUSPEND_FOR[length].ms,
		reason,
		byUid: user.uid,
		at: now,
	};
	// The reason and not who did it, as when a message is hidden.
	const notice: NotificationType = {
		userId: memberId,
		parentId: suspensionParent(placeId),
		parentStatement: group.statement,
		statementType: StatementType.statement,
		text: HIDE_REASONS[reason],
		creatorId: groupId,
		creatorName: group.statement,
		creatorImage: null,
		createdAt: now,
		read: false,
		notificationId: suspendedNoticeId(memberId, placeId),
		statementId: suspensionParent(placeId),
		viewedInList: false,
		viewedInContext: false,
		triggerType: NotificationTriggerType.STATEMENT_REPLY,
		sourceApp: SourceApp.CHAT,
		targetPath: `/g/${groupId}`,
	};
	const batch = adminDb.batch();
	batch.set(suspensionRef(memberId, placeId), record);
	batch.set(noticeRef(memberId, placeId), notice);
	batch.set(adminDb.collection(LOG).doc(), { ...logEntry(user, group, memberId, name), action: 'suspend', reason, length, wide });
	await batch.commit();

	// The member is suspended: what fails from here on is logged and undoes nothing.
	await closeMemberReports(groupId, memberId).catch(logError('reports not closed'));
	await tellAdminsSuspended(user, group, memberId, reason, now).catch(logError('admins not told of a suspension'));
}

/** Ends it early, here and in the whole community. The latter is for the community's admins. */
export async function endSuspension(user: SessionUser, groupId: string, memberId: string): Promise<void> {
	const { group, isCommunityAdmin } = await suspendable(user, groupId, memberId);
	const name = await nameOf(memberId, group);
	const places = [groupId, group.parentId];
	await adminDb.runTransaction(async (tx) => {
		const snaps = await Promise.all(places.map((id) => tx.get(suspensionRef(memberId, id))));
		const active = places.filter((_, i) => ((snaps[i].data() as SuspensionRecord | undefined)?.until ?? 0) > Date.now());
		// Over by itself meanwhile: nothing to do.
		if (active.length === 0) return;
		if (active.includes(group.parentId) && !isCommunityAdmin) throw error(403, 'Only community admins can do this');
		for (const placeId of active) {
			tx.delete(suspensionRef(memberId, placeId));
			tx.delete(noticeRef(memberId, placeId));
		}
		tx.set(adminDb.collection(LOG).doc(), { ...logEntry(user, group, memberId, name), action: 'unsuspend' });
	});
	await forgetSuspended(group, memberId).catch(logError('admins’ notices not removed'));
}
