import { beforeEach, describe, expect, it, vi } from 'vitest';

const { store } = vi.hoisted(() => ({ store: new Map<string, Record<string, unknown>>() }));

vi.mock('../firebaseAdmin', () => {
	const snap = (path: string) => ({ exists: store.has(path), data: () => store.get(path) });

	return {
		adminDb: {
			collection: (name: string) => ({
				doc: (id: string) => `${name}/${id}`,
				where: (field: string, _op: string, value: unknown) => ({
					limit: () => ({
						get: async () => ({
							docs: [...store.keys()]
								.filter((path) => path.startsWith(`${name}/`) && store.get(path)?.[field] === value)
								.map(snap),
						}),
					}),
				}),
			}),
			runTransaction: async (run: (tx: unknown) => Promise<unknown>) =>
				run({
					get: async (path: string) => snap(path),
					getAll: async (...paths: string[]) => paths.map(snap),
					set: (path: string, data: Record<string, unknown>) => store.set(path, data),
				}),
		},
	};
});
vi.mock('../conversation', () => ({ getStatement: async (id: string) => store.get(`statements/${id}`) ?? null }));
vi.mock('../groups', () => ({
	countMembers: async () => 1,
	rolesOf: async (uid: string, ids: string[]) =>
		new Map(ids.flatMap((id) => (roleOf(uid, id) ? [[id, roleOf(uid, id)]] : []))),
}));
vi.mock('../withoutFunctions', () => ({}));
const { refuseSuspended } = vi.hoisted(() => ({ refuseSuspended: vi.fn() }));
vi.mock('../suspensions', () => ({ refuseSuspended }));

import { acceptInvite, getInviteLink, viewInvite } from '../invites';

const user = (uid: string) => ({ uid, displayName: uid, email: null, photoURL: null }) as never;
const roleOf = (uid: string, id: string) => store.get(`statementsSubscribe/${uid}--${id}`)?.role;
const setRole = (uid: string, id: string, role: string) => store.set(`statementsSubscribe/${uid}--${id}`, { role });
const place = (statementId: string, parentId: string, approval = false, extra = {}) =>
	store.set(`statements/${statementId}`, {
		statementId,
		parentId,
		topParentId: 'c1',
		statementType: 'group',
		statement: statementId,
		...(approval ? { membership: { access: 'moderated' } } : {}),
		...extra,
	});
const tokenFor = async (uid: string, id: string) => (await getInviteLink(user(uid), id)).path.replace('/join/', '');

beforeEach(() => {
	store.clear();
	// The strictest case: both the community and the group need approval.
	place('c1', 'top', true);
	place('c1--announcements', 'c1');
	place('g1', 'c1', true);
	setRole('admin', 'c1', 'admin');
	setRole('admin', 'g1', 'admin');
});

describe('accepting an invite', () => {
	it('to a group also approves the community and its announcements', async () => {
		expect(await acceptInvite(user('new'), await tokenFor('admin', 'g1'))).toBe('/g/g1');
		expect(['c1', 'c1--announcements', 'g1'].map((id) => roleOf('new', id))).toEqual(['member', 'member', 'member']);
	});

	it('to a community does not join its groups', async () => {
		expect(await acceptInvite(user('new'), await tokenFor('admin', 'c1'))).toBe('/c/c1');
		expect(roleOf('new', 'c1')).toBe('member');
		expect(roleOf('new', 'g1')).toBeUndefined();
	});

	it('approves requests that were waiting', async () => {
		setRole('new', 'c1', 'waiting');
		setRole('new', 'g1', 'waiting');
		await acceptInvite(user('new'), await tokenFor('admin', 'g1'));
		expect([roleOf('new', 'c1'), roleOf('new', 'g1')]).toEqual(['member', 'member']);
	});

	it('keeps the roles people already have', async () => {
		await acceptInvite(user('admin'), await tokenFor('admin', 'g1'));
		expect([roleOf('admin', 'c1'), roleOf('admin', 'g1')]).toEqual(['admin', 'admin']);
	});

	it.each(['c1', 'g1'])('never undoes a ban at %s, and joins nothing', async (id) => {
		setRole('bad', id, 'banned');
		await expect(acceptInvite(user('bad'), await tokenFor('admin', 'g1'))).rejects.toMatchObject({ status: 403 });
		expect(roleOf('bad', id)).toBe('banned');
		expect(roleOf('bad', 'c1--announcements')).toBeUndefined();
	});

	it('refuses unknown links and hidden places', async () => {
		await expect(acceptInvite(user('new'), 'x'.repeat(22))).rejects.toMatchObject({ status: 404 });
		const token = await tokenFor('admin', 'g1');
		place('c1', 'top', true, { hide: true });
		await expect(acceptInvite(user('new'), token)).rejects.toMatchObject({ status: 404 });
	});
});

describe('the invite link', () => {
	it('is not for someone who is suspended', async () => {
		refuseSuspended.mockRejectedValueOnce({ status: 403 });
		await expect(getInviteLink(user('admin'), 'g1')).rejects.toMatchObject({ status: 403 });
		expect(refuseSuspended).toHaveBeenLastCalledWith('admin', ['g1', 'c1']);
	});

	it('stays the same until an admin resets it, and then the old one is dead', async () => {
		const old = await tokenFor('admin', 'g1');
		expect(await tokenFor('admin', 'g1')).toBe(old);
		const fresh = (await getInviteLink(user('admin'), 'g1', { reset: true })).path;
		expect(fresh).not.toBe(`/join/${old}`);
		await expect(acceptInvite(user('new'), old)).rejects.toMatchObject({ status: 404 });
	});

	it('of a plain member never skips approval', async () => {
		setRole('m', 'c1', 'member');
		setRole('m', 'g1', 'member');
		expect(await getInviteLink(user('m'), 'g1')).toEqual({ path: '/g/g1', direct: false, canReset: false });
		await expect(getInviteLink(user('m'), 'g1', { reset: true })).rejects.toMatchObject({ status: 403 });
	});

	it('of an admin of the group only never approves the community', async () => {
		setRole('ga', 'c1', 'member');
		setRole('ga', 'g1', 'admin');
		expect((await getInviteLink(user('ga'), 'g1')).direct).toBe(false);
	});

	it('of a plain member is direct when nothing needs approval, but they cannot reset it', async () => {
		place('c1', 'top');
		place('g1', 'c1');
		setRole('m', 'c1', 'member');
		setRole('m', 'g1', 'member');
		expect(await getInviteLink(user('m'), 'g1')).toMatchObject({ direct: true, canReset: false });
		await expect(getInviteLink(user('m'), 'g1', { reset: true })).rejects.toMatchObject({ status: 403 });
	});

	it.each([undefined, 'waiting', 'banned'])('is not given to someone who is %s', async (role) => {
		if (role) setRole('x', 'g1', role);
		await expect(getInviteLink(user('x'), 'g1')).rejects.toMatchObject({ status: 403 });
	});

	it('tells what it is to, also before signing in', async () => {
		expect(await viewInvite(await tokenFor('admin', 'g1'), null)).toMatchObject({
			kind: 'group',
			name: 'g1',
			communityName: 'c1',
			isMember: false,
		});
	});
});
