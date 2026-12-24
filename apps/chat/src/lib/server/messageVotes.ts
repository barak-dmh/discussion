/** Server-only: agreeing or disagreeing with a group message (admin SDK). */
import { error } from '@sveltejs/kit';
import { Collections } from '@freedi/shared-types';
import type { Evaluation, Statement } from '@freedi/shared-types';
import { canVoteOn, voteOf, type Vote, type Votes } from '$lib/groups/votes';
import { adminDb } from './firebaseAdmin';
import { withTimeout } from './conversation';
import { messageToRespondTo } from './groupWrites';
import { countVote } from './withoutFunctions';
import type { SessionUser } from './writeActions';

const voteRef = (uid: string, messageId: string) =>
	adminDb.collection(Collections.evaluations).doc(`${uid}--${messageId}`);

/**
 * Sets this person's vote on a message, or removes it with 0. The vote itself is
 * sent, not a toggle, so a request that arrives twice changes nothing.
 */
export async function setVote(user: SessionUser, groupId: string, messageId: string, vote: Vote): Promise<void> {
	const message = await messageToRespondTo(user, groupId, messageId);
	if (message.creatorId === user.uid) throw error(400, 'You cannot vote on your own message');

	const messageRef = adminDb.collection(Collections.statements).doc(messageId);
	const ref = voteRef(user.uid, messageId);
	await adminDb.runTransaction(async (tx) => {
		const fresh = (await tx.get(messageRef)).data() as Statement | undefined;
		const before = (await tx.get(ref)).data() as Evaluation | undefined;
		if (!fresh || fresh.deletedAt) throw error(409, 'This message was deleted');
		if ((before?.evaluation ?? 0) === vote) return;

		if (vote === 0) tx.delete(ref);
		else {
			const saved: Evaluation = {
				evaluationId: ref.id,
				statementId: messageId,
				parentId: message.parentId,
				evaluatorId: user.uid,
				// Anybody signed in can read a rating in Freedi: no e-mail address in it.
				evaluator: { uid: user.uid, displayName: user.displayName ?? 'Anonymous', isAnonymous: false },
				evaluation: vote,
				updatedAt: Date.now(),
			};
			tx.set(ref, saved);
		}
		countVote(tx, messageRef, before?.evaluation ?? 0, vote);
	});
}

/** This person's votes on these messages. Asks only about messages somebody voted on. */
export async function votesOf(uid: string, messages: Statement[]): Promise<Votes> {
	const voted = messages.filter((m) => canVoteOn(m, uid) && (m.evaluation?.numberOfEvaluators ?? 0) > 0);
	if (voted.length === 0) return {};
	const snaps = await withTimeout(adminDb.getAll(...voted.map((m) => voteRef(uid, m.statementId))), 'votes');

	return Object.fromEntries(
		snaps
			.map((snap, i) => [voted[i].statementId, voteOf(snap.data()?.evaluation)] as const)
			.filter(([, vote]) => vote !== 0),
	);
}
