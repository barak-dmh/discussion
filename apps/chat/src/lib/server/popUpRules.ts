/**
 * Which pop-ups a person wants inside the open app: the account's own switch,
 * and the groups and questions they quieted. The app asks once and keeps the
 * answer for a while (`$lib/popUpRules`), instead of asking for every message.
 */
import { Collections, NotificationFrequency, createDefaultNotificationSettings } from '@freedi/shared-types';
import type { NotificationSettings, StatementSubscription } from '@freedi/shared-types';
import { adminDb } from './firebaseAdmin';

export interface PopUpRules {
	/** The account allows pop-ups inside the app. */
	inApp: boolean;
	/** Groups and questions that should not pop up. */
	quiet: string[];
}

type Subscription = Pick<
	StatementSubscription,
	'notificationFrequency' | 'mutedUntil' | 'getInAppNotification'
>;

/**
 * The same choices the server's push respects (`pushAllowed`), except quiet
 * hours: those are for a phone lying aside, and here the person is using the app.
 */
export function quietSubscription(settings: NotificationSettings, sub: Subscription, now: number): boolean {
	if ((sub.mutedUntil ?? 0) > now || sub.getInAppNotification === false) return true;
	const own = sub.notificationFrequency;

	return own ? own !== NotificationFrequency.INSTANT : settings.defaultFrequency === NotificationFrequency.NONE;
}

export function accountAllowsInApp(settings: NotificationSettings): boolean {
	return !settings.muted && settings.defaultChannels?.inApp !== false;
}

export async function popUpRulesOf(uid: string): Promise<PopUpRules> {
	const now = Date.now();
	const [settingsSnap, subs] = await Promise.all([
		adminDb.collection(Collections.notificationSettings).doc(uid).get(),
		adminDb.collection(Collections.statementsSubscribe).where('userId', '==', uid).get(),
	]);
	const settings = settingsSnap.exists
		? (settingsSnap.data() as NotificationSettings)
		: createDefaultNotificationSettings(uid, now, 'UTC');
	const quiet = subs.docs
		.map((d) => d.data() as StatementSubscription)
		.filter((sub) => quietSubscription(settings, sub, now))
		.map((sub) => sub.statementId);

	return { inApp: accountAllowsInApp(settings), quiet };
}
