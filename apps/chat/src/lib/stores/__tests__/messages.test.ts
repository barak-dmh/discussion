import { describe, expect, it } from 'vitest';
import type { Statement } from '@freedi/shared-types';
import { buildTree, textReader } from '../messages';

const row = (statementId: string, parentId: string, statement: string, more = {}) =>
	({ statementId, parentId, statement, statementType: 'option', createdAt: 1, ...more }) as unknown as Statement;
const line = (id: string, parentId: string, text: string, more = {}) => row(id, parentId, text, { statementType: 'paragraph', ...more });

describe('the lines of an answer', () => {
	it('are one text, and not replies to it', () => {
		const [node] = buildTree(
			[
				row('o1', 'q1', 'Build a park'),
				line('p2', 'o1', 'and benches', { createdAt: 3 }),
				line('p1', 'o1', 'with trees', { createdAt: 2 }),
				row('e1', 'o1', 'Parks help', { statementType: 'evidence' }),
			],
			'q1',
		);
		expect(node.text).toBe('Build a park\nwith trees\nand benches');
		expect(node.children.map((c) => c.statement.statementId)).toEqual(['e1']);
	});

	it('of the question itself are not answers to it', () => {
		const rows = [row('q1', 'top', 'Where?'), line('p1', 'q1', 'Think of the children')];
		expect(buildTree(rows, 'q1')).toEqual([]);
		expect(textReader(rows)(rows[0])).toBe('Where?\nThink of the children');
	});

	it('are not doubled before Freedi has split them, and follow their order', () => {
		const whole = row('o1', 'q1', 'a\nb');
		expect(textReader([whole, line('p1', 'o1', 'b')])(whole)).toBe('a\nb');
		const split = row('o2', 'q1', 'a');
		expect(textReader([line('y', 'o2', 'c', { order: 1 }), line('x', 'o2', 'b', { order: 0 })])(split)).toBe('a\nb\nc');
	});

	it('come from the description when the paragraphs were not loaded', () => {
		expect(textReader([])(row('q2', 'q1', 'Why?', { description: 'one\n\ntwo' }))).toBe('Why?\none\ntwo');
	});
});
