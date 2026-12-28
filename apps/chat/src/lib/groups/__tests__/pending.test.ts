import { describe, expect, it } from 'vitest';
import { goneText } from '../hidden';
import { parseNewId, pendingMessage } from '../pending';

describe('the id of a message I send', () => {
	it('is new for each message, and one the server takes as it is', () => {
		const [a, b] = ['a', 'b'].map((text) => pendingMessage('g1', text, 'me', null, []).statementId);
		expect(a).not.toBe(b);
		expect(parseNewId(a)).toBe(a);
	});

	it('is not taken when it could name something else', () => {
		for (const id of [null, '', 'short', 'a/b/c/d/e/f/g/h/i/j/', 'abc--announcements-and-more', '..................--']) {
			expect(parseNewId(id)).toBeUndefined();
		}
	});
});

describe('a message on its way', () => {
	it('has only what I wrote, and no mark that it was deleted, hidden or edited', () => {
		const mine = pendingMessage('g1', 'first\nsecond', 'me', null, []);

		expect(goneText(mine)).toBeNull();
		expect(mine.editedAt).toBeUndefined();
		expect(mine).toMatchObject({ parentId: 'g1', statement: 'first', description: 'second', creatorId: 'me' });
	});
});
