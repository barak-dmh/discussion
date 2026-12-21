import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { send, deleted, rows } = vi.hoisted(() => ({
	send: vi.fn(),
	deleted: [] as string[],
	rows: {} as Record<string, Record<string, Record<string, unknown>>>,
}));

vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast: send }) }));
vi.mock('../firebaseAdmin', () => {
	type Row = [string, Record<string, unknown>];
	const query = (found: Row[]) => ({
		where: (field: string, op: string, value: unknown) =>
			query(
				found.filter(([, row]) =>
					op === 'in' ? (value as unknown[]).includes(row[field]) : row[field] === value,
				),
			),
		get: async () => ({ docs: found.map(([id, row]) => ({ id, data: () => row })) }),
	});

	const docOf = (name: string, id: string) => ({
		id,
		get: async () => ({ id, exists: id in (rows[name] ?? {}), data: () => rows[name]?.[id] }),
		delete: async () => deleted.push(id),
	});

	return {
		adminDb: {
			getAll: (...refs: ReturnType<typeof docOf>[]) => Promise.all(refs.map((ref) => ref.get())),
			collection: (name: string) => ({
				...query(Object.entries(rows[name] ?? {})),
				doc: (id: string) => docOf(name, id),
			}),
		},
	};
});

import { pushGroupMessage } from '../groupPush';

const member = (userId: string, more = {}) => ({
	statementId: 'g1',
	userId,
	role: 'member',
	getPushNotification: true,
	...more,
});
const MESSAGE = {
	statementId: 'm1',
	parentId: 'g1',
	creatorId: 'me',
	creator: { displayName: 'Dana' },
	statement: 'Hello',
} as never;

const NOON_UTC = Date.UTC(2026, 11, 21, 12, 0);

