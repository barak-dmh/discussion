import { beforeEach, describe, expect, it, vi } from 'vitest';

const { replies, follows, notices, settings, group, pushTo } = vi.hoisted(() => ({
	replies: [] as { creatorId: string }[],
	follows: [] as Record<string, unknown>[],
	notices: [] as Record<string, unknown>[],
	settings: new Map<string, unknown>(),
	group: [] as string[],
	pushTo: vi.fn(),
}));

vi.mock('../firebaseAdmin', () => ({
	adminDb: {
		collection: () => ({
			where: (field: string) => ({
				get: async () => ({ docs: (field === 'parentId' ? replies : follows).map((r) => ({ data: () => r })) }),
			}),
			doc: (id: string) => id,
		}),
		batch: () => ({ set: (_id: string, notice: Record<string, unknown>) => notices.push(notice), commit: async () => {} }),
	},
}));
vi.mock('../groupPush', () => ({
	othersIn: async (_group: string, writer: string) => group.filter((id) => id !== writer).map((userId) => ({ userId })),
	settingsOf: async () => settings,
	pushBody: () => 'body',
	pushTo,
}));

import { notifyBranch } from '../branchNotices';

const ROOT = { statementId: 'm1', parentId: 'g1', creatorId: 'author', statement: 'Meeting' } as never;
const reply = (creatorId: string) =>
	({ statementId: 'r9', creatorId, creator: { displayName: creatorId }, statement: 'Hi', createdAt: 5 }) as never;
const told = () => notices.map((n) => n.userId);

describe('notifyBranch', () => {
	beforeEach(() => {
		notices.length = 0;
		settings.clear();
		follows.length = 0;
		pushTo.mockClear();
		replies.splice(0, Infinity, { creatorId: 'early' }, { creatorId: 'writer' }, { creatorId: 'left' });
		group.splice(0, Infinity, 'author', 'early', 'writer', 'bystander');
	});

	it('tells the author and whoever replied before, not the writer or the rest of the group', async () => {
		await notifyBranch(reply('writer'), ROOT);
		expect(told()).toEqual(['author', 'early']);
		expect(pushTo.mock.calls[0][0].map((m: { userId: string }) => m.userId)).toEqual(['author', 'early']);
		expect(pushTo.mock.calls[0][2]).toMatchObject({ url: '/g/g1/b/m1' });
	});

	it('leaves out whoever wants no notices inside the app', async () => {
		settings.set('author', { muted: true });
		settings.set('early', { defaultChannels: { inApp: false } });
		await notifyBranch(reply('writer'), ROOT);
		expect(told()).toEqual([]);
	});

	it('leaves out whoever turned the branch off or stopped following it', async () => {
		follows.push(
			{ userId: 'author', notificationFrequency: 'none' },
			{ userId: 'early', getInAppNotification: false },
		);
		await notifyBranch(reply('writer'), ROOT);
		expect(told()).toEqual([]);
		expect(pushTo).not.toHaveBeenCalled();
	});

	it('tells a member who follows without having replied, but nobody outside the group', async () => {
		follows.push({ userId: 'bystander', getInAppNotification: true }, { userId: 'left', getInAppNotification: true });
		await notifyBranch(reply('writer'), ROOT);
		expect(told()).toEqual(['author', 'early', 'bystander']);
	});

	it('keeps the notice in the app for once a day, and lets that choice decide the push', async () => {
		const daily = { userId: 'author', notificationFrequency: 'daily', getPushNotification: true };
		follows.push(daily);
		await notifyBranch(reply('writer'), ROOT);
		expect(told()).toEqual(['author', 'early']);
		expect(pushTo.mock.calls[0][0][0]).toBe(daily);
	});

	it('is silent when an author replies to themselves alone', async () => {
		replies.splice(0, Infinity, { creatorId: 'author' });
		await notifyBranch(reply('author'), ROOT);
		expect(told()).toEqual([]);
		expect(pushTo).not.toHaveBeenCalled();
	});
});
