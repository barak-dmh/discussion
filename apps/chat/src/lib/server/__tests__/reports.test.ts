import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { db } = vi.hoisted(() => ({ db: new Map<string, Row>() }));

/** A small Firestore: rows by path, `==` and `in`. */
vi.mock('../firebaseAdmin', () => {
	const snap = (path: string) => ({ exists: db.has(path), data: () => db.get(path) });
	const refOf = (path: string) => ({ path, get: async () => snap(path) });
	type Ref = ReturnType<typeof refOf>;
	type Test = [field: string, operator: string, value: unknown];
	const writes = {
		get: async (ref: Ref) => snap(ref.path),
		set: (ref: Ref, data: Row) => void db.set(ref.path, data),
		delete: (ref: Ref) => void db.delete(ref.path),
	};
	let made = 0;
	const query = (name: string, tests: Test[]) => ({
		where: (...test: Test) => query(name, [...tests, test]),
		get: async () => ({
			docs: [...db.keys()]
				.filter((path) => path.startsWith(`${name}/`))
				.filter((path) =>
					tests.every(([field, operator, value]) => {
						const own = db.get(path)?.[field];

						return operator === 'in' ? (value as unknown[]).includes(own) : own === value;
					}),
				)
				.map(snap),
		}),
	});

	return {
		adminDb: {
			collection: (name: string) => ({
				doc: (id = `new${++made}`) => refOf(`${name}/${id}`),
				where: (...test: Test) => query(name, [test]),
			}),
			batch: () => ({ ...writes, commit: async () => {} }),
			runTransaction: (run: (tx: typeof writes) => unknown) => run(writes),
		},
	};
});
const roleOf = (uid: string, id: string) => db.get(`statementsSubscribe/${uid}--${id}`)?.role;
vi.mock('../conversation', () => ({ getStatement: async (id: string) => db.get(`statements/${id}`) ?? null }));
vi.mock('../suspensions', () => ({ suspendedIn: async () => [] }));
vi.mock('../groupPush', () => ({ settingsOf: async () => new Map() }));
vi.mock('../messageBody', () => ({ withLines: async (messages: Row[]) => messages }));
vi.mock('../groups', () => ({
	rolesOf: async (uid: string, ids: string[]) => new Map(ids.flatMap((id) => (roleOf(uid, id) ? [[id, roleOf(uid, id)]] : []))),
}));
vi.mock('../groupWrites', () => {
	const groupOfMine = async (user: { uid: string }, groupId: string) => {
		if (!roleOf(user.uid, groupId) && !roleOf(user.uid, 'c1')) throw Object.assign(new Error(), { status: 403 });

		return db.get(`statements/${groupId}`);
	};

	return {
		groupOfMine,
		messageOfMyGroup: async (user: { uid: string }, groupId: string, id: string) => {
			await groupOfMine(user, groupId);

			return db.get(`statements/${id}`);
		},
	};
});

import { closeMessageReports, dismissReports, forgetSuspended, report, tellAdminsSuspended, viewModeration } from '../reports';

const as = (uid: string) => ({ uid, displayName: uid.toUpperCase() }) as never;
const listReports = async (user: never, groupId: string) => (await viewModeration(user, groupId)).reports;
const M1 = { kind: 'message', id: 'm1' } as const;
const noticesTo = () =>
	[...db].filter(([path]) => path.startsWith('inAppNotifications/')).map(([, row]) => row.userId).sort();
const member = (uid: string, id: string, role: string) =>
	db.set(`statementsSubscribe/${uid}--${id}`, { userId: uid, statementId: id, role, user: { displayName: uid } });
const only = async (uid = 'boss') => {
	const found = await listReports(as(uid), 'g1');
	expect(found).toHaveLength(1);

	return found[0];
};

