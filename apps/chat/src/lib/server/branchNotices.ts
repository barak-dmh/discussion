/**
 * Tells people about a new reply in a branch, for a developer's own Firebase
 * project. Same rule and same data as Freedi-app's functions, which do this on
 * the shared projects: it is for whoever wrote the message, replied to it or
 * follows it, unless they turned this branch off with its bell.
 */
import { Collections, NotificationTriggerType, SourceApp } from '@freedi/shared-types';
import type { NotificationType, Statement, StatementSubscription } from '@freedi/shared-types';
import { branchFollowState } from '$lib/groups/branchFollow';
import { fullText } from '$lib/groups/messageText';
import { branchPath } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { othersIn, pushBody, pushTo, settingsOf } from './groupPush';

export async function notifyBranch(reply: Statement, root: Statement, tagged = new Set<string>()): Promise<void> {
	const [replies, follows] = await Promise.all([
		adminDb.collection(Collections.statements).where('parentId', '==', root.statementId).get(),
		adminDb.collection(Collections.statementsSubscribe).where('statementId', '==', root.statementId).get(),
	]);
	const now = Date.now();
	const followOf = new Map(
		follows.docs.map((d) => d.data() as StatementSubscription).map((sub) => [sub.userId, sub] as const),
	);
	const inBranch = new Set([root.creatorId, ...replies.docs.map((d) => (d.data() as Statement).creatorId)]);
	// Whoever left the group hears nothing more from it.
	const members = (await othersIn(root.parentId, reply.creatorId))
		.filter(({ userId }) => {
			if (tagged.has(userId)) return false;
			const state = branchFollowState(followOf.get(userId), inBranch.has(userId), now);

			return state !== 'off' && state !== 'none';
		})
		// The choice made for the branch decides about the push, not the group's.
		.map((sub) => followOf.get(sub.userId) ?? sub);
	if (members.length === 0) return;
	const settings = await settingsOf(members.map((sub) => sub.userId));

	const batch = adminDb.batch();
	for (const { userId } of members) {
		const own = settings.get(userId);
		if (own?.muted || own?.defaultChannels?.inApp === false) continue;
		const notificationId = `${userId}_${reply.statementId}`;
		const notice: NotificationType = {
			userId,
			parentId: root.statementId,
			parentStatement: root.statement,
			statementType: reply.statementType,
			text: fullText(reply),
			creatorId: reply.creatorId,
			creatorName: reply.creator.displayName,
			creatorImage: reply.creator.photoURL ?? null,
			createdAt: reply.createdAt,
			read: false,
			notificationId,
			statementId: reply.statementId,
			viewedInList: false,
			viewedInContext: false,
			triggerType: NotificationTriggerType.STATEMENT_REPLY,
			sourceApp: SourceApp.CHAT,
			targetPath: `/q/${root.statementId}`,
		};
		batch.set(adminDb.collection(Collections.inAppNotifications).doc(notificationId), notice);
	}
	await batch.commit();

	await pushTo(members, settings, {
		title: root.statement.slice(0, 80),
		body: pushBody(reply),
		url: branchPath(root.parentId, root.statementId),
		tag: root.statementId,
	});
}
