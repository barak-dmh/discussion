/**
 * How someone hears about replies in one branch. Kept on their subscription to
 * the branch's message, which is where Freedi-app's functions look on the shared
 * projects: Instant sends each reply, Once a day holds push and email for the
 * daily summary (the notice in the app still comes at once), Off sends nothing.
 */
import { NotificationFrequency } from '@freedi/shared-types';
import type { StatementSubscription } from '@freedi/shared-types';

export type BranchChoice = 'instant' | 'daily' | 'off';
/** `none`: not part of the branch and not following it. */
export type BranchFollowState = BranchChoice | 'none';

export const BRANCH_CHOICES: readonly BranchChoice[] = ['instant', 'daily', 'off'];

export function isBranchChoice(value: unknown): value is BranchChoice {
	return BRANCH_CHOICES.includes(value as BranchChoice);
}

export const FREQUENCY_OF: Record<BranchChoice, NotificationFrequency> = {
	instant: NotificationFrequency.INSTANT,
	daily: NotificationFrequency.DAILY,
	off: NotificationFrequency.NONE,
};

type Sub = Pick<StatementSubscription, 'notificationFrequency' | 'getInAppNotification' | 'mutedUntil'>;

/**
 * What the bell shows. Whoever wrote the message or replied hears every reply
 * until they choose otherwise, with or without a subscription of their own.
 * `general` is the frequency of their account, for a branch without its own.
 */
export function branchFollowState(
	sub: Sub | undefined,
	takesPart: boolean,
	now: number,
	general?: NotificationFrequency,
): BranchFollowState {
	if (sub ? sub.getInAppNotification === false : !takesPart) return 'none';
	if ((sub?.mutedUntil ?? 0) > now) return 'off';
	switch (sub?.notificationFrequency ?? general) {
		case NotificationFrequency.NONE:
			return 'off';
		case NotificationFrequency.DAILY:
		case NotificationFrequency.WEEKLY:
			return 'daily';
		default:
			return 'instant';
	}
}
