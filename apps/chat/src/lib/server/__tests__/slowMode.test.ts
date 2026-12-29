import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { db } = vi.hoisted(() => ({ db: new Map<string, Row>() }));

/**
 * A small database with real transactions: they run side by side, and one whose
 * reads were changed by another before it was done runs again, as in Firestore.
 */
vi.mock('../firebaseAdmin', () => {
	const DELETE = 'DeleteTransform';
	const versions = new Map<string, number>();
	const snap = (path: string) => ({ exists: db.has(path), id: path.split('/')[1], ref: refOf(path), data: () => db.get(path) });
	const refOf = (path: string) => ({ path, id: path.split('/')[1], get: async () => snap(path), update: async (row: Row) => write(path, { ...db.get(path), ...row }) });
	type Ref = { path: string };
	function write(path: string, row: Row | null) {
		versions.set(path, (versions.get(path) ?? 0) + 1);
		if (!row) return void db.delete(path);
		db.set(path, Object.fromEntries(Object.entries(row).filter(([, v]) => (v as object | undefined)?.constructor?.name !== DELETE)));
	}
	type Filter = [string, string, unknown];
	const query = (name: string, filters: Filter[]) => {
		const get = async () => ({
			docs: [...db.keys()]
				.filter((path) => path.startsWith(`${name}/`))
				.filter((path) =>
					filters.every(([field, op, value]) => {
						const have = field.split('.').reduce<unknown>((at, key) => (at as Row | undefined)?.[key], db.get(path));

						return op === 'in' ? (value as unknown[]).includes(have) : have === value;
					}),
				)
				.map(snap),
		});

		return { get, where: (...filter: Filter) => query(name, [...filters, filter]) };
	};
	let made = 0;
	const writerInto = (writes: (() => void)[]) => ({
		create: ({ path }: Ref, row: Row) => {
			if (db.has(path)) throw new Error('ALREADY_EXISTS');
			writes.push(() => write(path, row));
		},
		set: ({ path }: Ref, row: Row) => writes.push(() => write(path, row)),
		update: ({ path }: Ref, field: Row | { toString(): string }, value?: unknown) =>
			writes.push(() => write(path, { ...db.get(path), ...(value === undefined ? (field as Row) : { [String(field)]: value }) })),
		delete: ({ path }: Ref) => writes.push(() => write(path, null)),
	});

	return {
		adminDb: {
			collection: (name: string) => ({ ...query(name, []), doc: (id = `new${++made}`) => refOf(`${name}/${id}`) }),
			getAll: async (...refs: Ref[]) => refs.map(({ path }) => snap(path)),
			batch: () => {
				const writes: (() => void)[] = [];

				return { ...writerInto(writes), commit: async () => writes.forEach((run) => run()) };
			},
			runTransaction: async (run: (tx: unknown) => Promise<unknown>) => {
				for (;;) {
					const writes: (() => void)[] = [];
					const seen = new Map<string, number | undefined>();
					const get = async (from: Ref | { get: () => Promise<unknown> }) => {
						if ('path' in from) seen.set(from.path, versions.get(from.path));

						return (from as { get: () => Promise<unknown> }).get();
					};
					const result = await run({ ...writerInto(writes), get });
					await new Promise((done) => setTimeout(done));
					if ([...seen].some(([path, version]) => versions.get(path) !== version)) continue;
					writes.forEach((write) => write());

					return result;
				}
			},
		},
	};
});
vi.mock('$env/dynamic/private', () => ({ env: {} }));

import { setSlowMode } from '../groupAdmin';
import { sendGroupMessage, setReaction } from '../groupWrites';
import { deleteMessage, editMessage } from '../messageEdit';
import { setVote } from '../messageVotes';
import { slowModeActions } from '../slowModeActions';
import { actions as branchActions } from '../../../routes/(messenger)/g/[id]/b/[message]/+page.server';
import { actions as groupActions } from '../../../routes/(messenger)/g/[id]/+page.server';

