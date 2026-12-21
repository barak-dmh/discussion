import { beforeEach, describe, expect, it, vi } from 'vitest';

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

	return {
		adminDb: {
			collection: (name: string) => ({
				...query(Object.entries(rows[name] ?? {})),
				doc: (id: string) => ({
					get: async () => ({ data: () => rows[name]?.[id] }),
					delete: async () => deleted.push(id),
				}),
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

describe('pushGroupMessage', () => {
	beforeEach(() => {
		deleted.length = 0;
		send.mockReset();
		send.mockImplementation(async ({ tokens }: { tokens: string[] }) => ({ responses: tokens.map(() => ({})) }));
		rows.statements = { g1: { statement: 'Coffee' } };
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
});
