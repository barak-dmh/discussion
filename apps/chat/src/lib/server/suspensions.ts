/**
 * Who is suspended, and until when. `chatSuspensions/{uid}--{group or community}`
 * is read and written by the server only: Freedi's rules refuse every collection
 * they do not name. It ends by itself, as only its time counts, and leaving the
 * group and joining again does not touch it.
 */
import { error } from '@sveltejs/kit';
import { subscriptionIdOf } from '$lib/groups/model';
import type { Suspended } from '$lib/groups/suspensions';
import { adminDb } from './firebaseAdmin';

const SUSPENSIONS = 'chatSuspensions';

export interface SuspensionRecord extends Suspended {
	uid: string;
	/** The group, or the community for all its groups. */
	placeId: string;
	byUid: string;
	at: number;
}

export const suspensionRef = (uid: string, placeId: string) =>
	adminDb.collection(SUSPENSIONS).doc(subscriptionIdOf(uid, placeId));

const isOver = ({ until }: Suspended) => until <= Date.now();

/** The suspension of this person that counts in any of these places: the one that ends last. */
export async function suspensionOf(uid: string, placeIds: string[]): Promise<Suspended | null> {
	const snaps = await adminDb.getAll(...placeIds.map((id) => suspensionRef(uid, id)));
	const [last] = snaps
		.flatMap((snap) => (snap.exists ? [snap.data() as SuspensionRecord] : []))
		.filter((record) => !isOver(record))
		.sort((a, b) => b.until - a.until);

	return last ? { until: last.until, reason: last.reason } : null;
}

export async function refuseSuspended(uid: string, placeIds: string[]): Promise<void> {
	if (await suspensionOf(uid, placeIds)) throw error(403, 'You are suspended here');
}

/** Everybody who is suspended in one of these places now. */
export async function suspendedIn(placeIds: string[]): Promise<SuspensionRecord[]> {
	const found = await adminDb.collection(SUSPENSIONS).where('placeId', 'in', placeIds).get();

	return found.docs.map((doc) => doc.data() as SuspensionRecord).filter((record) => !isOver(record));
}