const START = 1_000_000;
const user = (uid: string) => ({ uid, displayName: uid, email: null, photoURL: null });
const setRole = (uid: string, id: string, role: string) => db.set(`statementsSubscribe/${uid}--${id}`, { userId: uid, statementId: id, role });
const messages = () => [...db.values()].filter((row) => row.statementType === 'statement').map((row) => row.statement);
const group = () => db.get('statements/g') as Row & { chatEvents?: Row[] };
const send = (uid: string, text: string, options = {}) => sendGroupMessage(user(uid), 'g', text, options);
const after = (seconds: number) => vi.setSystemTime(START + seconds * 1000);
const post = (uid: string, params: Row, fields: Record<string, string>) => {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);

	return { locals: { user: user(uid) }, params, url: new URL('http://chat/'), request: new Request('http://chat/', { method: 'POST', body }) } as never;
};
const REFUSED = { status: 429 };

beforeEach(async () => {
	vi.useFakeTimers({ now: START, toFake: ['Date'] });
	db.clear();
	const container = (statementId: string, parentId: string) =>
		db.set(`statements/${statementId}`, { statementId, parentId, topParentId: 'c', statement: statementId, creatorId: 'chief', statementType: 'group', accessScope: 'c' });
	container('c', 'top');
	container('c--announcements', 'c');
	container('g', 'c');
	setRole('chief', 'c', 'admin');
	setRole('boss', 'g', 'admin');
	for (const uid of ['dana', 'noa', 'boss']) setRole(uid, 'c', 'member');
	for (const uid of ['dana', 'noa']) setRole(uid, 'g', 'member');
	await setSlowMode(user('boss'), 'g', 30);
});
afterEach(() => vi.useRealTimers());

