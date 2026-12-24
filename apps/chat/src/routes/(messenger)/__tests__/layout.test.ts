import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadScreen = vi.fn();
vi.mock('$lib/screens', () => ({ SCREEN: 'chat:screen', loadScreen: (...a: unknown[]) => loadScreen(...a) }));

import { load } from '../+layout';

const run = (user: object | null = { uid: 'me' }) => {
	const depends = vi.fn();
	const event = {
		fetch: vi.fn(),
		url: new URL('http://x/g/a'),
		depends,
		parent: async () => ({ user }),
		untrack: <T>(fn: () => T) => fn(),
	};

	return { depends, result: load(event as unknown as Parameters<typeof load>[0]) };
};
const window = (wide: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: wide }));

describe('(messenger) layout load', () => {
	beforeEach(() => {
		loadScreen.mockReset().mockImplementation(async (key: string) =>
			key === 'chats' ? { uid: 'me', chats: [1] } : { uid: 'me', communities: [2] },
		);
	});

	it('on a narrow window loads nothing but still depends on the screen key', async () => {
		window(false);
		const { depends, result } = run();

		expect(await result).toEqual({ side: null });
		expect(loadScreen).not.toHaveBeenCalled();
		// Without this, widening the window could never reload the side lists.
		expect(depends).toHaveBeenCalledWith('chat:screen');
	});

	it('on a wide window loads both lists', async () => {
		window(true);

		expect(await run().result).toEqual({ side: { uid: 'me', chats: [1], communities: [2] } });
	});

	it('loads nothing for someone signed out', async () => {
		window(true);

		expect(await run(null).result).toEqual({ side: null });
		expect(loadScreen).not.toHaveBeenCalled();
	});
});
