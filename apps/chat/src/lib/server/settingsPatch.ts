/** Checks what the settings page sends before it is stored: pushes are decided by it. */
import { NotificationFrequency } from '@freedi/shared-types';
import type { NotificationSettings } from '@freedi/shared-types';

type Fields = Record<string, unknown>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isObject = (value: unknown): value is Fields =>
	typeof value === 'object' && value !== null && !Array.isArray(value);
const isBoolean = (value: unknown): boolean => typeof value === 'boolean';
const isTime = (value: unknown): boolean => typeof value === 'string' && TIME.test(value);

function isTimezone(value: unknown): boolean {
	if (typeof value !== 'string' || !value) return false;
	try {
		new Intl.DateTimeFormat('en', { timeZone: value });

		return true;
	} catch {
		return false;
	}
}

/** The fields the page may change, and what a good value looks like. */
const CHECKS: Record<string, (value: unknown) => boolean> = {
	muted: isBoolean,
	defaultChannels: (v) => isObject(v) && [v.push, v.inApp, v.email].every(isBoolean),
	defaultFrequency: (v) => Object.values(NotificationFrequency).includes(v as NotificationFrequency),
	quietHours: (v) =>
		isObject(v) && isBoolean(v.enabled) && isTime(v.startTime) && isTime(v.endTime) && isTimezone(v.timezone),
};

export type SettingsPatch = Partial<
	Pick<NotificationSettings, 'muted' | 'defaultChannels' | 'defaultFrequency' | 'quietHours'>
>;

export function isSettingsPatch(patch: unknown): patch is SettingsPatch {
	return (
		isObject(patch) &&
		Object.entries(patch).every(([field, value]) => Object.hasOwn(CHECKS, field) && CHECKS[field](value))
	);
}
