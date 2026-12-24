import { describe, expect, it } from 'vitest';
import { AGREE, DISAGREE, canVoteOn, countsOf, isVote, voteOf, withVote } from '../votes';

describe('votes', () => {
	it('moves one person between the sides', () => {
		const start = { agree: 2, disagree: 1 };
		expect(withVote(start, 0, AGREE)).toEqual({ agree: 3, disagree: 1 });
		expect(withVote(start, AGREE, DISAGREE)).toEqual({ agree: 1, disagree: 2 });
		expect(withVote(start, DISAGREE, 0)).toEqual({ agree: 2, disagree: 0 });
		expect(withVote(start, AGREE, AGREE)).toEqual(start);
	});

	it('reads the counts Freedi keeps on the message', () => {
		expect(countsOf({})).toEqual({ agree: 0, disagree: 0 });
		expect(countsOf({ evaluation: { numberOfProEvaluators: 4, numberOfConEvaluators: 1 } as never })).toEqual({
			agree: 4,
			disagree: 1,
		});
	});

	it('takes only the side of a finer rating', () => {
		expect([voteOf(0.5), voteOf(-0.5), voteOf(0), voteOf(undefined)]).toEqual([1, -1, 0, 0]);
	});

	it('accepts only the three votes', () => {
		expect([1, -1, 0].every(isVote)).toBe(true);
		expect([0.5, 2, '1', null, NaN].some(isVote)).toBe(false);
	});

	it('refuses my own and deleted messages', () => {
		expect(canVoteOn({ creatorId: 'me' }, 'me')).toBe(false);
		expect(canVoteOn({ creatorId: 'dana', deletedAt: 5 }, 'me')).toBe(false);
		expect(canVoteOn({ creatorId: 'dana' }, 'me')).toBe(true);
	});
});
