import { describe, expect, it } from 'vitest';
import { isSettingsPatch } from '../settingsPatch';

const quietHours = { enabled: true, startTime: '21:00', endTime: '08:00', timezone: 'Asia/Jerusalem' };

describe('isSettingsPatch', () => {
	it('accepts what the settings page sends', () => {
		const patch = {
			muted: false,
			defaultChannels: { push: true, inApp: true, email: false },
			defaultFrequency: 'instant',
			quietHours,
		};
		expect(isSettingsPatch(patch)).toBe(true);
		expect(isSettingsPatch({ muted: true })).toBe(true);
	});

	it.each([
		['times that are not text', { quietHours: { ...quietHours, startTime: 5 } }],
		['an empty time', { quietHours: { ...quietHours, endTime: '' } }],
		['an impossible time', { quietHours: { ...quietHours, endTime: '24:00' } }],
		['an unknown time zone', { quietHours: { ...quietHours, timezone: 'Mars/Base' } }],
		['an unknown frequency', { defaultFrequency: 'hourly' }],
		['a missing channel', { defaultChannels: { push: true } }],
		['a field that is not a setting', { userId: 'someone-else' }],
		['a built-in name', { toString: 1 }],
		['a list', []],
		['nothing', null],
	])('refuses %s', (_, patch) => {
		expect(isSettingsPatch(patch)).toBe(false);
	});
});
