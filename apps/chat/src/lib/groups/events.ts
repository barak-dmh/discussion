/**
 * Grey lines in a conversation, such as "Dana changed the group name". They are
 * kept on the group's own document and not as messages: Freedi's functions count
 * every message as unread and send a push for it, and these lines must stay quiet.
 */
import type { Statement } from '@freedi/shared-types';
import { sameDay, type ConversationRow } from './conversation';

export interface RenameEvent {
	id: string;
	kind: 'renamed';
	/** What got the new name. A community's line is shown in its Announcements. */
	target: 'group' | 'community';
	from: string;
	to: string;
	byUid: string;
	byName: string;
	at: number;
}

/** An admin turned slow mode on or off, or changed its time. In seconds, 0 is off. */
export interface SlowModeEvent {
	id: string;
	kind: 'slowMode';
	from: number;
	to: number;
	byUid: string;
	byName: string;
	at: number;
}

export type GroupEvent = RenameEvent | SlowModeEvent;

/** A group's document with its grey lines. The field is this app's own, not in Freedi's types. */
export type WithEvents = Statement & { chatEvents?: GroupEvent[] };

/** The document must not grow forever: only the latest lines are kept. */
export const MAX_EVENTS = 50;
/** A conversation loads at most this many messages. */
const MESSAGE_PAGE = 100;

export function eventsOf(group: Statement): GroupEvent[] {
	return (group as WithEvents).chatEvents ?? [];
}

export function addEvent(events: GroupEvent[], event: GroupEvent): GroupEvent[] {
	return [...events, event].slice(-MAX_EVENTS);
}

export type TimelineItem =
	| { kind: 'message'; id: string; at: number; newDay: boolean; row: ConversationRow }
	| { kind: 'event'; id: string; at: number; newDay: boolean; event: GroupEvent };

/** Messages and grey lines in one list, oldest first, with the date chips in the right places. */
export function timeline(rows: ConversationRow[], events: GroupEvent[]): TimelineItem[] {
	// With a full page of messages there are older ones that are not loaded:
	// a line from that time would stand in the wrong place.
	const since = rows.length >= MESSAGE_PAGE ? rows[0].message.createdAt : 0;
	const waiting = events.filter((e) => e.at >= since).sort((a, b) => a.at - b.at);
	const items: TimelineItem[] = [];
	const isNewDay = (at: number) => items.length === 0 || !sameDay(items[items.length - 1].at, at);
	const pushEvent = (event: GroupEvent) =>
		items.push({ kind: 'event', id: event.id, at: event.at, newDay: isNewDay(event.at), event });

	for (const row of rows) {
		const at = row.message.createdAt;
		while (waiting.length > 0 && waiting[0].at < at) pushEvent(waiting.shift() as GroupEvent);
		const afterEvent = items[items.length - 1]?.kind === 'event';
		items.push({
			kind: 'message',
			id: row.message.statementId,
			at,
			newDay: isNewDay(at),
			// A line in between ends the run: the sender's name is shown again.
			row: afterEvent ? { ...row, firstInRun: true } : row,
		});
	}
	waiting.forEach(pushEvent);

	return items;
}

/** Keeps a name in its own direction inside a sentence in another one (Hebrew and English). */
// A `$` is doubled because the translation puts the name in with `replace`, where it is special.
const isolate = (name: string): string => `\u2068${name.replaceAll('$', '$$$$')}\u2069`;

function slowModeText({ from, to }: SlowModeEvent, mine: boolean): string {
	if (to === 0) return mine ? 'You turned off slow mode' : '{{name}} turned off slow mode';
	if (from === 0) {
		return mine
			? 'You turned on slow mode: one message every {{time}}'
			: '{{name}} turned on slow mode: one message every {{time}}';
	}

	return mine
		? 'You changed slow mode: one message every {{time}}'
		: '{{name}} changed slow mode: one message every {{time}}';
}

/** The translation key and its parts for one line. `timeWords` says a number of seconds in the reader's language. */
export function eventText(
	event: GroupEvent,
	myUid: string,
	timeWords: (seconds: number) => string,
): { key: string; params: Record<string, string> } {
	const mine = event.byUid === myUid;
	if (event.kind === 'slowMode') {
		return { key: slowModeText(event, mine), params: { name: isolate(event.byName), time: timeWords(event.to) } };
	}
	const params = { name: isolate(event.byName), from: isolate(event.from), to: isolate(event.to) };
	if (event.target === 'community') {
		return {
			key: mine
				? 'You changed the community name from "{{from}}" to "{{to}}"'
				: '{{name}} changed the community name from "{{from}}" to "{{to}}"',
			params,
		};
	}

	return {
		key: mine
			? 'You changed the group name from "{{from}}" to "{{to}}"'
			: '{{name}} changed the group name from "{{from}}" to "{{to}}"',
		params,
	};
}
