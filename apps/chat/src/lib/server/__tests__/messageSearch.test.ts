import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { rows, access, chats } = vi.hoisted(() => ({
	rows: [] as Record<string, unknown>[],
	access: new Map<string, boolean>(),
	chats: [] as string[],
}));

vi.mock('../firebaseAdmin', () => {
	const query = (found: Row[]): Record<string, unknown> => ({
		where: (field: string, op: string, value: never) =>
			query(
				found.filter((row) => {
					const own = row[field] as never;
					if (op === 'in') return (value as unknown[]).includes(own);

					return op === '==' ? own === value : op === '>=' ? own >= value : own < value;
				}),
			),
		orderBy: (field: string) => query([...found].sort((a, b) => Number(b[field]) - Number(a[field]))),
		limit: (n: number) => query(found.slice(0, n)),
		select: () => query(found),
		get: async () => ({ docs: found.map((row) => ({ data: () => row })) }),
	});

	return { adminDb: { collection: () => query(rows) } };
});
vi.mock('../conversation', () => ({
	getStatement: async (id: string) => rows.find((r) => r.statementId === id) ?? null,
	toStatement: (data: unknown) => data,
	withTimeout: (promise: unknown) => promise,
}));
vi.mock('../groups', () => ({
	loadMyChats: async () => chats.map((id) => ({ group: rows.find((r) => r.statementId === id) })),
	readAccessOf: async (group: Row) => ({ readable: access.get(group.statementId as string) ?? false }),
}));
vi.mock('../messageVotes', () => ({ votesOf: async () => ({}) }));

import { messagesFrom, searchMessages } from '../messageSearch';

const group = (id: string, more = {}) => ({ statementId: id, parentId: 'c1', statementType: 'group', statement: id, ...more });
const message = (id: string, parentId: string, statement: string, createdAt: number, more = {}) => ({
	statementId: id,
	parentId,
	statement,
	createdAt,
	statementType: 'statement',
	creator: { displayName: 'Dana' },
	...more,
});
const ids = async (text: string, groupId?: string) => (await searchMessages('me', text, groupId)).map((f) => f.messageId);

describe('searchMessages', () => {
	it('finds words in the later lines of a message', async () => {
		rows.push(message('lines', 'g1', 'Shopping', 7, { description: 'bread\n\nolive oil' }));
		expect(await ids('olive', 'g1')).toEqual(['lines']);
		rows.push({ statementId: 'p', parentId: 'lines', statementType: 'paragraph', statement: 'black pepper', order: 0 });
		expect(await ids('pepper', 'g1')).toEqual(['lines']);
	});

	beforeEach(() => {
		rows.splice(
			0,
			Infinity,
			group('g1'),
			group('g2'),
			group('secret'),
			message('a', 'g1', 'Coffee today?', 1, { descendantMessageCount: 1 }),
			message('b', 'a', 'more COFFEE', 3),
			message('c', 'g2', 'coffee again', 2),
			message('d', 'secret', 'coffee secret', 4),
			message('e', 'g1', 'tea', 5),
			message('h', 'g1', 'coffee hidden', 6, { hide: true }),
		);
		access.clear();
		access.set('g1', true).set('g2', true);
		chats.splice(0, Infinity, 'g1', 'g2');
	});

	it('finds messages and branch replies in all my groups, newest first', async () => {
		expect(await ids('coffee')).toEqual(['b', 'c', 'a']);
		expect((await searchMessages('me', 'coffee'))[0]).toMatchObject({ groupId: 'g1', branchOf: 'a', snippet: { hit: 'COFFEE' } });
	});

	it('stays inside one group when asked to', async () => {
		expect(await ids('coffee', 'g2')).toEqual(['c']);
	});

	it('never shows a group I may not read, also when I am listed in it', async () => {
		chats.push('secret');
		expect(await ids('coffee')).not.toContain('d');
		await expect(searchMessages('me', 'coffee', 'secret')).rejects.toMatchObject({ status: 403 });
		await expect(searchMessages('me', 'coffee', 'a')).rejects.toMatchObject({ status: 404 });
	});

	it('needs two letters', async () => {
		expect(await ids('c')).toEqual([]);
		expect(await ids('  ')).toEqual([]);
	});

	it('brings the messages around an old one, only from a group I may read', async () => {
		const { messages } = await messagesFrom('me', 'g1', 'a');
		expect(messages.map((m) => m.statementId)).toEqual(['a', 'e']);
		await expect(messagesFrom('me', 'secret', 'd')).rejects.toMatchObject({ status: 403 });
		await expect(messagesFrom('me', 'g1', 'd')).rejects.toMatchObject({ status: 404 });
	});
});
