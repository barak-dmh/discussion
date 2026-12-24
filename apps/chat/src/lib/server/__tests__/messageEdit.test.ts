import { beforeEach, describe, expect, it, vi } from 'vitest';

const { docs, updates, access, found, fresh } = vi.hoisted(() => ({
	// What a transaction reads, when it differs from what the earlier check saw (a change in between).
	fresh: new Map<string, Record<string, unknown>>(),
	found: new Map<string, string[]>(),
	docs: new Map<string, Record<string, unknown>>(),
	updates: [] as { id: string; data: Record<string, unknown> }[],
	access: { role: 'member', communityRole: null as string | null, readable: true },
}));

vi.mock('../firebaseAdmin', () => ({
	adminDb: {
		collection: (name: string) => ({
			doc: (id: string) => `${name}/${id}`,
			where: (field: string) => ({
				get: async () => ({ docs: (found.get(`${name}:${field}`) ?? []).map((ref) => ({ ref })) }),
			}),
		}),
		runTransaction: async (run: (tx: unknown) => Promise<void>) =>
			run({
				get: async (ref: string) => {
					const id = ref.split('/')[1];
					const data = fresh.get(id) ?? docs.get(id);

					return { data: () => data };
				},
				update: (ref: string, data: Record<string, unknown>) => updates.push({ id: ref, data }),
			}),
		batch: () => ({
			update: (id: string, data: Record<string, unknown>) => updates.push({ id, data }),
			commit: async () => {},
		}),
	},
}));
vi.mock('../conversation', () => ({ getStatement: async (id: string) => docs.get(id) ?? null }));
vi.mock('../groups', () => ({ readAccessOf: async () => access }));
vi.mock('../groupWrites', () => ({ MAX_MESSAGE_LENGTH: 4000 }));

import { deleteMessage, editMessage } from '../messageEdit';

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
		found.clear();
		fresh.clear();
		docs.clear();
		docs.set('g1', group());
		docs.set('m1', message());
		Object.assign(access, { role: 'member', communityRole: null, readable: true });
	});

	it('saves the new text and marks it edited', async () => {
		await editMessage(ME, 'g1', 'm1', '  new words ');
		expect(updates).toHaveLength(1);
		expect(updates[0].id).toBe('statements/m1');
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
		expect(updates[0].id).toBe('statements/r1');
	});

	it('refuses someone who may no longer post', async () => {
		access.role = 'banned';
		await expect(editMessage(ME, 'g1', 'm1', 'x')).rejects.toMatchObject({ status: 403 });
	});

	it('keeps the group’s last-message preview in step when it is the latest', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm1', statement: 'old' }] }));
		await editMessage(ME, 'g1', 'm1', 'new');
		const preview = updates.find((u) => u.id === 'statements/g1');
		expect(preview?.data.lastSubStatements).toEqual([{ statementId: 'm1', statement: 'new' }]);
	});

	it('leaves the preview alone when another message is the latest', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm9', statement: 'later' }] }));
		await editMessage(ME, 'g1', 'm1', 'new');
		expect(updates.find((u) => u.id === 'statements/g1')).toBeUndefined();
	});
});

