import { describe, expect, it, vi } from 'vitest';

vi.mock('../firebaseAdmin', () => ({ adminDb: { collection: () => ({ doc: (id: string) => ({ id }) }) } }));

import { writeParagraphs, type StoredParagraph } from '../messageBody';

const MESSAGE = {
	statementId: 'm1',
	parentId: 'g1',
	topParentId: 'c1',
	parents: ['c1', 'g1'],
	accessScope: 'g1',
	creatorId: 'me',
	creator: { uid: 'me', displayName: 'Me' },
} as never;
const writer = () => ({ set: vi.fn(), update: vi.fn(), delete: vi.fn() });
const stored = (...texts: string[]) =>
	texts.map((statement, order) => ({ ref: { id: `p${order}` }, data: { statement, order } })) as unknown as StoredParagraph[];

describe('writeParagraphs', () => {
	it('stores each line as a paragraph under the message, as Freedi does', () => {
		const tx = writer();
		writeParagraphs(tx, MESSAGE, ['Monday', 'at 10']);
		expect(tx.set.mock.calls.map(([, data]) => data)).toMatchObject([
			{ statement: 'Monday', statementType: 'paragraph', parentId: 'm1', topParentId: 'c1', parents: ['c1', 'g1', 'm1'], accessScope: 'g1', order: 0 },
			{ statement: 'at 10', statementType: 'paragraph', order: 1, creatorId: 'me' },
		]);
	});

	it('uses the paragraphs again that are there already', () => {
		const tx = writer();
		writeParagraphs(tx, MESSAGE, ['Monday', 'at 11', 'bring cake'], stored('Monday', 'at 10'));
		expect(tx.update).toHaveBeenCalledTimes(1);
		expect(tx.update.mock.calls[0]).toMatchObject([{ id: 'p1' }, { statement: 'at 11' }]);
		expect(tx.set).toHaveBeenCalledTimes(1);
		expect(tx.delete).not.toHaveBeenCalled();
	});

	it('removes those that are left over', () => {
		const tx = writer();
		writeParagraphs(tx, MESSAGE, ['Monday'], stored('Monday', 'at 10'));
		expect(tx.delete.mock.calls).toEqual([[{ id: 'p1' }]]);
	});
});
