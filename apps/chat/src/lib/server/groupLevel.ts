/** Reading and saving what someone hears from one group (see `$lib/groups/groupLevel`). Members only. */
import { error } from '@sveltejs/kit';
import { Collections } from '@freedi/shared-types';
import type { NotificationSettings, StatementSubscription } from '@freedi/shared-types';
import { CHOICE_OF, groupLevelOf, type GroupLevel } from '$lib/groups/groupLevel';
import { isActiveRole, isGroup, subscriptionIdOf } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import type { SessionUser } from './writeActions';

async function membership(user: SessionUser, groupId: string) {
	const ref = adminDb.collection(Collections.statementsSubscribe).doc(subscriptionIdOf(user.uid, groupId));
	const [group, snap] = await Promise.all([getStatement(groupId), ref.get()]);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	const sub = snap.data() as StatementSubscription | undefined;
	if (!sub || !isActiveRole(sub.role)) throw error(403, 'You are not in this group');

	return { ref, sub };
}

export async function getGroupLevel(user: SessionUser, groupId: string): Promise<GroupLevel> {
	const [{ sub }, settings] = await Promise.all([
		membership(user, groupId),
		adminDb.collection(Collections.notificationSettings).doc(user.uid).get(),
	]);

	return groupLevelOf(sub, Date.now(), (settings.data() as NotificationSettings | undefined)?.defaultFrequency);
}

export async function setGroupLevel(user: SessionUser, groupId: string, level: GroupLevel): Promise<void> {
	const { ref } = await membership(user, groupId);
	await ref.update({
		...CHOICE_OF[level],
		mutedUntil: 0,
		lastUpdate: Date.now(),
		...(level === 'none' ? {} : { getInAppNotification: true, getPushNotification: true }),
	});
}
