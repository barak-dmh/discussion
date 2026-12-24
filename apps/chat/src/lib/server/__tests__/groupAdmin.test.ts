import { beforeEach, describe, expect, it, vi } from 'vitest';

const { docs } = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>() }));

interface Ref {
	path: string;
}
type Filter = [field: string, value: unknown];
interface Query {
	filters: Filter[];
	where: (field: string, op: string, value: unknown) => Query;
}
const query = (filters: Filter[]): Query => ({
	filters,
	where: (field, _op, value) => query([...filters, [field, value]]),
});
const read = async (from: Ref | Query) =>
	'path' in from
		? { data: () => docs.get(from.path) }
		: {
				docs: [...docs]
					.filter(([, data]) => from.filters.every(([field, value]) => data[field] === value))
					.map(([path, data]) => ({ ref: { path }, data: () => data })),
			};

vi.mock('../conversation', () => ({ getStatement: async (id: string) => docs.get(`statements/${id}`) ?? null }));
vi.mock('../groups', () => ({
	rolesOf: async (uid: string, ids: string[]) =>
		new Map(ids.map((id) => [id, docs.get(`statementsSubscribe/${uid}--${id}`)?.role])),
}));
vi.mock('../groupWrites', () => ({
	cleanName: (name: string) => {
		if (!name.trim()) throw Object.assign(new Error('empty'), { status: 400 });

		return name.trim();
	},
}));
vi.mock('../firebaseAdmin', () => ({
	adminDb: {
		collection: (name: string) => ({ ...query([]), doc: (id: string) => ({ path: `${name}/${id}` }) }),
		runTransaction: async (run: (tx: unknown) => Promise<void>) =>
			run({
				get: read,
				update: (ref: Ref, data: Record<string, unknown>) => docs.set(ref.path, { ...docs.get(ref.path), ...data }),
			}),
	},
}));

import { rename, setAdmin } from '../groupAdmin';

const as = (uid: string) => ({ uid, displayName: uid, email: null, photoURL: null }) as never;
const roleOf = (uid: string, id: string) => docs.get(`statementsSubscribe/${uid}--${id}`)?.role;
const setRole = (uid: string, id: string, role: string) => docs.set(`statementsSubscribe/${uid}--${id}`, { role });
const nameOf = (id: string) => docs.get(`statements/${id}`)?.statement;
const linesOf = (id: string) => docs.get(`statements/${id}`)?.chatEvents;

beforeEach(() => {
	docs.clear();
	const add = (statementId: string, parentId: string, statement: string, creatorId: string) =>
		docs.set(`statements/${statementId}`, { statementId, parentId, statement, creatorId, statementType: 'group' });
	add('c', 'top', 'Kibbutz', 'boss');
	add('c--announcements', 'c', 'Announcements', 'boss');
	add('g', 'c', 'Pool', 'dana');
	setRole('boss', 'c', 'admin');
	setRole('dana', 'c', 'member');
	setRole('dana', 'g', 'admin');
	for (const id of ['c', 'c--announcements', 'g']) setRole('noa', id, 'member');
});

describe('rename', () => {
	it('changes a group and leaves a line in it', async () => {
		await rename(as('dana'), 'g', ' Swimming ');
		expect(nameOf('g')).toBe('Swimming');
		expect(linesOf('g')).toMatchObject([{ target: 'group', from: 'Pool', to: 'Swimming', byUid: 'dana' }]);
	});

	it('leaves the line about a community in its Announcements', async () => {
		await rename(as('boss'), 'c', 'Village');
		expect(nameOf('c')).toBe('Village');
		expect(nameOf('c--announcements')).toBe('Announcements');
		expect(linesOf('c')).toBeUndefined();
		expect(linesOf('c--announcements')).toMatchObject([{ target: 'community', from: 'Kibbutz', to: 'Village' }]);
	});

	it('lets a community admin rename a group they are not in', async () => {
		await rename(as('boss'), 'g', 'Swimming');
		expect(nameOf('g')).toBe('Swimming');
	});

	it('refuses members, a group admin on the community, and Announcements', async () => {
		await expect(rename(as('noa'), 'g', 'X')).rejects.toMatchObject({ status: 403 });
		await expect(rename(as('dana'), 'c', 'X')).rejects.toMatchObject({ status: 403 });
		await expect(rename(as('boss'), 'c--announcements', 'X')).rejects.toMatchObject({ status: 400 });
	});

	it('leaves no line when the name stays the same', async () => {
		await rename(as('dana'), 'g', 'Pool');
		expect(linesOf('g')).toBeUndefined();
	});
});

describe('setAdmin', () => {
	it('makes a member an admin, who can then dismiss others but not the creator', async () => {
		await setAdmin(as('dana'), 'g', 'noa', true);
		expect(roleOf('noa', 'g')).toBe('admin');
		await expect(setAdmin(as('noa'), 'g', 'dana', false)).rejects.toMatchObject({ status: 403 });
		await setAdmin(as('dana'), 'g', 'noa', false);
		expect(roleOf('noa', 'g')).toBe('member');
	});

	it('keeps Announcements in step with the community', async () => {
		await setAdmin(as('boss'), 'c', 'noa', true);
		expect([roleOf('noa', 'c'), roleOf('noa', 'c--announcements'), roleOf('noa', 'g')]).toEqual(['admin', 'admin', 'member']);
	});

	it('takes back the admin copies in the groups when a community admin is dismissed', async () => {
		const inGroup = (id: string, extra: object) =>
			docs.set(`statementsSubscribe/noa--${id}`, {
				userId: 'noa',
				topParentId: 'c',
				statementType: 'group',
				role: 'member',
				...extra,
			});
		setRole('noa', 'c', 'admin');
		inGroup('g', { role: 'admin', statement: { creatorId: 'dana' } });
		inGroup('made', { role: 'admin', statement: { creatorId: 'noa' } });
		docs.set('statements/chosen', { ...docs.get('statements/g'), statementId: 'chosen' });
		inGroup('chosen', { statement: { creatorId: 'dana' } });
		await setAdmin(as('boss'), 'chosen', 'noa', true);

		await setAdmin(as('boss'), 'c', 'noa', false);
		expect(['c', 'g', 'made', 'chosen'].map((id) => roleOf('noa', id))).toEqual(['member', 'member', 'admin', 'admin']);
		await expect(rename(as('noa'), 'g', 'X')).rejects.toMatchObject({ status: 403 });
	});

	it('never dismisses the creator of a community, nor listens to someone banned', async () => {
		setRole('noa', 'c', 'admin');
		await expect(setAdmin(as('noa'), 'c', 'boss', false)).rejects.toMatchObject({ status: 403 });
		setRole('dana', 'c', 'banned');
		await expect(setAdmin(as('dana'), 'g', 'noa', true)).rejects.toMatchObject({ status: 403 });
	});

	it('refuses members, a change to myself, and people who are waiting or banned', async () => {
		await expect(setAdmin(as('noa'), 'g', 'noa', true)).rejects.toMatchObject({ status: 403 });
		await expect(setAdmin(as('dana'), 'g', 'dana', false)).rejects.toMatchObject({ status: 400 });
		for (const role of ['waiting', 'banned']) {
			setRole('lee', 'g', role);
			await expect(setAdmin(as('dana'), 'g', 'lee', true)).rejects.toMatchObject({ status: 404 });
			expect(roleOf('lee', 'g')).toBe(role);
		}
	});
});
