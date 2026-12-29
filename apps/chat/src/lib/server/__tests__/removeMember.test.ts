/** Through the real reads and writes of the chat: only the database is a stand-in. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const { db } = vi.hoisted(() => ({ db: new Map<string, Row>() }));

vi.mock('../firebaseAdmin', () => {
	interface Ref {
		path: string;
		get: () => Promise<unknown>;
	}
	const snap = (path: string) => ({ id: path.split('/')[1], exists: db.has(path), data: () => db.get(path), ref: refOf(path) });
	const refOf = (path: string): Ref => ({ path, get: async () => snap(path) });
	const matches = (value: unknown, op: string, wanted: unknown) => {
		if (op === '==') return value === wanted;
		if (op === 'in') return (wanted as unknown[]).includes(value);
		if (op === '>=') return (value as number) >= (wanted as number);
		if (op === '<') return (value as number) < (wanted as number);
		throw new Error(`the stand-in does not know ${op}`);
	};
	const query = (name: string, tests: ((row: Row) => boolean)[] = [], order?: string) => {
		const found = () =>
			[...db.keys()]
				.filter((path) => path.startsWith(`${name}/`) && tests.every((test) => test(db.get(path) as Row)))
				.sort((a, b) => (order ? Number(db.get(b)?.[order]) - Number(db.get(a)?.[order]) : 0));
		const self = {
			where: (field: string, op: string, wanted: unknown) => query(name, [...tests, (row) => matches(row[field], op, wanted)], order),
			orderBy: (field: string) => query(name, tests, field),
			limit: () => self,
			select: () => self,
			count: () => ({ get: async () => ({ data: () => ({ count: found().length }) }) }),
			get: async () => ({ docs: found().map(snap), empty: found().length === 0 }),
		};

		return self;
	};
	const writes = {
		get: (from: { get: () => Promise<unknown> }) => from.get(),
		getAll: async (...refs: Ref[]) => refs.map((ref) => snap(ref.path)),
		set: (ref: Ref, data: Row) => void db.set(ref.path, data),
		create: (ref: Ref, data: Row) => void db.set(ref.path, data),
		update: (ref: Ref, data: Row) => void db.set(ref.path, { ...db.get(ref.path), ...data }),
		delete: (ref: Ref) => void db.delete(ref.path),
	};
	let made = 0;

	return {
		adminDb: {
			collection: (name: string) => ({ ...query(name), doc: (id = `new${++made}`) => refOf(`${name}/${id}`) }),
			getAll: writes.getAll,
			batch: () => ({ ...writes, commit: async () => {} }),
			runTransaction: (run: (tx: typeof writes) => unknown) => run(writes),
		},
	};
});
vi.mock('../withoutFunctions', () => ({ afterGroupMessage: async () => {}, afterBranchReply: async () => {} }));

import { loadBranch, loadCommunity, loadGroup, loadMyChats, loadReadByAllUpTo } from '../groups';
import { answerJoinRequest, join, joinWithCommunity, leave, sendGroupMessage, setReaction } from '../groupWrites';
import { setAdmin } from '../groupAdmin';
import { acceptInvite, getInviteLink } from '../invites';
import { deleteMessage, editMessage } from '../messageEdit';
import { messagesFrom, searchMessages } from '../messageSearch';
import { removeMember, undoRemoval } from '../removeMember';
import { viewModeration } from '../reports';

const as = (uid: string) => ({ uid, displayName: uid, email: null, photoURL: null }) as never;
const subPath = (uid: string, id: string) => `statementsSubscribe/${uid}--${id}`;
const roleOf = (uid: string, id: string) => db.get(subPath(uid, id))?.role;
const parentOf = (id: string) => db.get(`statements/${id}`)?.parentId as string;
const enter = (uid: string, id: string, role = 'member', extra: Row = {}) =>
	db.set(subPath(uid, id), {
		statementsSubscribeId: `${uid}--${id}`,
		userId: uid,
		statementId: id,
		parentId: parentOf(id),
		topParentId: 'c1',
		statementType: 'group',
		role,
		user: { uid, displayName: uid },
		getInAppNotification: true,
		getPushNotification: true,
		getEmailNotification: false,
		...extra,
	});
const place = (id: string, parentId: string, accessScope: string, extra: Row = {}) =>
	db.set(`statements/${id}`, {
		statementId: id,
		parentId,
		topParentId: 'c1',
		statement: id,
		statementType: 'group',
		accessScope,
		creatorId: 'chief',
		createdAt: 1,
		lastSubStatements: [{ statementId: 'm1', statement: 'secret words' }],
		...extra,
	});
const write = (id: string, parentId: string, creatorId: string) =>
	db.set(`statements/${id}`, {
		statementId: id,
		parentId,
		topParentId: 'c1',
		statement: 'secret words',
		statementType: 'statement',
		creatorId,
		creator: { displayName: creatorId },
		createdAt: 5,
	});
const NO_ENTRY = { status: 403 };
const remove = (by = 'boss', uid = 'dana', more = {}) => removeMember(as(by), 'g1', uid, { reason: 'spam', wide: false, ...more });
const removeFromAll = (uid = 'dana') => remove('chief', uid, { wide: true });
const undo = (by = 'boss', uid = 'dana') => undoRemoval(as(by), 'g1', uid);
const log = () => [...db].filter(([path]) => path.startsWith('chatModerationLog/')).map(([, row]) => row);

/** `scope`: open to all, read by the community's members, or by its own members only. */
function build(scope: 'open' | 'c1' | 'g1') {
	db.clear();
	const moderated = { membership: { access: 'moderated' } };
	const top = scope === 'open' ? 'open' : 'c1';
	place('c1', 'top', top, scope === 'open' ? {} : moderated);
	place('c1--announcements', 'c1', top);
	place('g1', 'c1', scope, scope === 'g1' ? moderated : {});
	place('g2', 'c1', top);
	for (const id of ['c1', 'c1--announcements']) enter('chief', id, 'admin');
	enter('boss', 'c1');
	enter('boss', 'g1', 'admin');
	for (const uid of ['dana', 'noa']) for (const id of ['c1', 'c1--announcements', 'g1', 'g2']) enter(uid, id);
	write('m1', 'g1', 'noa');
	write('mine', 'g1', 'dana');
	write('m2', 'g2', 'noa');
}

