/**
 * Slow mode: in a heated group, everybody waits a while between their messages.
 * An admin sets it. The server keeps it (`server/slowMode.ts`); the screens only
 * show the wait. Spec: docs/prd/13-slow-mode.md.
 *
 * The team has not decided four things yet. Each can be changed in one place:
 *   - whether admins wait too: `waitsInSlowMode`
 *   - one wait for the group and its branches, or one for each branch: `slowModePlace`
 *   - the times to choose from: `SLOW_MODE_SECONDS`
 *   - whether the grey line names the admin: `eventText` in `events.ts`
 */
import type { Role, Statement } from '@freedi/shared-types';
import { isAdminRole, isAnnouncements } from './model';

/** The times an admin may choose, besides off (0). */
export const SLOW_MODE_SECONDS: readonly number[] = [10, 30, 60, 300, 900];

export function isSlowModeSeconds(value: number): boolean {
	return value === 0 || SLOW_MODE_SECONDS.includes(value);
}

/** A group's document with its slow mode, in seconds. The field is this app's own, not in Freedi's types. */
export type WithSlowMode = Statement & { chatSlowMode?: number };

/** Seconds between messages, or 0 when it is off. Only admins write in Announcements, so it has none. */
export function slowModeOf(group: Statement): number {
	return isAnnouncements(group) ? 0 : ((group as WithSlowMode).chatSlowMode ?? 0);
}

/** Admins do not wait: they must answer quickly when a discussion is stormy. */
export function waitsInSlowMode(roleAtGroup: Role | undefined | null, roleAtCommunity: Role | undefined | null): boolean {
	return !isAdminRole(roleAtGroup) && !isAdminRole(roleAtCommunity);
}

/**
 * Where a person's last message is remembered. The group and its branches share
 * one wait, or people would get around it through the branches. To count each
 * branch alone, take `branchId` too and return `branchId ?? groupId`.
 */
export function slowModePlace({ groupId }: { groupId: string; branchId?: string }): string {
	return groupId;
}

/** What the server tells a browser: when this person wrote last, and what time it is, both by its own clock. */
export interface LastMessage {
	at: number | null;
	now: number;
}

/** Milliseconds until the next message may be sent. */
export function waitLeft(lastAt: number | null, seconds: number, now: number): number {
	if (lastAt === null) return 0;

	// Never more than the whole wait: two servers' clocks may differ a little.
	return Math.min(seconds * 1000, Math.max(0, lastAt + seconds * 1000 - now));
}

/** "0:09", "14:59". Rounded up, so that it never says 0:00 while there is still a wait. */
export function countdown(ms: number): string {
	const seconds = Math.ceil(ms / 1000);

	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "30 seconds", "5 minutes", in the reader's language. */
export function howLong(seconds: number, lang: string, t: (key: string) => string): string {
	// Many languages say "every minute", without the number.
	if (seconds === 60) return t('1 minute');
	const [value, unit] = seconds % 60 === 0 ? [seconds / 60, 'minute'] : [seconds, 'second'];

	return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'long' }).format(value);
}
