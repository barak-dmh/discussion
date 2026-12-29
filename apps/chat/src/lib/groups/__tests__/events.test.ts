import { describe, expect, it } from 'vitest';
import type { Statement } from '@freedi/shared-types';
import { layoutConversation } from '../conversation';
import { MAX_EVENTS, addEvent, eventText, timeline, type GroupEvent, type RenameEvent, type SlowModeEvent } from '../events';

const NOON = new Date(2026, 11, 6, 12, 0, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60_000;

const event = (id: string, at: number, extra: Partial<RenameEvent> = {}): RenameEvent => ({
	id,
	kind: 'renamed',
	target: 'group',
	from: 'Old',
	to: 'New',
	byUid: 'dana',
	byName: 'Dana',
	at,
	...extra,
});
const rowsOf = (...times: number[]) =>
	layoutConversation(times.map((at, i) => ({ statementId: `m${i}`, creatorId: 'noa', createdAt: at }) as Statement), 'me');

describe('timeline', () => {
	it('puts each line between the messages around it, and starts a new run after it', () => {
		const items = timeline(rowsOf(NOON, NOON + 2 * MINUTE), [event('e', NOON + MINUTE)]);
		expect(items.map((i) => i.id)).toEqual(['m0', 'e', 'm1']);
		expect(items[2]).toMatchObject({ row: { firstInRun: true } });
	});

	it('shows one date chip a day, also when the day begins with a line', () => {
		const items = timeline(rowsOf(NOON, NOON + DAY + MINUTE), [event('e', NOON + DAY)]);
		expect(items.map((i) => [i.id, i.newDay])).toEqual([
			['m0', true],
			['e', true],
			['m1', false],
		]);
	});

	it('works without messages', () => {
		expect(timeline([], [event('b', 2), event('a', 1)]).map((i) => i.id)).toEqual(['a', 'b']);
	});

	it('hides lines older than a full page of messages', () => {
		const rows = rowsOf(...Array.from({ length: 100 }, (_, i) => NOON + i));
		const items = timeline(rows, [event('old', NOON - 1), event('new', NOON + 200)]);
		expect(items).toHaveLength(101);
		expect(items.at(-1)?.id).toBe('new');
	});
});

describe('addEvent', () => {
	it('keeps only the latest lines', () => {
		let events: GroupEvent[] = [];
		for (let i = 0; i < MAX_EVENTS + 3; i++) events = addEvent(events, event(String(i), i));
		expect(events).toHaveLength(MAX_EVENTS);
		expect(events[0].id).toBe('3');
	});
});

describe('eventText', () => {
	it('says "You" to whoever did it, and names the community', () => {
		expect(eventText(event('e', 1), 'dana', String).key).toMatch(/^You changed the group name/);
		expect(eventText(event('e', 1, { target: 'community' }), 'me', String).key).toMatch(/^\{\{name\}\} changed the community/);
	});

	it('says who turned slow mode on, changed it or turned it off', () => {
		const slow = (from: number, to: number): SlowModeEvent => ({ id: 's', kind: 'slowMode', from, to, byUid: 'dana', byName: 'Dana', at: 1 });
		const words = (seconds: number) => `${seconds} seconds`;
		expect(eventText(slow(0, 30), 'me', words)).toEqual({
			key: '{{name}} turned on slow mode: one message every {{time}}',
			params: { name: '\u2068Dana\u2069', time: '30 seconds' },
		});
		expect(eventText(slow(30, 60), 'me', words).key).toMatch(/^\{\{name\}\} changed slow mode/);
		expect(eventText(slow(30, 0), 'dana', words).key).toBe('You turned off slow mode');
	});
});