describe('pushGroupMessage', () => {
	afterEach(() => {
		vi.useRealTimers();
	});
	beforeEach(() => {
		// Daytime in Jerusalem: people who never saved settings have quiet hours at night.
		vi.useFakeTimers({ now: NOON_UTC, toFake: ['Date'] });
		deleted.length = 0;
		send.mockReset();
		send.mockImplementation(async ({ tokens }: { tokens: string[] }) => ({ responses: tokens.map(() => ({})) }));
		rows.statements = { g1: { statement: 'Coffee' } };
		rows.notificationSettings = {};
		rows.statementsSubscribe = {
			a: member('me'),
			b: member('friend'),
			c: member('silent', { getPushNotification: false }),
			d: member('asked', { role: 'waiting' }),
			e: member('thrown-out', { role: 'banned' }),
			f: member('elsewhere', { statementId: 'g2' }),
		};
		rows.pushNotifications = Object.fromEntries(
			['me', 'friend', 'silent', 'asked', 'thrown-out', 'elsewhere'].map((userId) => [`${userId}-phone`, { userId }]),
		);
	});

	it('reaches only other active members who allow push', async () => {
		await pushGroupMessage(MESSAGE);
		expect(send).toHaveBeenCalledOnce();
		expect(send.mock.calls[0][0]).toMatchObject({
			tokens: ['friend-phone'],
			data: { title: 'Coffee', body: 'Dana: Hello', url: '/g/g1', tag: 'g1' },
		});
	});

	it('reaches everyone in a group larger than one query allows', async () => {
		for (let i = 0; i < 65; i++) {
			rows.statementsSubscribe[`x${i}`] = member(`x${i}`);
			rows.pushNotifications[`x${i}-phone`] = { userId: `x${i}` };
		}
		await pushGroupMessage(MESSAGE);
		expect(send.mock.calls[0][0].tokens).toHaveLength(66);
	});

	it('forgets a device that no longer exists', async () => {
		send.mockResolvedValue({ responses: [{ error: { code: 'messaging/registration-token-not-registered' } }] });
		await pushGroupMessage(MESSAGE);
		expect(deleted).toEqual(['friend-phone']);
	});

	describe('respects the settings page', () => {
		const saved = (more = {}) => ({
			userId: 'friend',
			muted: false,
			defaultChannels: { push: true, inApp: true, email: false },
			defaultFrequency: 'instant',
			...more,
		});
		const reached = async () => {
			send.mockClear();
			await pushGroupMessage(MESSAGE);

			return send.mock.calls.flatMap(([call]) => call.tokens);
		};

		it('pushes when the settings allow it', async () => {
			rows.notificationSettings.friend = saved();
			expect(await reached()).toEqual(['friend-phone']);
		});

		it.each([
			['pause all notifications', { muted: true }],
			['push switched off', { defaultChannels: { push: false, inApp: true, email: false } }],
			['nothing at all', { defaultFrequency: 'none' }],
			[
				'quiet hours now (14:00 in Jerusalem)',
				{ quietHours: { enabled: true, startTime: '13:00', endTime: '15:00', timezone: 'Asia/Jerusalem' } },
			],
			[
				'quiet hours over midnight',
				{ quietHours: { enabled: true, startTime: '11:00', endTime: '08:00', timezone: 'Europe/London' } },
			],
		])('skips %s', async (_, more) => {
			rows.notificationSettings.friend = saved(more);
			expect(await reached()).toEqual([]);
			expect(send).not.toHaveBeenCalled();
		});

		it.each(['daily', 'weekly'])('still pushes when the general frequency is %s', async (defaultFrequency) => {
			rows.notificationSettings.friend = saved({ defaultFrequency });
			expect(await reached()).toEqual(['friend-phone']);
		});

		it("reads the old 'UTC' as Israel time", async () => {
			rows.notificationSettings.friend = saved({
				quietHours: { enabled: true, startTime: '13:00', endTime: '15:00', timezone: 'UTC' },
			});
			expect(await reached()).toEqual([]);
		});

		it('knows a device that really is on UTC', async () => {
			rows.notificationSettings.friend = saved({
				quietHours: { enabled: true, startTime: '13:00', endTime: '15:00', timezone: 'Etc/UTC' },
			});
			expect(await reached()).toEqual(['friend-phone']);
		});

		it('still reaches everyone when one person has unreadable settings', async () => {
			rows.notificationSettings.friend = saved({
				quietHours: { enabled: true, startTime: 5, endTime: null, timezone: 7 },
			});
			expect(await reached()).toEqual(['friend-phone']);
		});

		it('keeps the default quiet hours, in Israel time, for someone who never saved', async () => {
			expect(await reached()).toEqual(['friend-phone']);
			// 21:30 in Jerusalem, 19:30 UTC.
			vi.setSystemTime(Date.UTC(2026, 11, 21, 19, 30));
			expect(await reached()).toEqual([]);
		});

		it('pushes outside quiet hours', async () => {
			rows.notificationSettings.friend = saved({
				quietHours: { enabled: true, startTime: '21:00', endTime: '08:00', timezone: 'Asia/Jerusalem' },
			});
			expect(await reached()).toEqual(['friend-phone']);
		});

		it('ignores quiet hours that are switched off', async () => {
			rows.notificationSettings.friend = saved({
				quietHours: { enabled: false, startTime: '11:00', endTime: '13:00', timezone: 'Europe/London' },
			});
			expect(await reached()).toEqual(['friend-phone']);
		});

		it('skips a group snoozed until later, and pushes once it ends', async () => {
			rows.statementsSubscribe.b = member('friend', { mutedUntil: NOON_UTC + 60_000 });
			expect(await reached()).toEqual([]);
			rows.statementsSubscribe.b = member('friend', { mutedUntil: NOON_UTC - 60_000 });
			expect(await reached()).toEqual(['friend-phone']);
		});

		it("follows a group's own frequency over the default", async () => {
			rows.notificationSettings.friend = saved();
			rows.statementsSubscribe.b = member('friend', { notificationFrequency: 'daily' });
			expect(await reached()).toEqual([]);
		});
	});
});
