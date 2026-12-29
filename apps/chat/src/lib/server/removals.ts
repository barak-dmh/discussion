/**
 * Who was removed for good. `chatRemovals/{uid}--{group or community}` is read
 * and written by the server only, as `chatSuspensions` is. What keeps the person
 * out is the role `banned` in their membership, which Freedi's rules know too.
 * This record says why and what to give back, and it refuses them at the door
 * also when that membership is gone.
 */
import { error } from '@sveltejs/kit';
import { Role } from '@freedi/shared-types';
import type { HideReason } from '$lib/groups/hidden';
import { isAdminRole, subscriptionIdOf } from '$lib/groups/model';
import type { Removed } from '$lib/groups/removals';
import { adminDb } from './firebaseAdmin';

const REMOVALS = 'chatRemovals';

/** A membership as it was, for undoing. */
export interface KeptMembership {
	/** Of the document in `statementsSubscribe`. */
	id: string;
	/** Null: there was none. */
	role: Role | null;
	/** The notifications that were on. */
	on: string[];
}

export interface RemovalRecord {
	uid: string;
	name: string;
	/** The group, or the community for all its groups. */
	placeId: string;
	reason: HideReason;
	byUid: string;
	at: number;
	before: KeptMembership[];
}

export const removalRef = (uid: string, placeId: string) =>
	adminDb.collection(REMOVALS).doc(subscriptionIdOf(uid, placeId));

/** Undoing makes them again what they were: an admin only comes back through the community's admins. */
export const wasAdmin = (record: RemovalRecord): boolean => record.before.some(({ role }) => isAdminRole(role));

/** Why someone with these roles is kept out of a group or its community, or null. */
export async function removedFrom(
	uid: string,
	places: { id: string; role: Role | null; wide: boolean }[],
): Promise<Removed | null> {
	// The community first: it is the wider one.
	const place = places.filter(({ role }) => role === Role.banned).sort((a, b) => Number(b.wide) - Number(a.wide))[0];
	if (!place) return null;
	const record = (await removalRef(uid, place.id).get()).data() as RemovalRecord | undefined;

	return { reason: record?.reason ?? null, wide: place.wide };
}

export async function refuseRemoved(uid: string, placeIds: string[]): Promise<void> {
	const snaps = await adminDb.getAll(...placeIds.map((id) => removalRef(uid, id)));
	if (snaps.some((snap) => snap.exists)) throw error(403, 'You cannot join this group');
}

/** Everybody who was removed from one of these places. */
export async function removalsIn(placeIds: string[]): Promise<RemovalRecord[]> {
	const found = await adminDb.collection(REMOVALS).where('placeId', 'in', placeIds).get();

	return found.docs.map((doc) => doc.data() as RemovalRecord);
}
