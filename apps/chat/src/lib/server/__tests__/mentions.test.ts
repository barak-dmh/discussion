import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { rows, notices, send, functions } = vi.hoisted(() => ({
	rows: {} as Record<string, Record<string, Record<string, unknown>>>,
	notices: [] as Record<string, unknown>[],
	send: vi.fn(),
	functions: { run: true },
}));

vi.mock('$env/dynamic/private', () => ({
	env: {
		get CHAT_WITHOUT_FUNCTIONS() {
			return functions.run ? undefined : 'true';
		},
	},
}));
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast: send }) }));
vi.mock('../firebaseAdmin', () => {
	const docOf = (name: string, id: string) => ({
		get: async () => ({ id, exists: id in (rows[name] ?? {}), data: () => rows[name]?.[id] }),
	});

	return {
		adminDb: {
			getAll: (...refs: ReturnType<typeof docOf>[]) => Promise.all(refs.map((ref) => ref.get())),
			batch: () => ({ set: (_: unknown, n: Record<string, unknown>) => notices.push(n), commit: async () => {} }),
			collection: (name: string) => ({
				doc: (id: string) => docOf(name, id),
				where: (field: string, _: string, values: unknown[]) => ({
					get: async () => ({
						docs: Object.entries(rows[name] ?? {})
							.filter(([, row]) => values.includes(row[field]))
							.map(([id, row]) => ({ id, data: () => row })),
					}),
				}),
			}),
		},
	};
});

import { checkMentions, mentionAudience, tellMentioned } from '../mentions';

const GROUP = { statementId: 'g1', statement: 'Coffee' } as never;
const BRANCH = { statementId: 'm1', statement: 'Where to?' } as never;
const message = (parentId = 'g1') =>
	({
		statementId: 'm9',
		parentId,
		creatorId: 'me',
		creator: { displayName: 'Me' },
		statement: '@Dana look',
		createdAt: 5,
	}) as never;
const member = (userId: string, name: string, more = {}) => ({
	userId,
	role: 'member',
	user: { displayName: name },
	getPushNotification: true,
	...more,
});
const DANA = { uid: 'dana', name: 'Dana' };
const pushed = () => send.mock.calls.flatMap(([call]) => call.tokens);
const tell = async (options = {}, parentId?: string) =>
	tellMentioned(message(parentId), GROUP, await mentionAudience([DANA], 'me', 'g1'), options);

describe('tagging', () => {
	beforeEach(() => {
		// Noon UTC: outside the default quiet hours.
		vi.useFakeTimers({ now: Date.UTC(2026, 11, 21, 12, 0), toFake: ['Date'] });
		functions.run = true;
		notices.length = 0;
		send.mockReset();
		send.mockImplementation(async ({ tokens }: { tokens: string[] }) => ({ responses: tokens.map(() => ({})) }));
		rows.notificationSettings = {};
		rows.pushNotifications = { 'dana-phone': { userId: 'dana' } };
		rows.statementsSubscribe = {
			'dana--g1': member('dana', 'Dana'),
			'gone--g1': member('gone', 'Gone', { role: 'banned' }),
		};
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('accepts only members whose name is in the text, by the name the group knows', async () => {
		const claimed = [
			{ uid: 'dana', name: 'Somebody else' },
			{ uid: 'gone', name: 'Gone' },
			{ uid: 'stranger', name: 'Stranger' },
			{ uid: 'a/b', name: 'x' },
		];
		expect(await checkMentions('@Dana @Gone @Stranger', claimed, 'g1')).toEqual([DANA]);
		expect(await checkMentions('Dana', claimed, 'g1')).toEqual([]);
		expect(await checkMentions('@Dana', [], 'g1')).toEqual([]);
	});

	it('writes a notice of its own, beside the one Freedi writes for the message', async () => {
		await tell();
		expect(notices).toMatchObject([{ userId: 'dana', notificationId: 'dana_m9_mention', targetPath: '/g/g1' }]);
	});

	it('leaves the push to Freedi for someone who gets every message', async () => {
		await tell();
		expect(send).not.toHaveBeenCalled();
	});

	it('pushes itself without the functions, and for a tag added by an edit', async () => {
		await tell({ edited: true });
		functions.run = false;
		await tell();
		expect(pushed()).toEqual(['dana-phone', 'dana-phone']);
	});

	it.each([
		['daily for the group', { notificationFrequency: 'daily' }, {}],
		['daily in general', {}, { defaultFrequency: 'daily' }],
	])('pushes when Freedi holds the message back: %s', async (_, sub, settings) => {
		rows.statementsSubscribe['dana--g1'] = member('dana', 'Dana', sub);
		rows.notificationSettings.dana = settings;
		await tell();
		expect(pushed()).toEqual(['dana-phone']);
	});

	it('reaches a person in a branch they turned off, but pushes once when they follow it', async () => {
		rows.statementsSubscribe['dana--m1'] = member('dana', 'Dana', { notificationFrequency: 'none' });
		await tell({ branch: BRANCH }, 'm1');
		expect(pushed()).toEqual(['dana-phone']);
		expect(notices[0]).toMatchObject({ parentId: 'm1', targetPath: '/g/g1/b/m1' });

		send.mockClear();
		rows.statementsSubscribe['dana--m1'] = member('dana', 'Dana', { notificationFrequency: 'instant' });
		await tell({ branch: BRANCH }, 'm1');
		expect(send).not.toHaveBeenCalled();
	});

	it.each([
		['the group is silenced', { notificationFrequency: 'none' }, {}],
		['the group is snoozed', { mutedUntil: Date.UTC(2026, 11, 22) }, {}],
		['everything is paused', {}, { muted: true }],
		['the general choice is none', {}, { defaultFrequency: 'none' }],
	])('says nothing when %s', async (_, sub, settings) => {
		functions.run = false;
		rows.statementsSubscribe['dana--g1'] = member('dana', 'Dana', sub);
		rows.notificationSettings.dana = settings;
		await tell();
		expect(notices).toEqual([]);
		expect(send).not.toHaveBeenCalled();
	});

	it('gets through to a group set to tags only, on every project, once', async () => {
		rows.statementsSubscribe['dana--g1'] = member('dana', 'Dana', { notificationFrequency: 'none', notifyOnMentions: true });
		await tell();
		functions.run = false;
		await tell();
		expect(notices).toHaveLength(2);
		expect(pushed()).toEqual(['dana-phone', 'dana-phone']);
	});

	it('keeps the account pause above a group set to tags only', async () => {
		rows.statementsSubscribe['dana--g1'] = member('dana', 'Dana', { notificationFrequency: 'none', notifyOnMentions: true });
		rows.notificationSettings.dana = { muted: true };
		await tell();
		expect(notices).toEqual([]);
	});

	it('keeps quiet hours: a notice in the app, no push', async () => {
		functions.run = false;
		vi.setSystemTime(Date.UTC(2026, 11, 21, 21, 0));
		await tell();
		expect(notices).toHaveLength(1);
		expect(send).not.toHaveBeenCalled();
	});

	it('does not tell the writer about their own tag', async () => {
		expect((await mentionAudience([{ uid: 'dana', name: 'Dana' }], 'dana', 'g1')).members).toEqual([]);
	});
});
