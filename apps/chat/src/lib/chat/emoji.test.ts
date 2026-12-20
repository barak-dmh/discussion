import { describe, expect, it } from 'vitest';
import { EMOJI_GROUPS, withRecent } from './emoji';

describe('emoji', () => {
	it('puts the newest emoji first, without repeats', () => {
		expect(withRecent(['👍', '❤️', '🎉'], '❤️')).toEqual(['❤️', '👍', '🎉']);
	});

	it('keeps at most 24 recent emojis', () => {
		const many = EMOJI_GROUPS[0].emojis.slice(0, 24);
		const next = withRecent(many, '🚀');
		expect(next).toHaveLength(24);
		expect(next[0]).toBe('🚀');
	});

	it('has no repeated or empty emoji, so every list key is unique', () => {
		for (const { emojis } of EMOJI_GROUPS) {
			expect(new Set(emojis).size).toBe(emojis.length);
			expect(emojis).not.toContain('');
		}
	});
});
