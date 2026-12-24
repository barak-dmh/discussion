import { describe, expect, it } from 'vitest';
import { NotificationFrequency } from '@freedi/shared-types';
import { branchFollowState, isBranchChoice } from '../branchFollow';

const NOW = 1_000;
const { INSTANT, DAILY, WEEKLY, NONE } = NotificationFrequency;

describe('branchFollowState', () => {
	it('is instant for whoever takes part and never chose, and none for the rest', () => {
		expect(branchFollowState(undefined, true, NOW)).toBe('instant');
		expect(branchFollowState(undefined, false, NOW)).toBe('none');
	});

	it('shows the choice made for the branch', () => {
		expect(branchFollowState({ notificationFrequency: INSTANT }, false, NOW)).toBe('instant');
		expect(branchFollowState({ notificationFrequency: DAILY }, true, NOW)).toBe('daily');
		expect(branchFollowState({ notificationFrequency: NONE }, true, NOW)).toBe('off');
	});

	it('uses the general frequency only when the branch has none', () => {
		expect(branchFollowState({}, true, NOW, WEEKLY)).toBe('daily');
		expect(branchFollowState({ notificationFrequency: INSTANT }, true, NOW, DAILY)).toBe('instant');
	});

	it('is off while muted, and none after unfollowing', () => {
		expect(branchFollowState({ mutedUntil: NOW + 1 }, true, NOW)).toBe('off');
		expect(branchFollowState({ mutedUntil: NOW - 1 }, true, NOW)).toBe('instant');
		expect(branchFollowState({ getInAppNotification: false }, true, NOW)).toBe('none');
	});
});

describe('isBranchChoice', () => {
	it('accepts only the three choices', () => {
		expect(['instant', 'daily', 'off'].every(isBranchChoice)).toBe(true);
		expect(['none', 'weekly', undefined, null].some(isBranchChoice)).toBe(false);
	});
});
