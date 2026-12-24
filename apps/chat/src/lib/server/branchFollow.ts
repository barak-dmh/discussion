/**
 * Reading and saving how someone hears about one branch (see
 * `$lib/groups/branchFollow`). Only a reader of the group may, and only for a
 * message of that group's own conversation.
 */
import { error } from '@sveltejs/kit';
import { Collections, Role } from '@freedi/shared-types';
import type { NotificationSettings, Statement, StatementSubscription } from '@freedi/shared-types';
import { FREQUENCY_OF, branchFollowState, type BranchChoice, type BranchFollowState } from '$lib/groups/branchFollow';
import { isGroup, isMessage, subscriptionIdOf } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { readAccessOf } from './groups';
import type { SessionUser } from './writeActions';

const subscriptions = () => adminDb.collection(Collections.statementsSubscribe);

async function branchOf(user: SessionUser, groupId: string, messageId: string): Promise<Statement> {
	const [group, message] = await Promise.all([getStatement(groupId), getStatement(messageId)]);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	if (!message || !isMessage(message) || message.parentId !== groupId) throw error(404, 'Message not found');
	const { readable } = await readAccessOf(group, group.parentId, user.uid);
	if (!readable) throw error(403, 'You cannot read this group');

	return message;
}

/** Wrote the message, or replied to it. */
async function takesPart(uid: string, message: Statement): Promise<boolean> {
	if (message.creatorId === uid) return true;
	const mine = await adminDb
		.collection(Collections.statements)
		.where('parentId', '==', message.statementId)
		.where('creatorId', '==', uid)
		.limit(1)
		.get();

	return !mine.empty;
}

export async function getBranchFollow(user: SessionUser, groupId: string, messageId: string): Promise<BranchFollowState> {
	const message = await branchOf(user, groupId, messageId);
	const [snap, part, settings] = await Promise.all([
		subscriptions().doc(subscriptionIdOf(user.uid, messageId)).get(),
		takesPart(user.uid, message),
		adminDb.collection(Collections.notificationSettings).doc(user.uid).get(),
	]);
	const general = (settings.data() as NotificationSettings | undefined)?.defaultFrequency;

	return branchFollowState(snap.data() as StatementSubscription | undefined, part, Date.now(), general);
}

export async function setBranchFollow(
	user: SessionUser,
	groupId: string,
	messageId: string,
	choice: BranchChoice,
): Promise<void> {
	const message = await branchOf(user, groupId, messageId);
	const now = Date.now();
	const ref = subscriptions().doc(subscriptionIdOf(user.uid, messageId));
	const existing = (await ref.get()).data() as StatementSubscription | undefined;

	const update: Record<string, unknown> = {
		notificationFrequency: FREQUENCY_OF[choice],
		getInAppNotification: true,
		mutedUntil: 0,
		lastUpdate: now,
	};
	if (choice !== 'off') update.getPushNotification = true;
	if (!existing) {
		// No email in `user`: people in a branch are not shown each other's.
		// Kept with the group's other records, so leaving the group ends it too.
		Object.assign(update, {
			statementsSubscribeId: ref.id,
			statementId: messageId,
			userId: user.uid,
			role: Role.member,
			user: {
				uid: user.uid,
				displayName: user.displayName ?? 'User',
				photoURL: user.photoURL ?? null,
			},
			parentId: groupId,
			topParentId: message.topParentId ?? groupId,
			statementType: message.statementType,
			statement: { statementId: messageId, statement: message.statement, statementType: message.statementType },
			getPushNotification: true,
			getEmailNotification: false,
			createdAt: now,
		});
	}
	await ref.set(update, { merge: true });
}
