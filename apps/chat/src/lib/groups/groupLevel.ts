/**
 * What a person hears about from one group. Kept on their subscription to it.
 * Freedi-app's functions only know `notificationFrequency`, and send nothing for
 * `none`; the chat sends the tags itself, and `notifyOnMentions` lets them through.
 */
import { NotificationFrequency } from '@freedi/shared-types';
import type { StatementSubscription } from '@freedi/shared-types';

export type GroupLevel = 'all' | 'mentions' | 'none';

export const GROUP_LEVELS: readonly GroupLevel[] = ['all', 'mentions', 'none'];

export function isGroupLevel(value: unknown): value is GroupLevel {
	return GROUP_LEVELS.includes(value as GroupLevel);
}

type Choice = Pick<StatementSubscription, 'notificationFrequency' | 'notifyOnMentions'>;

export const CHOICE_OF: Record<GroupLevel, Required<Choice>> = {
	all: { notificationFrequency: NotificationFrequency.INSTANT, notifyOnMentions: true },
	mentions: { notificationFrequency: NotificationFrequency.NONE, notifyOnMentions: true },
	none: { notificationFrequency: NotificationFrequency.NONE, notifyOnMentions: false },
};

/** `general` is the frequency of their account, for a group without a choice of its own. */
export function groupLevelOf(
	sub: Choice & Pick<StatementSubscription, 'mutedUntil'>,
	now: number,
	general?: NotificationFrequency,
): GroupLevel {
	if ((sub.mutedUntil ?? 0) > now) return 'none';
	const own = sub.notificationFrequency;
	if (!own) return general === NotificationFrequency.NONE ? 'none' : 'all';
	if (own === NotificationFrequency.INSTANT) return 'all';
	// Daily and weekly, chosen in another Freedi app, hold the messages back but not the tags.
	if (own !== NotificationFrequency.NONE) return 'mentions';

	return sub.notifyOnMentions ? 'mentions' : 'none';
}
