import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { db, DELETE } = vi.hoisted(() => ({ db: new Map<string, Row>(), DELETE: Symbol('delete') }));

/** A small Firestore: rows by path, merged updates, `replyTo.statement` paths. */
vi.mock('../firebaseAdmin', () => {
	const write = (path: string, data: Row) => {
		const row = { ...db.get(path) };
		for (const [key, value] of Object.entries(data)) {
			const [field, inner] = key.split('.');
			if (inner) row[field] = { ...(row[field] as Row), [inner]: value };
			else if (value === DELETE) delete row[field];
			else row[field] = value;
		}
		db.set(path, row);
	};
	const snap = (path: string) => ({ exists: db.has(path), data: () => db.get(path), ref: refOf(path) });
	const refOf = (path: string) => ({
		id: path.split('/')[1],
		path,
		get: async () => snap(path),
		set: async (data: Row) => void db.set(path, data),
		delete: async () => void db.delete(path),
	});
	type Ref = ReturnType<typeof refOf>;
	type Test = [field: string, operator: string, value: unknown];
	let made = 0;
	const inner = (row: Row | undefined, field: string) =>
		field.split('.').reduce<unknown>((value, key) => (value as Row | undefined)?.[key], row);
	const writes = {
		get: async (ref: Ref | { get: () => unknown }) => ('path' in ref ? snap(ref.path) : ref.get()),
		set: (ref: Ref, data: Row) => void db.set(ref.path, data),
		update: (ref: Ref, data: Row) => write(ref.path, data),
		delete: (ref: Ref) => void db.delete(ref.path),
	};

	return {
		adminDb: {
			collection: (name: string) => ({
				doc: (id = `new${++made}`) => refOf(`${name}/${id}`),
				where: (...first: Test) => {
					const query = (tests: Test[]) => {
						const get = async () => {
							const docs = [...db.keys()]
								.filter((path) => path.startsWith(`${name}/`))
								.filter((path) =>
									tests.every(([field, operator, value]) => {
										const own = inner(db.get(path), field);

										if (operator === 'in') return (value as unknown[]).includes(own);

										return operator === '==' ? own === value : Number(own) <= Number(value);
									}),
								)
								.map(snap);

							return { docs, empty: docs.length === 0 };
						};

						return { get, limit: () => ({ get }), where: (...test: Test) => query([...tests, test]) };
					};

					return query([first]);
				},
			}),
			batch: () => ({ ...writes, commit: async () => {} }),
			runTransaction: (run: (tx: typeof writes) => unknown) => run(writes),
		},
	};
});
vi.mock('firebase-admin/firestore', () => ({
	FieldValue: { delete: () => DELETE },
	Timestamp: { fromMillis: (ms: number) => ({ toMillis: () => ms, valueOf: () => ms }) },
}));
vi.mock('../conversation', () => ({ getStatement: async (id: string) => db.get(`statements/${id}`) ?? null }));
vi.mock('../groups', () => ({
	readAccessOf: vi.fn(),
	rolesOf: async (uid: string, ids: string[]) =>
		new Map(ids.flatMap((id) => (db.has(`roles/${uid}--${id}`) ? [[id, db.get(`roles/${uid}--${id}`)?.role]] : []))),
}));
vi.mock('../groupPush', () => ({ settingsOf: async () => new Map() }));
vi.mock('../groupWrites', () => ({
	MAX_MESSAGE_LENGTH: 4000,
	belongsTo: async (groupId: string, message: Row) =>
		message.parentId === groupId || db.get(`statements/${message.parentId}`)?.parentId === groupId,
}));

import { hideMessage, restoreMessage, viewHidden } from '../messageHide';

const ADMIN = { uid: 'boss', displayName: 'Boss' } as never;
const DAY = 24 * 60 * 60 * 1000;
const TITLE = 'nasty words';
const TEXT = `${TITLE}\nsecond line`;
const message = () => db.get('statements/m1') as Row;
const everything = () => JSON.stringify([...db].filter(([path]) => !path.startsWith('chatHidden/')));
const hide = () => hideMessage(ADMIN, 'g1', 'm1', 'offensive');

