import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetPopUpRules, mayPopUp, popUpRules } from '../popUpRules';

function answer(body: unknown, ok = true) {
	const fetchMock = vi.fn(async () => ({ ok, json: async () => body }));
	vi.stubGlobal('fetch', fetchMock);

	return fetchMock;
}

afterEach(() => {
	forgetPopUpRules();
	vi.unstubAllGlobals();
});

describe('popUpRules', () => {
	it('asks the server once for many messages', async () => {
		const fetchMock = answer({ inApp: true, quiet: ['g2'] });
		expect(await mayPopUp('g1')).toBe(true);
		expect(await mayPopUp('g2')).toBe(false);
		expect(await mayPopUp('g1')).toBe(true);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('asks again after a minute or when forgotten', async () => {
		const fetchMock = answer({ inApp: true, quiet: [] });
		await popUpRules(0);
		await popUpRules(30_000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		await popUpRules(61_000);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		forgetPopUpRules();
		await popUpRules(62_000);
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	it('stops every pop-up when the account turned them off', async () => {
		answer({ inApp: false, quiet: [] });
		expect(await mayPopUp('g1')).toBe(false);
	});

	it('pops up when the server cannot answer, and asks again next time', async () => {
		const fetchMock = answer({}, false);
		expect(await mayPopUp('g1')).toBe(true);
		await mayPopUp('g1');
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
