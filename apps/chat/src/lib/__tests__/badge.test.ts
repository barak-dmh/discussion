import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearBadge, myGroupIds, refreshBadge, unreadGroups, unreadTotal } from '../badge';

const setAppBadge = vi.fn(async () => {});
const clearAppBadge = vi.fn(async () => {});
const answer = (unread: number, ok = true) => ({ ok, json: async () => ({ unread, groupIds: ['g1'] }) });

describe('app icon badge', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal('navigator', { setAppBadge, clearAppBadge });
	});
	afterEach(() => vi.unstubAllGlobals());

	it('shows the unread total', async () => {
		vi.stubGlobal('fetch', async () => answer(5));
		await refreshBadge();
		expect(setAppBadge).toHaveBeenCalledWith(5);
	});

	it('removes the badge at zero', async () => {
		vi.stubGlobal('fetch', async () => answer(0));
		await refreshBadge();
		expect(clearAppBadge).toHaveBeenCalledOnce();
		expect(setAppBadge).not.toHaveBeenCalled();
	});

	it('keeps the number when the server cannot answer', async () => {
		vi.stubGlobal('fetch', async () => answer(0, false));
		await refreshBadge();
		vi.stubGlobal('fetch', async () => {
			throw new Error('offline');
		});
		await refreshBadge();
		expect(setAppBadge).not.toHaveBeenCalled();
		expect(clearAppBadge).not.toHaveBeenCalled();
	});

	it('ignores an older answer that arrives late, also after signing out', async () => {
		const waiting: ((value: unknown) => void)[] = [];
		vi.stubGlobal('fetch', () => new Promise((resolve) => waiting.push(resolve)));
		const old = refreshBadge();
		const fresh = refreshBadge();
		waiting[1](answer(2));
		await fresh;
		waiting[0](answer(9));
		await old;
		expect(setAppBadge.mock.calls).toEqual([[2]]);

		const beforeSignOut = refreshBadge();
		await clearBadge();
		waiting[2](answer(2));
		await beforeSignOut;
		expect(setAppBadge).toHaveBeenCalledOnce();
	});

	it('still counts inside the app without the Badging API', async () => {
		vi.stubGlobal('navigator', {});
		vi.stubGlobal('fetch', async () => answer(4));
		expect(await refreshBadge()).toEqual(['g1']);
		expect(get(unreadTotal)).toBe(4);
	});

	it('still counts inside the app when the system refuses the icon badge', async () => {
		setAppBadge.mockRejectedValueOnce(new Error('denied'));
		vi.stubGlobal('fetch', async () => answer(6));
		expect(await refreshBadge()).toEqual(['g1']);
		expect(get(unreadTotal)).toBe(6);
	});

	it('clears the number when the login has expired', async () => {
		vi.stubGlobal('fetch', async () => answer(5));
		await refreshBadge();
		vi.stubGlobal('fetch', async () => ({ ok: false, status: 401, json: async () => ({}) }));
		expect(await refreshBadge()).toBeNull();
		expect(clearAppBadge).toHaveBeenCalledOnce();
		expect(get(unreadTotal)).toBe(0);
	});

	it('leaves out the group I am reading in the focused window', async () => {
		const asked: string[] = [];
		vi.stubGlobal('fetch', async (url: string) => {
			asked.push(url);

			return answer(1);
		});
		vi.stubGlobal('window', { location: { pathname: '/g/g7' } });
		vi.stubGlobal('document', { hasFocus: () => true });
		await refreshBadge();
		vi.stubGlobal('document', { hasFocus: () => false });
		await refreshBadge();
		vi.stubGlobal('window', { location: { pathname: '/chats' } });
		vi.stubGlobal('document', { hasFocus: () => true });
		await refreshBadge();
		vi.stubGlobal('window', { location: { pathname: '/g/g7/info' } });
		await refreshBadge();
		expect(asked).toEqual(['/api/unread?reading=g7', '/api/unread', '/api/unread', '/api/unread']);
	});

	it('keeps my groups for the bell, and forgets them after signing out', async () => {
		const group = { id: 'g1', name: 'Team', isAnnouncements: false, unread: 2 };
		vi.stubGlobal('fetch', async () => ({
			ok: true,
			json: async () => ({ unread: 2, groupIds: ['g1', 'g2'], groups: [group] }),
		}));
		await refreshBadge();
		expect(get(unreadGroups)).toEqual([group]);
		expect(get(myGroupIds)).toEqual(new Set(['g1', 'g2']));
		await clearBadge();
		expect(get(unreadGroups)).toEqual([]);
		expect(get(myGroupIds)).toBeNull();
	});
});
