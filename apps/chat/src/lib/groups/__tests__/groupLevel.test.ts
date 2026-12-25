import { describe, expect, it } from 'vitest';
import { NotificationFrequency } from '@freedi/shared-types';
import { CHOICE_OF, GROUP_LEVELS, groupLevelOf, isGroupLevel } from '../groupLevel';

const NOW = 1000;

describe('groupLevelOf', () => {
	it('reads back every level as it was saved, whatever the account says', () => {
		for (const level of GROUP_LEVELS) {
			expect(groupLevelOf(CHOICE_OF[level], NOW, NotificationFrequency.NONE)).toBe(level);
			expect(groupLevelOf(CHOICE_OF[level], NOW)).toBe(level);
		}
	});

	it('follows the account when nothing was chosen', () => {
		expect(groupLevelOf({}, NOW)).toBe('all');
		expect(groupLevelOf({}, NOW, NotificationFrequency.DAILY)).toBe('all');
		expect(groupLevelOf({}, NOW, NotificationFrequency.NONE)).toBe('none');
	});

	it('knows a snooze, and a choice made in another app', () => {
		expect(groupLevelOf({ mutedUntil: NOW + 1 }, NOW)).toBe('none');
		expect(groupLevelOf({ mutedUntil: NOW - 1 }, NOW)).toBe('all');
		expect(groupLevelOf({ notificationFrequency: NotificationFrequency.DAILY }, NOW)).toBe('mentions');
		expect(groupLevelOf({ notificationFrequency: NotificationFrequency.NONE }, NOW)).toBe('none');
	});

	it('accepts only its own words', () => {
		expect(isGroupLevel('mentions')).toBe(true);
		for (const bad of ['daily', '', null, undefined, 1]) expect(isGroupLevel(bad)).toBe(false);
	});
});
