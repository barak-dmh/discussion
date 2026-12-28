import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { db } = vi.hoisted(() => ({ db: new Map<string, Row>() }));

vi.mock('../firebaseAdmin', () => {
	const snap = (path: string) => ({ exists: db.has(path), data: () => db.get(path) });
	const refOf = (path: string) => ({ path, get: async () => snap(path) });
	type Ref = ReturnType<typeof refOf>;
	const writes = {
		get: async (ref: Ref) => snap(ref.path),
		set: (ref: Ref, data: Row) => void db.set(ref.path, data),
		delete: (ref: Ref) => void db.delete(ref.path),
	};
	let made = 0;

	return {
		adminDb: {
			collection: (name: string) => ({
				doc: (id = `new${++made}`) => refOf(`${name}/${id}`),
				where: (field: string, _: string, values: unknown[]) => ({
					get: async () => ({
						docs: [...db.keys()].filter((p) => p.startsWith(`${name}/`) && values.includes(db.get(p)?.[field])).map(snap),
					}),
				}),
			}),
			getAll: async (...refs: Ref[]) => refs.map((ref) => snap(ref.path)),
			batch: () => ({ ...writes, commit: async () => {} }),
			runTransaction: (run: (tx: typeof writes) => unknown) => run(writes),
		},
	};
});
const roleOf = (uid: string, id: string) => db.get(`statementsSubscribe/${uid}--${id}`)?.role;
vi.mock('../groups', () => ({
	rolesOf: async (uid: string, ids: string[]) => new Map(ids.flatMap((id) => (roleOf(uid, id) ? [[id, roleOf(uid, id)]] : []))),
}));
const { closeMemberReports, tellAdminsSuspended, forgetSuspended } = vi.hoisted(() => ({
	closeMemberReports: vi.fn(async () => {}),
	tellAdminsSuspended: vi.fn(async () => {}),
	forgetSuspended: vi.fn(async () => {}),
}));
vi.mock('../reports', () => ({
	LOG: 'chatModerationLog',
	closeMemberReports,
	tellAdminsSuspended,
	forgetSuspended,
	groupIManage: async (user: { uid: string }) => {
		if (roleOf(user.uid, 'g1') !== 'admin' && roleOf(user.uid, 'c1') !== 'admin') throw Object.assign(new Error(), { status: 403 });

		return { statementId: 'g1', parentId: 'c1', statement: 'Coffee' };
	},
}));

import { endSuspension, suspendMember } from '../suspendMember';
import { refuseSuspended, suspendedIn, suspensionOf } from '../suspensions';

const HOUR = 60 * 60 * 1000;
const as = (uid: string) => ({ uid, displayName: uid }) as never;
const member = (uid: string, id: string, role: string) =>
	db.set(`statementsSubscribe/${uid}--${id}`, { userId: uid, statementId: id, role, user: { displayName: uid } });
const HERE = ['g1', 'c1'];
const suspend = (by: string, uid = 'dana', more = {}) =>
	suspendMember(as(by), 'g1', uid, { length: 'hour', reason: 'spam', wide: false, ...more });

describe('suspending a member', () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] });
		db.clear();
		closeMemberReports.mockClear();
		member('boss', 'g1', 'admin');
		member('chief', 'c1', 'admin');
		for (const uid of ['dana', 'noa']) member(uid, 'g1', 'member');
	});

	it('stops only them, and only until the time is over', async () => {
		await suspend('boss');
		await expect(refuseSuspended('dana', HERE)).rejects.toMatchObject({ status: 403 });
		await expect(refuseSuspended('noa', HERE)).resolves.toBeUndefined();
		vi.setSystemTime(1_000_000 + HOUR - 1);
		expect(await suspensionOf('dana', HERE)).toEqual({ until: 1_000_000 + HOUR, reason: 'spam' });
		vi.setSystemTime(1_000_000 + HOUR);
		expect(await suspensionOf('dana', HERE)).toBeNull();
		expect(await suspendedIn(HERE)).toEqual([]);
	});

	it('stands when they leave and join again, or change their own membership', async () => {
		await suspend('boss');
		db.delete('statementsSubscribe/dana--g1');
		member('dana', 'g1', 'member');
		expect(await suspensionOf('dana', HERE)).not.toBeNull();
		expect(db.get('statementsSubscribe/dana--g1')).not.toHaveProperty('until');
	});

	it('tells them why, and not who did it', async () => {
		await suspend('boss');
		const notice = db.get('inAppNotifications/dana_g1_suspended');
		expect(notice).toMatchObject({ userId: 'dana', text: 'Spam', targetPath: '/g/g1', read: false });
		expect(JSON.stringify(notice)).not.toContain('boss');
	});

	it('in one group leaves the others open; in the community it counts in all', async () => {
		await suspend('chief');
		expect(await suspensionOf('dana', ['g2', 'c1'])).toBeNull();
		await suspend('chief', 'dana', { wide: true, length: 'week' });
		expect(await suspensionOf('dana', ['g2', 'c1'])).toMatchObject({ until: 1_000_000 + 7 * 24 * HOUR });
	});

	it('is for admins, by their rank', async () => {
		member('deputy', 'g1', 'admin');
		await expect(suspend('noa')).rejects.toMatchObject({ status: 403 });
		await expect(suspend('boss', 'boss')).rejects.toMatchObject({ status: 400 });
		await expect(suspend('boss', 'deputy')).rejects.toMatchObject({ status: 403 });
		await expect(suspend('boss', 'chief')).rejects.toMatchObject({ status: 403 });
		await expect(suspend('boss', 'dana', { wide: true })).rejects.toMatchObject({ status: 403 });
		await expect(suspend('boss', 'stranger')).rejects.toMatchObject({ status: 404 });
		await suspend('chief', 'deputy');
		member('second', 'c1', 'admin');
		await expect(suspend('chief', 'second')).rejects.toMatchObject({ status: 403 });
	});

	it('can be ended early, but one of the whole community only by its admins', async () => {
		await suspend('boss');
		await endSuspension(as('boss'), 'g1', 'dana');
		expect(await suspensionOf('dana', HERE)).toBeNull();
		expect(db.has('inAppNotifications/dana_g1_suspended')).toBe(false);
		await suspend('chief', 'dana', { wide: true });
		await expect(endSuspension(as('boss'), 'g1', 'dana')).rejects.toMatchObject({ status: 403 });
		await endSuspension(as('chief'), 'g1', 'dana');
		expect(await suspensionOf('dana', HERE)).toBeNull();
	});

	it('cannot be ended by the suspended person, also when they are an admin', async () => {
		member('deputy', 'g1', 'admin');
		await suspend('chief', 'deputy');
		await expect(endSuspension(as('deputy'), 'g1', 'deputy')).rejects.toMatchObject({ status: 400 });
		await expect(endSuspension(as('boss'), 'g1', 'deputy')).rejects.toMatchObject({ status: 403 });
	});

	it('is written down, and closes the reports about them', async () => {
		await suspend('boss');
		await endSuspension(as('boss'), 'g1', 'dana');
		await endSuspension(as('boss'), 'g1', 'dana');
		const log = [...db].filter(([path]) => path.startsWith('chatModerationLog/')).map(([, row]) => row);
		expect(log).toMatchObject([
			{ action: 'suspend', byUid: 'boss', writerId: 'dana', reason: 'spam', length: 'hour' },
			{ action: 'unsuspend', byUid: 'boss' },
		]);
		expect(closeMemberReports).toHaveBeenCalledWith('g1', 'dana');
	});
});
