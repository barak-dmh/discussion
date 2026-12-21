/**
 * Push for a new group message, for a developer's own Firebase project. The
 * shared projects get theirs from Freedi-app's functions, so only
 * `withoutFunctions.ts` calls this.
 */
import { getMessaging } from 'firebase-admin/messaging';
import { Collections } from '@freedi/shared-types';
import type { NotificationSettings, Statement, StatementSubscription } from '@freedi/shared-types';
import { isActiveRole } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { pushAllowed } from './pushAllowed';

const MAX_IDS_PER_QUERY = 30;
const MAX_TOKENS_PER_SEND = 500;
const MAX_BODY_LENGTH = 140;
const DEAD_TOKEN = 'messaging/registration-token-not-registered';

function chunks<T>(list: T[], size: number): T[][] {
	return Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
		list.slice(i * size, (i + 1) * size),
	);
}

/** The saved notification settings of these people; missing when never saved. */
async function settingsOf(uids: string[]): Promise<Map<string, NotificationSettings>> {
	if (uids.length === 0) return new Map();
	const refs = uids.map((uid) => adminDb.collection(Collections.notificationSettings).doc(uid));
	const snaps = await adminDb.getAll(...refs);

	return new Map(
		snaps.filter((snap) => snap.exists).map((snap) => [snap.id, snap.data() as NotificationSettings]),
	);
}

export async function pushGroupMessage(message: Statement): Promise<void> {
	const groupId = message.parentId;
	const tokensOf = adminDb.collection(Collections.pushNotifications);
	const subscriptions = await adminDb
		.collection(Collections.statementsSubscribe)
		.where('statementId', '==', groupId)
		.where('getPushNotification', '==', true)
		.get();
	const members = subscriptions.docs
		.map((d) => d.data() as StatementSubscription)
		.filter((sub) => isActiveRole(sub.role) && sub.userId !== message.creatorId);
	const settings = await settingsOf(members.map((sub) => sub.userId));
	const now = Date.now();
	const uids = members
		.filter((sub) => pushAllowed(settings.get(sub.userId), sub, now))
		.map((sub) => sub.userId);
	if (uids.length === 0) return;
	const found = await Promise.all(
		chunks(uids, MAX_IDS_PER_QUERY).map((ids) => tokensOf.where('userId', 'in', ids).get()),
	);
	const tokens = found.flatMap((snap) => snap.docs.map((d) => d.id));
	if (tokens.length === 0) return;

	const group = (await adminDb.collection(Collections.statements).doc(groupId).get()).data();
	// Data only: with a `notification` part the browser would show it a second time.
	const data = {
		title: String(group?.statement ?? 'WizCol-Chat'),
		body: `${message.creator?.displayName ?? ''}: ${message.statement}`.slice(0, MAX_BODY_LENGTH),
		url: `/g/${groupId}`,
		tag: groupId,
	};
	for (const batch of chunks(tokens, MAX_TOKENS_PER_SEND)) {
		const { responses } = await getMessaging().sendEachForMulticast({
			tokens: batch,
			data,
			webpush: { headers: { Urgency: 'high' } },
		});
		const dead = batch.filter((_, i) => responses[i].error?.code === DEAD_TOKEN);
		await Promise.all(dead.map((token) => tokensOf.doc(token).delete()));
	}
}