describe('reports', () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] });
		db.clear();
		db.set('statements/g1', { statementId: 'g1', parentId: 'c1', statementType: 'group', statement: 'Coffee' });
		db.set('statements/m1', {
			statementId: 'm1',
			parentId: 'g1',
			creatorId: 'writer',
			creator: { displayName: 'Writer' },
			statementType: 'statement',
			statement: 'nasty words',
		});
		member('boss', 'g1', 'admin');
		member('chief', 'c1', 'admin');
		for (const uid of ['writer', 'dana', 'noa', 'eli']) member(uid, 'g1', 'member');
	});

	it('reach the admins of the group and of the community, and nobody else', async () => {
		expect(await report(as('dana'), 'g1', M1, 'spam', '')).toEqual({ heard: true });
		expect(noticesTo()).toEqual(['boss', 'chief']);
	});

	it('say in the bell neither who reported nor what the message says', async () => {
		await report(as('dana'), 'g1', M1, 'spam', 'he keeps doing it');
		const notices = JSON.stringify([...db].filter(([path]) => path.startsWith('inAppNotifications/')));
		expect(notices).not.toMatch(/dana|nasty|keeps/i);
	});

	it('of three people about one message are one row with three reports', async () => {
		for (const uid of ['dana', 'noa', 'eli']) await report(as(uid), 'g1', M1, 'spam', uid);
		const row = await only();
		expect(row).toMatchObject({ aboutName: 'Writer', text: 'nasty words', mayHide: true, href: '/g/g1?m=m1' });
		expect(row.reports.map((r) => r.note)).toEqual(['dana', 'noa', 'eli']);
		expect(noticesTo()).toEqual(['boss', 'chief']);
	});

	it('of one person count once while open', async () => {
		await report(as('dana'), 'g1', M1, 'spam', '');
		await report(as('dana'), 'g1', M1, 'other', '');
		expect((await only()).reports).toMatchObject([{ reason: 'spam' }]);
	});

	it('are gone for every admin once one of them closes it, and that is written down', async () => {
		await report(as('dana'), 'g1', M1, 'spam', 'a note');
		const { id, lastAt } = await only('chief');
		await dismissReports(as('chief'), 'g1', id, lastAt);
		expect(await listReports(as('boss'), 'g1')).toEqual([]);
		expect(noticesTo()).toEqual([]);
		const log = [...db].filter(([path]) => path.startsWith('chatModerationLog/')).map(([, row]) => row);
		expect(log).toMatchObject([{ action: 'dismiss', byUid: 'chief', messageId: 'm1', reasons: ['spam'] }]);
		expect(JSON.stringify([...db])).not.toContain('a note');
	});

	it('are closed when the message is hidden', async () => {
		await report(as('dana'), 'g1', M1, 'spam', '');
		await closeMessageReports('m1');
		expect(await listReports(as('boss'), 'g1')).toEqual([]);
		expect(noticesTo()).toEqual([]);
	});

	it('are not closed by an admin who has not seen the newest one', async () => {
		await report(as('dana'), 'g1', M1, 'spam', '');
		const { id, lastAt } = await only();
		await report(as('noa'), 'g1', M1, 'offensive', '');
		await expect(dismissReports(as('boss'), 'g1', id, lastAt)).rejects.toMatchObject({ status: 409 });
		expect((await only()).reports).toHaveLength(2);
	});

	it('about an admin are not shown to that admin, who cannot close them either', async () => {
		await report(as('dana'), 'g1', { kind: 'member', id: 'boss' }, 'offensive', '');
		expect(noticesTo()).toEqual(['chief']);
		expect(await listReports(as('boss'), 'g1')).toEqual([]);
		const { id, lastAt, mayHide } = await only('chief');
		expect(mayHide).toBe(false);
		await expect(dismissReports(as('boss'), 'g1', id, lastAt)).rejects.toMatchObject({ status: 404 });
	});

	it('say so when there is no other admin to handle them', async () => {
		db.delete('statementsSubscribe/chief--c1');
		expect(await report(as('dana'), 'g1', { kind: 'member', id: 'boss' }, 'offensive', '')).toEqual({ heard: false });
	});

	it('say so also when the only admin who could handle it is the one who reports', async () => {
		db.delete('statementsSubscribe/chief--c1');
		expect(await report(as('boss'), 'g1', { kind: 'member', id: 'dana' }, 'offensive', '')).toEqual({ heard: false });
		expect(noticesTo()).toEqual([]);
		expect(await only()).toMatchObject({ aboutName: 'dana' });
	});

	it('leave hiding an admin’s message to the community’s admins', async () => {
		member('writer', 'g1', 'admin');
		await report(as('dana'), 'g1', M1, 'spam', '');
		expect((await only('boss')).mayHide).toBe(false);
		expect((await only('chief')).mayHide).toBe(true);
	});

	it('can be made only by members, about others, and are read only by admins', async () => {
		await expect(report(as('stranger'), 'g1', M1, 'spam', '')).rejects.toMatchObject({ status: 403 });
		await expect(report(as('writer'), 'g1', M1, 'spam', '')).rejects.toMatchObject({ status: 400 });
		await expect(report(as('dana'), 'g1', { kind: 'member', id: 'stranger' }, 'spam', '')).rejects.toMatchObject({ status: 404 });
		await report(as('dana'), 'g1', M1, 'spam', '');
		for (const uid of ['dana', 'writer']) {
			await expect(listReports(as(uid), 'g1')).rejects.toMatchObject({ status: 403 });
			await expect(dismissReports(as(uid), 'g1', 'm_m1', 1_000_000)).rejects.toMatchObject({ status: 403 });
		}
	});

	it('are not closed from another group', async () => {
		db.set('statements/g2', { statementId: 'g2', parentId: 'c2', statementType: 'group' });
		member('other', 'g2', 'admin');
		await report(as('dana'), 'g1', M1, 'spam', '');
		await expect(dismissReports(as('other'), 'g2', 'm_m1', 1_000_000)).rejects.toMatchObject({ status: 404 });
	});

	it('show no text of a message that is gone, and tell when it was edited since', async () => {
		await report(as('dana'), 'g1', M1, 'spam', '');
		db.set('statements/m1', { ...db.get('statements/m1'), editedAt: 1_000_001 });
		expect((await only()).editedSince).toBe(true);
		db.set('statements/m1', { ...db.get('statements/m1'), deletedAt: 5 });
		expect(await only()).toMatchObject({ gone: 'This message was deleted', text: '', mayHide: false });
	});

	it('come with what admins did, newest first, but not with what was done about whoever asks', async () => {
		const entry = { groupId: 'g1', messageId: 'm1', writerId: 'writer', byName: 'Chief', reason: 'spam' };
		db.set('chatModerationLog/a', { ...entry, action: 'hide', at: 1 });
		db.set('chatModerationLog/b', { ...entry, action: 'restore', at: 2 });
		db.set('chatModerationLog/c', { ...entry, action: 'hide', at: 3, writerId: 'boss' });
		db.set('chatModerationLog/d', { ...entry, action: 'hide', at: 4, groupId: 'g2' });
		expect((await viewModeration(as('boss'), 'g1')).actions).toMatchObject([
			{ action: 'restore', byName: 'Chief', aboutName: 'Writer', reasons: ['Spam'], href: '/g/g1?m=m1' },
			{ action: 'hide' },
		]);
		expect((await viewModeration(as('chief'), 'g1')).actions).toHaveLength(3);
	});

	it('are not the only news: the other admins hear of a suspension, until it is ended', async () => {
		const group = db.get('statements/g1') as never;
		await tellAdminsSuspended(as('boss'), group, 'dana', 'spam', 1);
		expect(noticesTo()).toEqual(['chief']);
		await forgetSuspended(group, 'dana');
		expect(noticesTo()).toEqual([]);
	});

	it('stop at 20 a day for each person', async () => {
		for (let i = 0; i < 21; i++) member(`m${i}`, 'g1', 'member');
		const send = (i: number) => report(as('dana'), 'g1', { kind: 'member', id: `m${i}` }, 'spam', '');
		for (let i = 0; i < 20; i++) await send(i);
		await expect(send(20)).rejects.toMatchObject({ status: 429 });
		vi.setSystemTime(1_000_000 + 24 * 60 * 60 * 1000);
		await expect(send(20)).resolves.toEqual({ heard: true });
	});
});
