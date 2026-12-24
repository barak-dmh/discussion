import { beforeEach, describe, expect, it, vi } from 'vitest';

const { docs, updates, access } = vi.hoisted(() => ({
	docs: new Map<string, Record<string, unknown>>(),
	updates: [] as { id: string; data: Record<string, unknown> }[],
	access: { role: 'member', communityRole: null as string | null, readable: true },
}));

vi.mock('../firebaseAdmin', () => ({
	adminDb: {
		collection: () => ({ doc: (id: string) => id }),
		batch: () => ({
			update: (id: string, data: Record<string, unknown>) => updates.push({ id, data }),
			commit: async () => {},
		}),
	},
}));
vi.mock('../conversation', () => ({ getStatement: async (id: string) => docs.get(id) ?? null }));
vi.mock('../groups', () => ({ readAccessOf: async () => access }));
vi.mock('../groupWrites', () => ({ MAX_MESSAGE_LENGTH: 4000 }));

import { editMessage } from '../messageEdit';

const ME = { uid: 'me' } as never;
const group = (extra = {}) => ({ statementId: 'g1', parentId: 'c1', statementType: 'group', ...extra });
const message = (extra = {}) => ({
	statementId: 'm1',
	parentId: 'g1',
	creatorId: 'me',
	statementType: 'statement',
	statement: 'old',
	...extra,
});

describe('editMessage', () => {
	beforeEach(() => {
		updates.length = 0;
		docs.clear();
		docs.set('g1', group());
		docs.set('m1', message());
		Object.assign(access, { role: 'member', communityRole: null, readable: true });
	});

	it('saves the new text and marks it edited', async () => {
		await editMessage(ME, 'g1', 'm1', '  new words ');
		expect(updates).toHaveLength(1);
		expect(updates[0].id).toBe('m1');
		expect(updates[0].data).toMatchObject({ statement: 'new words' });
		expect(typeof updates[0].data.editedAt).toBe('number');
	});

	it('refuses empty text', async () => {
		await expect(editMessage(ME, 'g1', 'm1', '   ')).rejects.toMatchObject({ status: 400 });
		expect(updates).toHaveLength(0);
	});

	it('refuses someone else’s message, even for an admin', async () => {
		access.role = 'admin';
		await expect(editMessage({ uid: 'other' } as never, 'g1', 'm1', 'hijack')).rejects.toMatchObject({ status: 403 });
		expect(updates).toHaveLength(0);
	});

	it('refuses a message that is not in this group (a question page, another group)', async () => {
		docs.set('q1', { statementId: 'q1', parentId: 'top', statementType: 'question' });
		docs.set('opt', message({ statementId: 'opt', parentId: 'q1' }));
		await expect(editMessage(ME, 'g1', 'opt', 'x')).rejects.toMatchObject({ status: 404 });
		await expect(editMessage(ME, 'q1', 'opt', 'x')).rejects.toMatchObject({ status: 404 });
	});

	it('edits a reply inside a branch of the group', async () => {
		docs.set('r1', message({ statementId: 'r1', parentId: 'm1' }));
		await editMessage(ME, 'g1', 'r1', 'fixed');
		expect(updates[0].id).toBe('r1');
	});

	it('refuses someone who may no longer post', async () => {
		access.role = 'banned';
		await expect(editMessage(ME, 'g1', 'm1', 'x')).rejects.toMatchObject({ status: 403 });
	});

	it('keeps the group’s last-message preview in step when it is the latest', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm1', statement: 'old' }] }));
		await editMessage(ME, 'g1', 'm1', 'new');
		const preview = updates.find((u) => u.id === 'g1');
		expect(preview?.data.lastSubStatements).toEqual([{ statementId: 'm1', statement: 'new' }]);
	});

	it('leaves the preview alone when another message is the latest', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm9', statement: 'later' }] }));
		await editMessage(ME, 'g1', 'm1', 'new');
		expect(updates.find((u) => u.id === 'g1')).toBeUndefined();
	});
});
