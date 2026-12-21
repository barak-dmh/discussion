/**
 * Whether a person should get a push for a group message right now, by the
 * choices they made on the notification settings page and on the group.
 */
import { NotificationFrequency } from '@freedi/shared-types';
import type { NotificationSettings, QuietHours, StatementSubscription } from '@freedi/shared-types';

/** Minutes since midnight, 'HH:mm' → number; NaN when the text is not a time. */
function minutesOf(time: string): number {
	const [h, m] = time.split(':').map(Number);

	return h * 60 + m;
}

/** The wall-clock minute of `now` in `timezone` (UTC when the zone is unknown). */
function localMinute(now: number, timezone: string): number {
	const format = (timeZone: string) =>
		new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
			now,
		);
	let text: string;
	try {
		text = format(timezone);
	} catch {
		text = format('UTC');
	}

	return minutesOf(text);
}

export function inQuietHours(quiet: QuietHours | undefined, now: number): boolean {
	if (!quiet?.enabled) return false;
	const start = minutesOf(quiet.startTime);
	const end = minutesOf(quiet.endTime);
	if (Number.isNaN(start) || Number.isNaN(end) || start === end) return false;
	const minute = localMinute(now, quiet.timezone);

	// 21:00–08:00 runs over midnight; 13:00–15:00 does not.
	return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

/**
 * `settings` is undefined when the person never saved the settings page: then
 * nothing was switched off, and they get the push.
 */
export function pushAllowed(
	settings: NotificationSettings | undefined,
	subscription: Pick<StatementSubscription, 'notificationFrequency' | 'mutedUntil'>,
	now: number,
): boolean {
	if ((subscription.mutedUntil ?? 0) > now) return false;
	const frequency = subscription.notificationFrequency ?? settings?.defaultFrequency;
	// Daily and weekly mean a digest instead of a push; none means nothing.
	if (frequency && frequency !== NotificationFrequency.INSTANT) return false;
	if (!settings) return true;
	if (settings.muted || settings.defaultChannels?.push === false) return false;

	return !inQuietHours(settings.quietHours, now);
}
