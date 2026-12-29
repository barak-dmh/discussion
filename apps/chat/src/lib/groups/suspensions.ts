/**
 * Suspending a member for a while: they read on, but do not write, react, vote
 * or invite. The server keeps it (`server/suspensions.ts`), never the member's
 * own membership record, which they may change.
 */
import type { NotificationType, Role } from '@freedi/shared-types';
import { mayHide, type HideReason } from './hidden';
import { isAdminRole } from './model';
import { REMOVED_SUFFIX, SUSPENDED_SUFFIX } from './reports';

const HOUR_MS = 60 * 60 * 1000;

/** For how long: what is sent, its length, and its words (translation keys). */
export const SUSPEND_FOR = {
	hour: { ms: HOUR_MS, words: 'An hour' },
	day: { ms: 24 * HOUR_MS, words: '24 hours' },
	week: { ms: 7 * 24 * HOUR_MS, words: '7 days' },
} as const;

export type SuspendFor = keyof typeof SUSPEND_FOR;

export function isSuspendFor(value: unknown): value is SuspendFor {
	return typeof value === 'string' && Object.hasOwn(SUSPEND_FOR, value);
}

/** What a suspended person is told. */
export interface Suspended {
	until: number;
	reason: HideReason;
}

/** What the admins see. `wide`: in the whole community. */
export interface SuspendedMember extends Suspended {
	uid: string;
	wide: boolean;
}

interface Roles {
	group: Role | undefined | null;
	community: Role | undefined | null;
}

/** As with hiding, and nobody suspends a community admin: they are dismissed as admin first. */
export function maySuspend(me: Roles, member: Roles): boolean {
	return mayHide(me, member) && !isAdminRole(member.community);
}

/** The notice is not about a message, and must not look as if it were. */
export const suspensionParent = (placeId: string) => `s_${placeId}`;

export function suspendedNoticeId(uid: string, placeId: string): string {
	return `${uid}_${placeId}${SUSPENDED_SUFFIX}`;
}

/** Changes when I am suspended in or removed from one of these places, or when that is ended. */
export function suspensionNews(notices: NotificationType[], placeIds: string[]): string {
	const parents = placeIds.map(suspensionParent);

	return notices
		.filter((n) => parents.includes(n.parentId) && [SUSPENDED_SUFFIX, REMOVED_SUFFIX].some((end) => n.notificationId.endsWith(end)))
		.map((n) => `${n.notificationId}@${n.createdAt}`)
		.sort()
		.join();
}
