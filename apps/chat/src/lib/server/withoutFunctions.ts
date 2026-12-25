/**
 * Stand-in for Freedi-app's Cloud Functions, for a developer's own Firebase
 * project (Cloud Functions need a paid plan). Keeps the chat list's preview,
 * order and unread badges right, the number of options on a question, the votes
 * on a message, and the push for a new group message.
 *
 * Only `npm start` turns it on. With real functions it must stay off, or
 * every message would count twice.
 */
import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { Collections, StatementType, statementToSimpleStatement } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { env } from '$env/dynamic/private';
import { subscriptionIdOf } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { notifyBranch } from './branchNotices';
import { pushGroupMessage } from './groupPush';

export const isOn = (): boolean => env.CHAT_WITHOUT_FUNCTIONS === 'true';

/** `tagged` hear about the message as a tag (`mentions.ts`), not a second time from here. */
export async function afterGroupMessage(message: Statement, tagged: Set<string>): Promise<void> {
	if (!isOn()) return;
	const now = Date.now();
	const batch = adminDb.batch();
	batch.update(adminDb.collection(Collections.statements).doc(message.parentId), {
		descendantMessageCount: FieldValue.increment(1),
		lastSubStatements: [statementToSimpleStatement(message)],
		lastChildUpdate: now,
		lastUpdate: now,
	});
	// A community admin may write in a group without being a member of it.
	const ownSubscription = adminDb
		.collection(Collections.statementsSubscribe)
		.doc(subscriptionIdOf(message.creatorId, message.parentId));
	if ((await ownSubscription.get()).exists) {
		batch.update(ownSubscription, { seenMessageCount: FieldValue.increment(1) });
	}
	await batch.commit();
	// After the counts, so a phone that asks for its unread total gets the new one.
	// Not awaited: the sender should not wait for other people's phones.
	void pushGroupMessage(message, tagged).catch((e) =>
		console.error('[chat] push failed:', e instanceof Error ? e.message : e),
	);
}

/** Counted on the message only: a side talk leaves the group's own numbers alone. */
export async function afterBranchReply(reply: Statement, root: Statement, tagged: Set<string>): Promise<void> {
	if (!isOn()) return;
	const now = Date.now();
	await adminDb
		.collection(Collections.statements)
		.doc(root.statementId)
		.update({ descendantMessageCount: FieldValue.increment(1), lastChildUpdate: now, lastUpdate: now });
	void notifyBranch(reply, root, tagged).catch((e) =>
		console.error('[chat] branch notice failed:', e instanceof Error ? e.message : e),
	);
}

/** The counts Freedi's functions keep on a message, in the transaction that saves the vote. */
export function countVote(tx: Transaction, message: DocumentReference, before: number, after: number): void {
	if (!isOn()) return;
	const change = (part: (vote: number) => number) => FieldValue.increment(part(after) - part(before));
	tx.update(message, {
		'evaluation.numberOfEvaluators': change((v) => Number(v !== 0)),
		'evaluation.numberOfProEvaluators': change((v) => Number(v > 0)),
		'evaluation.numberOfConEvaluators': change((v) => Number(v < 0)),
		'evaluation.sumEvaluations': change((v) => v),
		lastUpdate: Date.now(),
	});
}

export async function afterReply(reply: Statement): Promise<void> {
	if (!isOn() || reply.statementType !== StatementType.option) return;
	await adminDb
		.collection(Collections.statements)
		.doc(reply.parentId)
		.update({ optionCount: FieldValue.increment(1) });
}