describe('deleteMessage', () => {
	beforeEach(() => {
		updates.length = 0;
		found.clear();
		fresh.clear();
		docs.clear();
		docs.set('g1', group());
		docs.set('m1', message());
		Object.assign(access, { role: 'member', communityRole: null, readable: true });
	});

	it('empties the stored text and marks it deleted', async () => {
		await deleteMessage(ME, 'g1', 'm1');
		expect(updates[0].id).toBe('statements/m1');
		expect(updates[0].data).toMatchObject({ statement: '' });
		expect(typeof updates[0].data.deletedAt).toBe('number');
	});

	it('refuses someone else’s message, even for an admin', async () => {
		access.role = 'admin';
		await expect(deleteMessage({ uid: 'other' } as never, 'g1', 'm1')).rejects.toMatchObject({ status: 403 });
		expect(updates).toHaveLength(0);
	});

	it('refuses a message that was already deleted, and editing it', async () => {
		docs.set('m1', message({ deletedAt: 5, statement: '' }));
		await expect(deleteMessage(ME, 'g1', 'm1')).rejects.toMatchObject({ status: 409 });
		await expect(editMessage(ME, 'g1', 'm1', 'back')).rejects.toMatchObject({ status: 409 });
		expect(updates).toHaveLength(0);
	});

	it('refuses a message outside the group (a question page)', async () => {
		docs.set('q1', { statementId: 'q1', parentId: 'top', statementType: 'question' });
		docs.set('opt', message({ statementId: 'opt', parentId: 'q1' }));
		await expect(deleteMessage(ME, 'g1', 'opt')).rejects.toMatchObject({ status: 404 });
	});

	it('takes the message out of the group’s preview when it was the latest', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm1', statement: 'secret' }] }));
		await deleteMessage(ME, 'g1', 'm1');
		expect(updates.find((u) => u.id === 'statements/g1')?.data.lastSubStatements).toEqual([]);
	});

	it('leaves the preview alone when another message is the latest', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm9', statement: 'later' }] }));
		await deleteMessage(ME, 'g1', 'm1');
		expect(updates.find((u) => u.id === 'statements/g1')).toBeUndefined();
	});

	it('wipes the text from quotes and in-app notices', async () => {
		found.set('statements:replyTo.statementId', ['statements/q9']);
		found.set('inAppNotifications:statementId', ['inAppNotifications/n1']);
		found.set('inAppNotifications:parentId', ['inAppNotifications/n2']);
		await deleteMessage(ME, 'g1', 'm1');
		const wiped = Object.fromEntries(updates.slice(1).map((u) => [u.id, u.data]));
		expect(wiped['statements/q9']).toEqual({ 'replyTo.statement': '' });
		expect(wiped['inAppNotifications/n1']).toEqual({ text: '' });
		expect(wiped['inAppNotifications/n2']).toEqual({ parentStatement: '' });
	});
});

describe('races and branch previews', () => {
	beforeEach(() => {
		updates.length = 0;
		found.clear();
		fresh.clear();
		docs.clear();
		docs.set('g1', group());
		docs.set('m1', message());
		Object.assign(access, { role: 'member', communityRole: null, readable: true });
	});

	it('an edit that read before a delete committed writes nothing', async () => {
		fresh.set('m1', message({ deletedAt: 9, statement: '' }));
		await expect(editMessage(ME, 'g1', 'm1', 'back again')).rejects.toMatchObject({ status: 409 });
		expect(updates).toHaveLength(0);
	});

	it('a delete that lost the race to another delete writes nothing', async () => {
		fresh.set('m1', message({ deletedAt: 9, statement: '' }));
		await expect(deleteMessage(ME, 'g1', 'm1')).rejects.toMatchObject({ status: 409 });
		expect(updates).toHaveLength(0);
	});

	it('rebuilds the preview from what is stored now, keeping a message sent in between', async () => {
		docs.set('g1', group({ lastSubStatements: [{ statementId: 'm1', statement: 'old' }] }));
		fresh.set('g1', group({ lastSubStatements: [{ statementId: 'm2', statement: 'newer' }, { statementId: 'm1', statement: 'old' }] }));
		await editMessage(ME, 'g1', 'm1', 'edited');
		expect(updates.find((u) => u.id === 'statements/g1')?.data.lastSubStatements).toEqual([
			{ statementId: 'm2', statement: 'newer' },
			{ statementId: 'm1', statement: 'edited' },
		]);
	});

	it('cleans and updates the copy kept on the branch root', async () => {
		docs.set('m1', message({ lastSubStatements: [{ statementId: 'r1', statement: 'secret reply' }] }));
		docs.set('r1', message({ statementId: 'r1', parentId: 'm1' }));
		await editMessage(ME, 'g1', 'r1', 'fixed');
		expect(updates.find((u) => u.id === 'statements/m1')?.data.lastSubStatements).toEqual([
			{ statementId: 'r1', statement: 'fixed' },
		]);
		updates.length = 0;
		await deleteMessage(ME, 'g1', 'r1');
		expect(updates.find((u) => u.id === 'statements/m1')?.data.lastSubStatements).toEqual([]);
	});
});