async function expectNoReading(groupId: string, messageId: string) {
	const shown = await loadGroup(groupId, 'dana');
	expect(shown).toMatchObject({ canRead: false, canPost: false, canReact: false, messages: [], members: [], isAdmin: false });
	// The group's own document has a copy of its last message.
	expect(JSON.stringify(shown)).not.toContain('secret words');
	await expect(loadBranch(messageId, 'dana')).rejects.toMatchObject(NO_ENTRY);
	await expect(messagesFrom('dana', groupId, messageId)).rejects.toMatchObject(NO_ENTRY);
	await expect(searchMessages('dana', 'secret', groupId)).rejects.toMatchObject(NO_ENTRY);
	await expect(loadReadByAllUpTo(groupId, 'dana')).rejects.toMatchObject(NO_ENTRY);
	expect((await loadMyChats('dana')).map(({ group }) => group.statementId)).not.toContain(groupId);
}

describe.each(['open', 'c1', 'g1'] as const)('someone removed from a group read by: %s', (scope) => {
	beforeEach(() => build(scope));

	it('could do all of it before', async () => {
		expect(await loadGroup('g1', 'dana')).toMatchObject({ canRead: true, canPost: true, removed: null });
		await sendGroupMessage(as('dana'), 'g1', 'hello');
	});

	it('does not read it, and is told why', async () => {
		await remove();
		await expectNoReading('g1', 'm1');
		expect((await loadGroup('g1', 'dana')).removed).toEqual({ reason: 'spam', wide: false });
	});

	it('does not write, answer, edit, delete, react or invite', async () => {
		await remove();
		const me = as('dana');
		await expect(sendGroupMessage(me, 'g1', 'hello')).rejects.toMatchObject(NO_ENTRY);
		await expect(sendGroupMessage(me, 'g1', 'hello', { branchOf: 'm1' })).rejects.toMatchObject(NO_ENTRY);
		await expect(editMessage(me, 'g1', 'mine', 'other words')).rejects.toMatchObject(NO_ENTRY);
		await expect(deleteMessage(me, 'g1', 'mine')).rejects.toMatchObject(NO_ENTRY);
		await expect(setReaction(me, 'g1', 'm1', '👍')).rejects.toMatchObject(NO_ENTRY);
		expect((await getInviteLink(me, 'g1').catch((e) => e)).direct).not.toBe(true);
	});

	it('does not come back: not by joining, an invite link, an admin’s approval or leaving first', async () => {
		const token = (await getInviteLink(as('chief'), 'g1')).path.replace('/join/', '');
		await remove();
		const tryAll = async () => {
			await expect(join(as('dana'), 'g1')).rejects.toMatchObject(NO_ENTRY);
			await expect(joinWithCommunity(as('dana'), 'g1')).rejects.toMatchObject(NO_ENTRY);
			await expect(acceptInvite(as('dana'), token)).rejects.toMatchObject(NO_ENTRY);
		};
		await tryAll();
		await expect(leave(as('dana'), 'g1')).rejects.toMatchObject(NO_ENTRY);
		await expect(answerJoinRequest(as('boss'), 'g1', 'dana', true)).rejects.toMatchObject({ status: 404 });
		await expect(setAdmin(as('boss'), 'g1', 'dana', true)).rejects.toMatchObject({ status: 404 });
		expect(roleOf('dana', 'g1')).toBe('banned');
		// Also when their membership is gone, by whatever way.
		db.delete(subPath('dana', 'g1'));
		await tryAll();
		enter('dana', 'g1', 'waiting');
		await expect(answerJoinRequest(as('boss'), 'g1', 'dana', true)).rejects.toMatchObject(NO_ENTRY);
	});

	it('keeps the other groups, and the others keep this one', async () => {
		await remove();
		expect(await loadGroup('g2', 'dana')).toMatchObject({ canRead: true, canPost: true });
		expect(await loadGroup('g1', 'noa')).toMatchObject({ canRead: true, canPost: true });
		expect((await loadGroup('g1', 'noa')).members.map(({ uid }) => uid)).not.toContain('dana');
	});

	it('is back as before once an admin undoes it', async () => {
		const before = { ...db.get(subPath('dana', 'g1')) };
		await remove();
		await undo();
		expect({ ...db.get(subPath('dana', 'g1')), lastUpdate: 0 }).toEqual({ ...before, lastUpdate: 0 });
		expect(await loadGroup('g1', 'dana')).toMatchObject({ canRead: true, canPost: true, removed: null });
		await sendGroupMessage(as('dana'), 'g1', 'hello');
		expect([...db.keys()].filter((path) => path.startsWith('chatRemovals/') || path.startsWith('inAppNotifications/'))).toEqual([]);
	});
});

