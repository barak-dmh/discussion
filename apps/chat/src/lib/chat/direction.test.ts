import { describe, expect, it } from 'vitest';
import { dirFor, textDirection } from './direction';

describe('text direction', () => {
	it('follows the first letter, also after an emoji', () => {
		expect(textDirection('😀 שלום hello')).toBe('rtl');
		expect(textDirection('😀 hello שלום')).toBe('ltr');
	});

	it('follows the page when there are only emojis', () => {
		expect(textDirection('😀❤️')).toBeNull();
		expect(dirFor('😀❤️')).toBeUndefined();
		expect(dirFor('שלום')).toBe('auto');
	});
});
