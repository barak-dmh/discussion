/**
 * Whether a person should get a push for a group message right now, by the
 * choices they made on the notification settings page and on the group.
 */
import { NotificationFrequency, createDefaultNotificationSettings } from '@freedi/shared-types';
import type { NotificationSettings, QuietHours, StatementSubscription } from '@freedi/shared-types';
import { DEFAULT_TIMEZONE, appliedZone } from '$lib/quietHours';

/** Minutes since midnight, 'HH:mm' → number; NaN when it is not a time. */
function minutesOf(time: unknown): number {
	const [, h, m] = /^(\d\d):(\d\d)$/.exec(String(time)) ?? [];

	return Number(h) * 60 + Number(m);
}

/** The wall-clock minute of `now` in someone's zone (our default when theirs is unknown). */
function localMinute(now: number, zone: unknown): number {
	const format = new Intl.DateTimeFormat('en-GB', {
		timeZone: appliedZone(zone),
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	});

	return minutesOf(format.format(now));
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
 * `saved` is undefined when the person never saved the settings page: then the
 * defaults that the page shows them apply, quiet hours included.
 */
export function pushAllowed(
	saved: NotificationSettings | undefined,
	subscription: Pick<StatementSubscription, 'userId' | 'notificationFrequency' | 'mutedUntil'>,
	now: number,
): boolean {
	if ((subscription.mutedUntil ?? 0) > now) return false;
	const settings = saved ?? createDefaultNotificationSettings(subscription.userId, now, DEFAULT_TIMEZONE);
	const own = subscription.notificationFrequency;
	// A choice made for this group counts as it is. The general daily and weekly
	// do not stop the push: no digest has group messages, so they would get nothing.
	if (own ? own !== NotificationFrequency.INSTANT : settings.defaultFrequency === NotificationFrequency.NONE) {
		return false;
	}
	if (settings.muted || settings.defaultChannels?.push === false) return false;

	return !inQuietHours(settings.quietHours, now);
}

/**
 * Whether a person hears that they were tagged in a group: unless they silenced
 * everything, or this group without letting tags through (`$lib/groups/groupLevel`).
 */
export function mentionReaches(
	saved: NotificationSettings | undefined,
	subscription: Pick<StatementSubscription, 'notificationFrequency' | 'notifyOnMentions' | 'mutedUntil'>,
	now: number,
): boolean {
	if (saved?.muted || (subscription.mutedUntil ?? 0) > now) return false;

	const own = subscription.notificationFrequency;
	if (own === NotificationFrequency.NONE) return subscription.notifyOnMentions === true;

	return (own ?? saved?.defaultFrequency) !== NotificationFrequency.NONE;
}