describe.each(['open', 'c1', 'g1'] as const)('someone removed from the whole community, group read by: %s', (scope) => {
	beforeEach(() => build(scope));

	it('reads, writes and joins nothing in it', async () => {
		const links = await Promise.all(['c1', 'g1', 'g2'].map((id) => getInviteLink(as('chief'), id)));
		await removeFromAll();
		await expectNoReading('g1', 'm1');
		await expectNoReading('g2', 'm2');
		expect((await loadGroup('g2', 'dana')).removed).toEqual({ reason: 'spam', wide: true });
		const community = await loadCommunity('c1', 'dana');
		expect(community).toMatchObject({ groups: [], members: [], removed: { reason: 'spam', wide: true } });
		expect(JSON.stringify(community)).not.toContain('secret words');
		for (const id of ['g1', 'g2', 'c1--announcements']) {
			await expect(sendGroupMessage(as('dana'), id, 'hello')).rejects.toMatchObject(NO_ENTRY);
			await expect(join(as('dana'), id)).rejects.toMatchObject(NO_ENTRY);
		}
		await expect(join(as('dana'), 'c1')).rejects.toMatchObject(NO_ENTRY);
		for (const { path } of links) {
			await expect(acceptInvite(as('dana'), path.replace('/join/', ''))).rejects.toMatchObject(NO_ENTRY);
		}
		// A group made later is closed to them too.
		place('g3', 'c1', scope === 'open' ? 'open' : 'c1');
		expect((await loadGroup('g3', 'dana')).canRead).toBe(false);
		await expect(join(as('dana'), 'g3')).rejects.toMatchObject(NO_ENTRY);
	});

	it('gets all of it back, but not a group they were removed from before', async () => {
		db.delete(subPath('dana', 'g2'));
		enter('dana', 'g2', 'waiting');
		await remove();
		await removeFromAll();
		await undoRemoval(as('chief'), 'g2', 'dana');
		expect(['c1', 'c1--announcements', 'g1', 'g2'].map((id) => roleOf('dana', id))).toEqual(['member', 'member', 'banned', 'waiting']);
	});
});