describe('sending in slow mode', () => {
	it('refuses a second message until the time is over', async () => {
		expect(await send('dana', 'one')).toEqual({ at: START, now: START });
		after(29.999);
		await expect(send('dana', 'two')).rejects.toMatchObject({ ...REFUSED, body: { lastMessage: { at: START, now: START + 29_999 } } });
		expect(messages()).toEqual(['one']);
		after(30);
		await send('dana', 'three');
		expect(messages()).toEqual(['one', 'three']);
	});

	it('counts each person alone', async () => {
		await send('dana', 'one');
		await send('noa', 'two');
		expect(messages()).toEqual(['one', 'two']);
	});

	it('counts the group and its branches together, both ways', async () => {
		await send('noa', 'root', { id: 'r' });
		await send('dana', 'in the group');
		await expect(send('dana', 'in the branch', { branchOf: 'r' })).rejects.toMatchObject(REFUSED);
		after(30);
		await send('dana', 'in the branch', { branchOf: 'r' });
		await expect(send('dana', 'in the group again')).rejects.toMatchObject(REFUSED);
	});

	it('takes only one of two that arrive together, also when one is in a branch', async () => {
		await send('noa', 'root', { id: 'r' });
		const results = await Promise.allSettled([send('dana', 'a'), send('dana', 'b', { branchOf: 'r' }), send('dana', 'c')]);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject(REFUSED);
		expect(messages()).toHaveLength(2);
	});

	it('does not make admins of the group or the community wait', async () => {
		for (const uid of ['boss', 'chief']) {
			await send(uid, `${uid} 1`);
			await send(uid, `${uid} 2`);
		}
		expect(messages()).toHaveLength(4);
	});

	it('does not count a message that was not stored', async () => {
		await expect(send('dana', ' ')).rejects.toMatchObject({ status: 400 });
		await expect(send('dana', 'x', { branchOf: 'nothing' })).rejects.toMatchObject({ status: 404 });
		await send('dana', 'one');
		expect(messages()).toEqual(['one']);
	});

	it('leaves editing, reacting, voting and deleting free, and none of them shortens the wait', async () => {
		await send('noa', 'hers', { id: 'n' });
		await send('dana', 'mine', { id: 'd' });
		await editMessage(user('dana'), 'g', 'd', 'mine, better');
		expect(db.get('statements/d')?.statement).toBe('mine, better');
		await setReaction(user('dana'), 'g', 'n', '👍');
		expect(JSON.stringify(db.get('statements/n'))).toContain('👍');
		await setVote(user('dana'), 'g', 'n', 1);
		expect([...db.keys()].filter((path) => path.startsWith('evaluations/'))).toHaveLength(1);
		await deleteMessage(user('dana'), 'g', 'd');
		expect(db.get('statements/d')?.statement).toBe('');
		await expect(send('dana', 'again')).rejects.toMatchObject(REFUSED);
	});

	it('stands when they leave the group and join again', async () => {
		await send('dana', 'one');
		db.delete('statementsSubscribe/dana--g');
		setRole('dana', 'g', 'member');
		await expect(send('dana', 'two')).rejects.toMatchObject(REFUSED);
	});

	it('follows a change at once, also for who is waiting', async () => {
		await send('dana', 'one');
		await setSlowMode(user('boss'), 'g', 60);
		after(45);
		await expect(send('dana', 'two')).rejects.toMatchObject(REFUSED);
		await setSlowMode(user('boss'), 'g', 10);
		await send('dana', 'two');
		await setSlowMode(user('boss'), 'g', 0);
		await send('dana', 'three');
		// Turned on: what they wrote a moment ago counts.
		await setSlowMode(user('boss'), 'g', 30);
		await expect(send('dana', 'four')).rejects.toMatchObject(REFUSED);
		expect(messages()).toEqual(['one', 'two', 'three']);
	});

	it('answers a request sent straight to the group or the branch with a refusal and the text', async () => {
		await send('noa', 'root', { id: 'r' });
		const sent = await groupActions.send(post('dana', { id: 'g' }, { text: 'one' }));
		expect(sent).toEqual({ sent: true, lastMessage: { at: START, now: START } });
		const refusal = { status: 429, data: { text: 'two', lastMessage: { at: START, now: START } } };
		expect(await groupActions.send(post('dana', { id: 'g' }, { text: 'two' }))).toMatchObject(refusal);
		expect(await branchActions.send(post('dana', { id: 'g', message: 'r' }, { text: 'two' }))).toMatchObject(refusal);
	});
});

describe('setting slow mode', () => {
	it('is for the admins of the group and of the community', async () => {
		await setSlowMode(user('chief'), 'g', 60);
		expect(group().chatSlowMode).toBe(60);
		expect(await slowModeActions.slowMode(post('dana', { id: 'g' }, { seconds: '0' }))).toMatchObject({ status: 403 });
		expect(group().chatSlowMode).toBe(60);
	});

	it('takes only the times it offers', async () => {
		for (const seconds of ['', '5', 'soon', '-10']) {
			expect(await slowModeActions.slowMode(post('boss', { id: 'g' }, { seconds }))).toMatchObject({ status: 400 });
		}
		expect(await slowModeActions.slowMode(post('boss', { id: 'g' }, { seconds: '900' }))).toEqual({ slowMode: 900 });
	});

	it('is not for Announcements or a whole community', async () => {
		for (const id of ['c', 'c--announcements']) {
			await expect(setSlowMode(user('chief'), id, 30)).rejects.toMatchObject({ status: 400 });
		}
	});

	it('leaves a grey line for turning on, changing and turning off, and none when nothing changed', async () => {
		await setSlowMode(user('boss'), 'g', 30);
		await setSlowMode(user('chief'), 'g', 60);
		await setSlowMode(user('boss'), 'g', 0);
		expect(group().chatEvents).toMatchObject([
			{ kind: 'slowMode', from: 0, to: 30, byUid: 'boss' },
			{ kind: 'slowMode', from: 30, to: 60, byUid: 'chief' },
			{ kind: 'slowMode', from: 60, to: 0, byUid: 'boss' },
		]);
	});
});
