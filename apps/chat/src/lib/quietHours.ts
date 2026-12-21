/** Which time zone someone's quiet hours are in. Shared by the settings page and the push sender. */

/** For people whose zone we don't know. */
export const DEFAULT_TIMEZONE = 'Asia/Jerusalem';

/** The settings page used to store this for everybody, so it says nothing. */
const UNKNOWN = 'UTC';

export function isTimezone(value: unknown): value is string {
	if (typeof value !== 'string' || !value) return false;
	try {
		new Intl.DateTimeFormat('en', { timeZone: value });

		return true;
	} catch {
		return false;
	}
}

export const isKnownZone = (zone: unknown): zone is string => isTimezone(zone) && zone !== UNKNOWN;

/** The zone that really counts for a stored one. */
export const appliedZone = (stored: unknown): string => (isKnownZone(stored) ? stored : DEFAULT_TIMEZONE);

/** This device's zone. A device that really is on UTC gets a name we can tell from the old value. */
export function deviceTimezone(): string {
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	if (zone === UNKNOWN) return 'Etc/UTC';

	return isTimezone(zone) ? zone : DEFAULT_TIMEZONE;
}
