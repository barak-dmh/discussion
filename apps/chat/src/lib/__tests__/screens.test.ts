import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true }));

let screens: typeof import('../screens');
let answers: Record<string, unknown>;
const fetcher = vi.fn();
const asked = () => fetcher.mock.calls.map(([url]) => String(url).replace('/api/screens/', ''));
const open = <K extends 'chats' | `g/${string}`>(key: K, path = `/${key}`) =>
	screens.loadScreen(key, { fetch: fetcher, url: new URL(`http://x${path}`), depends: () => {} });
const chat = (id: string, unread = 0) => ({ unread, group: { statementId: id } });

describe('screens in memory', () => {
	beforeEach(async () => {
		answers = { chats: { uid: 'me', chats: [] }, communities: { uid: 'me', communities: [] }, 'g/a': { uid: 'me', messages: [1] } };
		fetcher.mockReset().mockImplementation(async (url: string) => {
			const body = answers[url.replace('/api/screens/', '')];
			if (typeof body === 'number') return { ok: false, status: body, json: async () => ({ message: 'no' }) };

			return { ok: true, status: 200, json: async () => body };
		});
		vi.stubGlobal('fetch', fetcher);
		vi.stubGlobal('navigator', {});
		vi.resetModules();
		screens = await import('../screens');
	});

	it('asks the server once, then opens from memory', async () => {
		expect(await open('g/a')).toMatchObject({ messages: [1], fromMemory: false });
		expect(await open('g/a')).toMatchObject({ messages: [1], fromMemory: true });
		expect(asked()).toEqual(['g/a']);
	});

	it('gets the newest for the screen that is shown', async () => {
		await open('g/a');
		screens.setShownPath('/g/a');
		answers['g/a'] = { uid: 'me', messages: [1, 2] };
		expect(await open('g/a')).toMatchObject({ messages: [1, 2], fromMemory: false });
		// Its info page is another screen with the same data.
		expect(await open('g/a', '/g/a/info')).toMatchObject({ messages: [1, 2], fromMemory: true });
	});

	it('keeps the old screen when the server fails, not when access is gone', async () => {
		await open('g/a');
		screens.setShownPath('/g/a');
		answers['g/a'] = 500;
		expect(await open('g/a')).toMatchObject({ messages: [1], fromMemory: true });
		fetcher.mockRejectedValueOnce(new Error('offline'));
		expect(await open('g/a')).toMatchObject({ messages: [1], fromMemory: true });
		answers['g/a'] = 403;
		await expect(open('g/a')).rejects.toMatchObject({ status: 403 });
		screens.setShownPath('/chats');
		await expect(open('g/a')).rejects.toMatchObject({ status: 403 });
	});

	it('an expired login empties the memory and asks to sign in', async () => {
		await open('g/a');
		answers.chats = 401;
		await expect(open('chats')).rejects.toMatchObject({ status: 303, location: '/signin?redirectTo=%2Fchats' });
		await open('g/a');
		expect(asked()).toEqual(['g/a', 'chats', 'g/a']);
	});

	it('shows nothing of the last person after signing out, also when an answer is late', async () => {
		await open('g/a');
		let answer: (response: unknown) => void = () => {};
		fetcher.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const late = open('chats');
		screens.forgetScreens();
		answer({ ok: true, status: 200, json: async () => ({ uid: 'me', chats: ['secret'] }) });
		await late;
		expect((await open('g/a')).fromMemory).toBe(false);
		expect((await open('chats')).fromMemory).toBe(false);
	});

	it('forgets the last person when the server answers for somebody else', async () => {
		await open('g/a');
		answers.chats = { uid: 'other', chats: [] };
		await open('chats');
		expect((await open('g/a')).fromMemory).toBe(false);
	});

	it('a late answer for the last person does not replace the new one', async () => {
		await open('g/a');
		let answer: (response: unknown) => void = () => {};
		fetcher.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const late = open('g/b');
		answers.chats = { uid: 'other', chats: [] };
		await open('chats');
		answer({ ok: true, status: 200, json: async () => ({ uid: 'me', messages: ['secret'] }) });
		await late;
		expect((await open('chats')).fromMemory).toBe(true);
		answers['g/b'] = { uid: 'other', messages: [] };
		expect(await open('g/b')).toMatchObject({ uid: 'other', fromMemory: false });
	});

	it('loads both lists ahead, then five groups, those with news first', async () => {
		answers.chats = { uid: 'me', chats: ['1', '2', '3', '4', '5', '6'].map((id) => chat(id, id === '6' ? 2 : 0)) };
		for (const id of ['1', '2', '3', '4', '5', '6']) answers[`g/${id}`] = { uid: 'me' };
		answers['g/2'] = 500; // One that fails is skipped, not asked forever.
		await screens.loadAhead();
		expect(asked()).toEqual(['chats', 'communities', 'g/6', 'g/1', 'g/2', 'g/3', 'g/4']);
	});

	it('loads nothing ahead when the person saves data', async () => {
		vi.stubGlobal('navigator', { connection: { saveData: true } });
		await screens.loadAhead();
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('changes a remembered screen at once', async () => {
		answers.chats = { uid: 'me', chats: [chat('a', 3)] };
		await open('chats');
		screens.updateScreen('chats', (list) => ({ ...list, chats: list.chats.map((c) => ({ ...c, unread: 0 })) }));
		expect((await open('chats')).chats[0].unread).toBe(0);
	});
});
