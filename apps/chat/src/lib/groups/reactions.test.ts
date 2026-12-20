import { describe, expect, it } from 'vitest';
import { QUICK_REACTIONS, isReactionEmoji, summarize, withReaction } from './reactions';

describe('reactions', () => {
	it('keeps one reaction per person', () => {
		const first = withReaction({ bob: '😂' }, 'alice', '👍');
		expect(withReaction(first, 'alice', '❤️')).toEqual({ bob: '😂', alice: '❤️' });
	});

	it('takes a reaction back', () => {
		expect(withReaction({ bob: '😂', alice: '👍' }, 'alice', null)).toEqual({ bob: '😂' });
	});

	it('shows the most used emoji first and counts people', () => {
		expect(summarize({ a: '👍', b: '❤️', c: '❤️' })).toEqual({ emojis: ['❤️', '👍'], total: 3 });
	});

	it('accepts only emojis the app offers', () => {
		expect(QUICK_REACTIONS.every(isReactionEmoji)).toBe(true);
		expect(isReactionEmoji('<b>')).toBe(false);
		expect(isReactionEmoji('👍👍')).toBe(false);
		expect(isReactionEmoji(null)).toBe(false);
	});
});
