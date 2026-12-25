import { describe, expect, it } from 'vitest';
import { cleanQuery, foundPath, snippetOf } from '../search';

const hit = (text: string, query: string) => snippetOf(text, cleanQuery(query))?.hit;

describe('snippetOf', () => {
	it('ignores case, accents and Hebrew vowel points, and shows the text as written', () => {
		expect(hit('Meet at the CAFÉ now', 'cafe')).toBe('CAFÉ');
		expect(hit('Meet at the cafe', 'Café')).toBe('cafe');
		expect(hit('אמרנו שָׁלוֹם לכולם', 'שלום')).toBe('שָׁלוֹם');
		expect(hit('😀😀 hello', 'HELLO')).toBe('hello');
	});

	it('finds nothing for other words, an empty query or an empty (deleted) message', () => {
		expect(hit('hello', 'bye')).toBeUndefined();
		expect(hit('hello', '  ')).toBeUndefined();
		expect(hit('', 'hello')).toBeUndefined();
	});

	it('keeps a short message whole', () => {
		expect(snippetOf('see you at noon', 'at')).toEqual({ before: 'see you ', hit: 'at', after: ' noon' });
	});

	it('starts near the hit in a long message, never past it', () => {
		const long = snippetOf(`${'word '.repeat(50)}target and more`, 'target');
		expect(long?.before.startsWith('…word')).toBe(true);
		expect(long?.before.length).toBeLessThan(40);
		expect(snippetOf(`${'x'.repeat(200)}target`, 'target')).toEqual({ before: '…', hit: 'target', after: '' });
	});
});

describe('foundPath', () => {
	it('opens the group or the branch at the message', () => {
		expect(foundPath({ groupId: 'g', branchOf: null, messageId: 'm' })).toBe('/g/g?m=m');
		expect(foundPath({ groupId: 'g', branchOf: 'r', messageId: 'm' })).toBe('/g/g/b/r?m=m');
	});
});
