import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@freedi/shared-types';
import { localDictionaries } from '$lib/i18n-local';
import { putBack } from '../pending';
import { countdown, howLong, isSlowModeSeconds, slowModeOf, waitLeft, waitsInSlowMode } from '../slowMode';
import { SlowModeWait } from '../slowModeWait.svelte';

const NOW = 1_000_000;
const same = (key: string) => key;

describe('slow mode', () => {
	it('takes only the times it offers, and off', () => {
		for (const seconds of [0, 10, 30, 60, 300, 900]) expect(isSlowModeSeconds(seconds)).toBe(true);
		for (const seconds of [1, -10, 10.5, NaN, Infinity]) expect(isSlowModeSeconds(seconds)).toBe(false);
	});

	it('is off without a setting, and always in Announcements', () => {
		const group = (statementId: string, chatSlowMode?: number) => ({ statementId, parentId: 'c', chatSlowMode }) as never;
		expect(slowModeOf(group('g'))).toBe(0);
		expect(slowModeOf(group('g', 30))).toBe(30);
		expect(slowModeOf(group('c--announcements', 30))).toBe(0);
	});

	it('lets the admins of the group and of the community write without waiting', () => {
		expect(waitsInSlowMode(Role.member, Role.member)).toBe(true);
		expect(waitsInSlowMode(Role.admin, Role.member)).toBe(false);
		expect(waitsInSlowMode(null, Role.admin)).toBe(false);
	});

	it('counts from the last message, and never more than the whole wait', () => {
		expect(waitLeft(null, 30, NOW)).toBe(0);
		expect(waitLeft(NOW - 10_000, 30, NOW)).toBe(20_000);
		expect(waitLeft(NOW - 30_000, 30, NOW)).toBe(0);
		expect(waitLeft(NOW + 5_000, 30, NOW)).toBe(30_000);
		expect(waitLeft(NOW, 0, NOW)).toBe(0);
	});

	it('is written in words and as a countdown', () => {
		expect([900_000, 59_001, 8_001, 1].map(countdown)).toEqual(['15:00', '1:00', '0:09', '0:01']);
		expect([10, 60, 300].map((s) => howLong(s, 'en', same))).toEqual(['10 seconds', '1 minute', '5 minutes']);
		expect(howLong(30, 'he', same)).toBe('30 שניות');
	});

	it('is translated in every language', () => {
		const of = (dict: object) => Object.keys(dict).filter((key) => /slow mode|1 minute|Admins do not wait|send a message again/i.test(key)).sort();
		const all = Object.values(localDictionaries).map((dict) => of(dict ?? {}));
		expect(all).toHaveLength(6);
		for (const keys of all) expect(keys).toEqual(all[0]);
		expect(all[0]).toHaveLength(14);
	});
});

describe('my wait', () => {
	let seconds = 30;
	beforeEach(() => {
		vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
		seconds = 30;
	});
	afterEach(() => vi.useRealTimers());

	it('runs by the time that passed on the server, whatever my clock says', () => {
		const wait = new SlowModeWait(() => seconds);
		wait.open('g', { at: 5_000, now: 15_000 });
		expect(wait.left).toBe(20_000);
		vi.setSystemTime(NOW + 20_000);
		wait.tick();
		expect(wait.left).toBe(0);
	});

	it('starts again from what the server answers, also when it refused', () => {
		const wait = new SlowModeWait(() => seconds);
		wait.open('g', { at: null, now: 1 });
		expect(wait.left).toBe(0);
		wait.answered({ type: 'success', status: 200, data: { lastMessage: { at: 100, now: 100 } } });
		expect(wait.left).toBe(30_000);
		wait.answered({ type: 'failure', status: 429, data: { lastMessage: { at: 100, now: 10_100 } } });
		expect(wait.left).toBe(20_000);
	});

	it('is not brought back by an older answer, nor taken to another group', () => {
		const wait = new SlowModeWait(() => seconds);
		wait.open('g', { at: 100, now: 200 });
		wait.open('g', { at: null, now: 150 });
		wait.open('g');
		expect(wait.left).toBe(29_900);
		wait.open('g2');
		expect(wait.left).toBe(0);
	});
});

describe('a message that was not sent', () => {
	it('is back in the box, before what I typed since', () => {
		expect(putBack('Hello', '')).toBe('Hello');
		expect(putBack('Hello', 'and more')).toBe('Hello\nand more');
	});
});