describe('hiding a message', () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] });
		db.clear();
		const mentions = [{ uid: 'dana', name: 'Dana' }];
		db.set('statements/g1', {
			statementId: 'g1',
			parentId: 'c1',
			statementType: 'group',
			statement: 'Coffee',
			lastSubStatements: [{ statementId: 'm1', statement: TITLE, description: 'second line' }],
		});
		db.set('statements/m1', {
			statementId: 'm1',
			parentId: 'g1',
			creatorId: 'writer',
			statementType: 'statement',
			statement: TITLE,
			description: 'second line',
			mentions,
			reactions: { dana: '👍' },
			evaluation: { numberOfProEvaluators: 2 },
		});
		db.set('statements/p1', { statementId: 'p1', parentId: 'm1', statementType: 'paragraph', statement: 'second line', hide: false });
		db.set('inAppNotifications/dana_p1', { statementId: 'p1', text: 'second line' });
		db.set('statements/q1', { statementId: 'q1', parentId: 'g1', replyTo: { statementId: 'm1', statement: TITLE } });
		db.set('inAppNotifications/dana_m1', { statementId: 'm1', text: TEXT });
		db.set('roles/boss--g1', { role: 'admin' });
		db.set('roles/writer--g1', { role: 'member' });
	});

	it('leaves the text in no document that a browser may read', async () => {
		await hide();
		expect(everything()).not.toContain('nasty');
		expect(everything()).not.toContain('second line');
		expect(message()).toMatchObject({ statement: '', hiddenAt: 1_000_000, reactions: { dana: '👍' } });
	});

	it('tells the writer the reason, and not who did it', async () => {
		await hide();
		const notice = db.get('inAppNotifications/writer_m1_hidden');
		expect(notice).toMatchObject({ userId: 'writer', text: 'Offensive or threatening', targetPath: '/g/g1', read: false });
		expect(JSON.stringify(notice)).not.toMatch(/boss/i);
	});

	it('brings everything back as it was, also in quotes, and takes the notice away', async () => {
		const before = { ...message() };
		await hide();
		await restoreMessage(ADMIN, 'g1', 'm1');
		expect(message()).toEqual({ ...before, lastUpdate: 1_000_000 });
		expect(db.get('statements/q1')).toMatchObject({ replyTo: { statement: TITLE } });
		expect(db.get('statements/p1')).toMatchObject({ statement: 'second line', hide: false });
		expect(db.has('chatHidden/m1')).toBe(false);
		expect(db.has('inAppNotifications/writer_m1_hidden')).toBe(false);
	});

	it('does not bring back the words of another hidden message in a quote', async () => {
		db.set('statements/q1', {
			statementId: 'q1',
			parentId: 'g1',
			creatorId: 'dana',
			statementType: 'statement',
			statement: 'why?',
			replyTo: { statementId: 'm1', statement: TEXT, creatorDisplayName: 'Writer' },
		});
		await hideMessage(ADMIN, 'g1', 'q1', 'other');
		await hide();
		await restoreMessage(ADMIN, 'g1', 'q1');
		expect(db.get('statements/q1')).toMatchObject({ statement: 'why?', replyTo: { statement: '' } });
		expect(everything()).not.toContain('nasty');
	});

	it('keeps all the lines when the description was cut short', async () => {
		db.set('statements/m1', { ...message(), description: 'sec...' });
		await hide();
		expect(await viewHidden(ADMIN, 'g1', 'm1')).toMatchObject({ text: TEXT });
	});

	it('shows an admin what it said', async () => {
		await hide();
		expect(await viewHidden(ADMIN, 'g1', 'm1')).toEqual({ text: TEXT, reason: 'offensive', byName: 'Boss', hiddenAt: 1_000_000 });
	});

	it('restores the text the server kept, whatever the writer did to the document', async () => {
		await hide();
		db.set('statements/m1', { ...message(), statement: 'worse', hiddenAt: undefined });
		await restoreMessage(ADMIN, 'g1', 'm1');
		expect(message().statement).toBe(TITLE);
	});

	it('hides it again when its writer took the mark off, and keeps the first text', async () => {
		await hide();
		db.set('statements/m1', { ...message(), statement: 'worse', hiddenAt: undefined });
		await hide();
		expect(message()).toMatchObject({ statement: '', hiddenAt: 1_000_000 });
		expect(JSON.stringify([...db])).not.toContain('worse');
		expect(await viewHidden(ADMIN, 'g1', 'm1')).toMatchObject({ text: TEXT });
	});

	it('tells the other admins of the group and the community, until it is back', async () => {
		const admin = (uid: string, id: string) =>
			db.set(`statementsSubscribe/${uid}--${id}`, { userId: uid, statementId: id, role: 'admin' });
		for (const [uid, id] of [['boss', 'g1'], ['deputy', 'g1'], ['chief', 'c1']]) admin(uid, id);
		await hide();
		const told = () => [...db.keys()].filter((path) => path.endsWith('_hidByAdmin'));
		expect(told()).toEqual(['inAppNotifications/deputy_m1_hidByAdmin', 'inAppNotifications/chief_m1_hidByAdmin']);
		expect(db.get(told()[0])).toMatchObject({ userId: 'deputy', text: 'Offensive or threatening', targetPath: '/g/g1/info' });
		await restoreMessage(ADMIN, 'g1', 'm1');
		expect(told()).toEqual([]);
	});

	it('closes the reports about it, for every admin', async () => {
		db.set('chatReports/m_m1', { id: 'm_m1', kind: 'message', messageId: 'm1', groupId: 'g1', aboutId: 'writer', reports: {}, told: ['chief'] });
		db.set('inAppNotifications/chief_m_m1_reported', { userId: 'chief' });
		await hide();
		expect(db.has('chatReports/m_m1')).toBe(false);
		expect(db.has('inAppNotifications/chief_m_m1_reported')).toBe(false);
	});

	it('refuses a member, the writer, and an admin for another admin’s message', async () => {
		const as = (uid: string) => ({ uid }) as never;
		await expect(hideMessage(as('writer'), 'g1', 'm1', 'spam')).rejects.toMatchObject({ status: 400 });
		await expect(hideMessage(as('dana'), 'g1', 'm1', 'spam')).rejects.toMatchObject({ status: 403 });
		db.set('roles/writer--c1', { role: 'admin' });
		await expect(hide()).rejects.toMatchObject({ status: 403 });
		expect(message().statement).toBe(TITLE);
	});

	it('lets nobody else read or restore it', async () => {
		await hide();
		for (const uid of ['writer', 'dana']) {
			await expect(viewHidden({ uid } as never, 'g1', 'm1')).rejects.toBeTruthy();
			await expect(restoreMessage({ uid } as never, 'g1', 'm1')).rejects.toBeTruthy();
		}
		expect(message().statement).toBe('');
	});

	it('refuses a message of another group, and one that is hidden already', async () => {
		db.set('statements/g2', { statementId: 'g2', parentId: 'c1', statementType: 'group' });
		db.set('roles/boss--g2', { role: 'admin' });
		await expect(hideMessage(ADMIN, 'g2', 'm1', 'spam')).rejects.toMatchObject({ status: 404 });
		await hide();
		await expect(hide()).rejects.toMatchObject({ status: 409 });
		expect(await viewHidden(ADMIN, 'g1', 'm1')).toMatchObject({ text: TEXT });
	});

	it('forgets the text after 30 days', async () => {
		await hide();
		vi.setSystemTime(1_000_000 + 30 * DAY);
		await expect(restoreMessage(ADMIN, 'g1', 'm1')).rejects.toMatchObject({ status: 404 });
		db.set('statements/m2', { ...message(), statementId: 'm2', statement: 'other', hiddenAt: undefined });
		await hideMessage(ADMIN, 'g1', 'm2', 'spam');
		expect(db.has('chatHidden/m1')).toBe(false);
		expect(db.has('chatHidden/m2')).toBe(true);
	});

	it('writes down who did what, without the text', async () => {
		await hide();
		await restoreMessage(ADMIN, 'g1', 'm1');
		const log = [...db].filter(([path]) => path.startsWith('chatModerationLog/')).map(([, row]) => row);
		expect(log).toMatchObject([
			{ action: 'hide', byUid: 'boss', writerId: 'writer', reason: 'offensive' },
			{ action: 'restore', byUid: 'boss' },
		]);
		expect(JSON.stringify(log)).not.toContain('nasty');
	});
});