describe('removing a member', () => {
	beforeEach(() => build('c1'));

	it('is for admins, by their rank', async () => {
		enter('deputy', 'c1');
		enter('deputy', 'g1', 'admin');
		enter('second', 'c1', 'admin');
		enter('second', 'g1');
		await expect(remove('noa')).rejects.toMatchObject(NO_ENTRY);
		await expect(remove('boss', 'boss')).rejects.toMatchObject({ status: 400 });
		await expect(remove('boss', 'deputy')).rejects.toMatchObject(NO_ENTRY);
		await expect(remove('boss', 'second')).rejects.toMatchObject(NO_ENTRY);
		await expect(remove('chief', 'second')).rejects.toMatchObject(NO_ENTRY);
		await expect(remove('boss', 'dana', { wide: true })).rejects.toMatchObject(NO_ENTRY);
		await expect(remove('boss', 'stranger')).rejects.toMatchObject({ status: 404 });
		await expect(removeMember(as('chief'), 'c1--announcements', 'dana', { reason: 'spam', wide: false })).rejects.toMatchObject({ status: 400 });
		expect([...db.keys()].filter((path) => path.startsWith('chatRemovals/'))).toEqual([]);
	});

	it('is undone by their rank too: a group’s admin does not bring back an admin, nor into the community', async () => {
		enter('deputy', 'c1');
		enter('deputy', 'g1', 'admin');
		await remove('chief', 'deputy');
		await expect(undo('boss', 'deputy')).rejects.toMatchObject(NO_ENTRY);
		await expect(undo('deputy', 'deputy')).rejects.toMatchObject({ status: 400 });
		await undo('chief', 'deputy');
		expect(roleOf('deputy', 'g1')).toBe('admin');
		await removeFromAll();
		await expect(undo('boss')).rejects.toMatchObject(NO_ENTRY);
		await expect(undo('noa')).rejects.toMatchObject(NO_ENTRY);
	});

	it('does not let someone back into a group alone when they left its community meanwhile', async () => {
		await remove();
		await leave(as('dana'), 'c1');
		await undo();
		expect(roleOf('dana', 'g1')).toBeUndefined();
		await join(as('dana'), 'c1');
	});

	it('also ends the branches they follow, until it is undone', async () => {
		const follow = { parentId: 'g1', statementType: 'statement' };
		enter('dana', 'm1', 'member', follow);
		await remove();
		expect(db.get(subPath('dana', 'm1'))).toMatchObject({ role: 'banned', getInAppNotification: false, getPushNotification: false });
		await undo();
		expect(db.get(subPath('dana', 'm1'))).toMatchObject({ role: 'member', getInAppNotification: true, getPushNotification: true });
	});

	it('tells them why and not who did it, and tells the other admins', async () => {
		await remove();
		const notice = db.get('inAppNotifications/dana_g1_removed');
		expect(notice).toMatchObject({ userId: 'dana', text: 'Spam', targetPath: '/g/g1' });
		expect(JSON.stringify(notice)).not.toContain('boss');
		expect(db.get('inAppNotifications/chief_g1_dana_removedMember')).toMatchObject({ userId: 'chief', text: 'Spam' });
	});

	it('is written down, and listed for the admins until it is undone', async () => {
		await remove();
		expect((await viewModeration(as('boss'), 'g1')).removed).toMatchObject([{ uid: 'dana', name: 'dana', reason: 'spam', wide: false, mayUndo: true }]);
		await undo();
		await undo();
		await removeFromAll();
		const { removed, actions } = await viewModeration(as('boss'), 'g1');
		expect(removed).toMatchObject([{ uid: 'dana', wide: true, mayUndo: false }]);
		expect(actions.map(({ action }) => action).sort()).toEqual(['remove', 'remove', 'undoRemove']);
		expect(log()[0]).toMatchObject({ action: 'remove', byUid: 'boss', writerId: 'dana', reason: 'spam', wide: false });
		await expect(viewModeration(as('noa'), 'g1')).rejects.toMatchObject(NO_ENTRY);
	});
});
