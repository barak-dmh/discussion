/**
 * Agree or disagree with a group message. A vote is an ordinary Freedi rating
 * (`evaluations/{uid}--{messageId}`, 1 or -1), and the message carries the
 * counts, so the live message listener delivers them.
 */
import type { Statement } from '@freedi/shared-types';

export const AGREE = 1;
export const DISAGREE = -1;
/** 0 = no vote. */
export type Vote = typeof AGREE | typeof DISAGREE | 0;

/** My votes by message id. A message without one is missing. */
export type Votes = Record<string, Vote>;

export interface VoteCounts {
	agree: number;
	disagree: number;
}

export function isVote(value: unknown): value is Vote {
	return value === AGREE || value === DISAGREE || value === 0;
}

/** Other Freedi apps also store ratings between -1 and 1: only the side counts here. */
export function voteOf(evaluation: unknown): Vote {
	return typeof evaluation === 'number' ? ((Math.sign(evaluation) || 0) as Vote) : 0;
}

export function countsOf(message: Pick<Statement, 'evaluation'>): VoteCounts {
	const { numberOfProEvaluators = 0, numberOfConEvaluators = 0 } = message.evaluation ?? {};

	return { agree: Math.max(0, numberOfProEvaluators), disagree: Math.max(0, numberOfConEvaluators) };
}

export function sameCounts(a: VoteCounts, b: VoteCounts): boolean {
	return a.agree === b.agree && a.disagree === b.disagree;
}

/** The counts after one person changes from one vote to another. */
export function withVote(counts: VoteCounts, from: Vote, to: Vote): VoteCounts {
	const count = (side: Vote) => Number(to === side) - Number(from === side);

	return {
		agree: Math.max(0, counts.agree + count(AGREE)),
		disagree: Math.max(0, counts.disagree + count(DISAGREE)),
	};
}

/** Nobody votes on their own words, or on a message that is gone. */
export function canVoteOn(message: Pick<Statement, 'creatorId' | 'deletedAt'>, uid: string): boolean {
	return message.creatorId !== uid && !message.deletedAt;
}
