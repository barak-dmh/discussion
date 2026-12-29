/**
 * Removing a member for good: they do not read, write or join again until an
 * admin undoes it. Their membership gets Freedi's role `banned`, and the server
 * keeps its own record (`server/removals.ts`).
 */
import type { HideReason } from './hidden';
import { suspensionParent } from './suspensions';
import { REMOVED_SUFFIX } from './reports';

/** What a removed person is told. The reason is missing when something else than this app banned them. */
export interface Removed {
	reason: HideReason | null;
	/** From the whole community. */
	wide: boolean;
}

/** What the admins see. */
export interface RemovedMember {
	uid: string;
	name: string;
	reason: HideReason;
	at: number;
	wide: boolean;
	/** Whether the admin who asks may undo it. */
	mayUndo: boolean;
}

/** As with a suspension, the notice is about a place and not a message. */
export const removalParent = suspensionParent;

export function removedNoticeId(uid: string, placeId: string): string {
	return `${uid}_${placeId}${REMOVED_SUFFIX}`;
}
