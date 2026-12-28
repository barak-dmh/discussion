/**
 * Tells people that they were tagged. The chat does this itself on every
 * project: Freedi-app's functions know nothing about tags. They do push each
 * message to whoever wants all of them, and those get no second push from here.
 */
import { Collections, NotificationFrequency, NotificationTriggerType, SourceApp } from '@freedi/shared-types';
import type { NotificationSettings, NotificationType, Statement, StatementSubscription } from '@freedi/shared-types';
import { fullText } from '$lib/groups/messageText';
import { mentionNoticeId, mentionedIn, type Mention } from '$lib/groups/mentions';
import { branchPath, isActiveRole, subscriptionIdOf, toMemberSummary, unreadCount } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { pushBody, pushTo, settingsOf } from './groupPush';
import { mentionReaches, pushAllowed } from './pushAllowed';
import { isOn as withoutFunctions } from './withoutFunctions';

async function subscriptionsOf(uids: string[], statementId: string): Promise<StatementSubscription[]> {
	if (uids.length === 0) return [];
	const refs = uids.map((uid) =>
		adminDb.collection(Collections.statementsSubscribe).doc(subscriptionIdOf(uid, statementId)),
	);
	const snaps = await adminDb.getAll(...refs);

	return snaps.filter((snap) => snap.exists).map((snap) => snap.data() as StatementSubscription);
}

/**
 * Of the people the browser says are tagged: members of the group whose name is in the text.
 * `stored`: whom the message tagged before an edit. It has the names they had then, and those still count.
 */
export async function checkMentions(
	text: string,
	claimed: Mention[],
	groupId: string,
	stored: Mention[] = [],
): Promise<Mention[]> {
	const uids = [...new Set(claimed.map((m) => m.uid))].filter((uid) => !uid.includes('/'));
	const members = (await subscriptionsOf(uids, groupId)).filter((sub) => isActiveRole(sub.role));

	const known = members.map(toMemberSummary).map(({ uid, displayName }) => ({ uid, name: displayName }));
	const earlier = stored.filter((m) => known.some(({ uid }) => uid === m.uid));

	return mentionedIn(text, [...earlier, ...known]);
}

export interface MentionAudience {
	members: StatementSubscription[];
	settings: Map<string, NotificationSettings>;
}

/** Those who want to hear that they were tagged. The group decides, also in a branch they turned off. */
export async function mentionAudience(mentions: Mention[], writerId: string, groupId: string): Promise<MentionAudience> {
	const uids = mentions.map((m) => m.uid).filter((uid) => uid !== writerId);
	const [subs, settings] = await Promise.all([subscriptionsOf(uids, groupId), settingsOf(uids)]);
	const now = Date.now();

	return {
		members: subs.filter((sub) => isActiveRole(sub.role) && mentionReaches(settings.get(sub.userId), sub, now)),
		settings,
	};
}

/** Whom Freedi's functions push this new message to anyway. */
async function pushedAnyway(message: Statement, { members, settings }: MentionAudience): Promise<Set<string>> {
	const now = Date.now();
	const subs = await subscriptionsOf(members.map((m) => m.userId), message.parentId);

	return new Set(
		subs
			.filter((sub) => {
				const own = settings.get(sub.userId);
				const frequency = sub.notificationFrequency ?? own?.defaultFrequency ?? NotificationFrequency.INSTANT;

				return (
					sub.getPushNotification && frequency === NotificationFrequency.INSTANT && pushAllowed(own, sub, now)
				);
			})
			.map((sub) => sub.userId),
	);
}

/** Whether this person's unread count of the group still includes the message. */
function isUnread(message: Statement, group: Statement, sub: StatementSubscription): boolean {
	return unreadCount(group, sub) > 0 && (sub.lastReadTimestamp ?? 0) < message.createdAt;
}

/** `edited`: the tag was added to an old message, which nobody else sends a push for. */
export async function tellMentioned(
	message: Statement,
	group: Statement,
	audience: MentionAudience,
	{ branch = null, edited = false }: { branch?: Statement | null; edited?: boolean } = {},
): Promise<void> {
	const { members, settings } = audience;
	if (members.length === 0) return;
	const targetPath = branch ? branchPath(group.statementId, branch.statementId) : `/g/${group.statementId}`;

	const batch = adminDb.batch();
	for (const sub of members) {
		const { userId } = sub;
		if (settings.get(userId)?.defaultChannels?.inApp === false) continue;
		// The bell counts a late one by itself; any other is counted with its group.
		const late = edited && !branch && !isUnread(message, group, sub);
		const notificationId = mentionNoticeId(userId, message.statementId, late);
		const notice: NotificationType = {
			userId,
			parentId: message.parentId,
			parentStatement: (branch ?? group).statement,
			statementType: message.statementType,
			text: fullText(message),
			creatorId: message.creatorId,
			creatorName: message.creator.displayName,
			creatorImage: message.creator.photoURL ?? null,
			createdAt: edited ? Date.now() : message.createdAt,
			read: false,
			notificationId,
			statementId: message.statementId,
			viewedInList: false,
			viewedInContext: false,
			triggerType: NotificationTriggerType.STATEMENT_REPLY,
			sourceApp: SourceApp.CHAT,
			targetPath,
		};
		batch.set(adminDb.collection(Collections.inAppNotifications).doc(notificationId), notice);
		// Tagged once before, and the tag was taken out in between: one notice is enough.
		if (edited) batch.delete(adminDb.collection(Collections.inAppNotifications).doc(mentionNoticeId(userId, message.statementId, !late)));
	}
	await batch.commit();

	const pushed = edited || withoutFunctions() ? new Set<string>() : await pushedAnyway(message, audience);
	await pushTo(
		members
			.filter((sub) => !pushed.has(sub.userId))
			// The tag was let through above: only the account's push switch and quiet hours are left to check.
			.map((sub) => ({ ...sub, notificationFrequency: NotificationFrequency.INSTANT })),
		settings,
		{
			title: group.statement.slice(0, 80),
			body: pushBody(message),
			url: targetPath,
			// Its own tag, so that the next ordinary message does not replace it.
			tag: `mention-${message.statementId}`,
		},
	);
}
