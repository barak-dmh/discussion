import { describe, expect, it } from 'vitest';
import { dirFor, lastLineDirection, textDirection } from './direction';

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

describe('lastLineDirection', () => {
	it('goes by the first letter of the last line', () => {
		expect(lastLineDirection('שלום\nhello עברית')).toBe('ltr');
		expect(lastLineDirection('hello\nשלום English')).toBe('rtl');
		expect(lastLineDirection('مرحبا')).toBe('rtl');
	});

	it('does not count links and tagged names', () => {
		expect(lastLineDirection('https://example.com שלום')).toBe('rtl');
		expect(lastLineDirection('@Dana שלום', ['Dana'])).toBe('rtl');
		expect(lastLineDirection('שלום\nhttps://example.com')).toBe('ltr');
	});

	it('is left-to-right for a last line of emojis, and nothing for a whole message of them', () => {
		expect(lastLineDirection('שלום\n😀')).toBe('ltr');
		expect(lastLineDirection('😀\n😀')).toBeNull();
	});
});
