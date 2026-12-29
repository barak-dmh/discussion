/**
 * Keeps slow mode (`$lib/groups/slowMode.ts`). When each person last wrote is in
 * `chatLastMessages/{uid}--{group}`, which only the server reads and writes:
 * Freedi's rules refuse every collection they do not name. Not in the
 * membership record, which a member may change, and not read from the messages,
 * which may be deleted.
 */
import { error, isHttpError } from '@sveltejs/kit';
import type { Transaction } from 'firebase-admin/firestore';
import { subscriptionIdOf } from '$lib/groups/model';
import { waitLeft, type LastMessage } from '$lib/groups/slowMode';
import { adminDb } from './firebaseAdmin';

interface LastMessageRecord {
	uid: string;
	placeId: string;
	at: number;
}

const lastRef = (uid: string, placeId: string) => adminDb.collection('chatLastMessages').doc(subscriptionIdOf(uid, placeId));

export async function lastMessageOf(uid: string, placeId: string): Promise<LastMessage> {
	const record = (await lastRef(uid, placeId).get()).data() as LastMessageRecord | undefined;

	return { at: record?.at ?? null, now: Date.now() };
}

/**
 * Stores a message with `write`, unless it comes too soon after the last one.
 * The check and the message are one transaction on the person's own record: of
 * two sent together, one waits for the other and is then refused.
 * `seconds` is 0 for who does not have to wait. They are remembered too, so that
 * slow mode counts at once when it is turned on.
 */
export async function writeInTurn(
	uid: string,
	placeId: string,
	seconds: number,
	write: (tx: Transaction) => void,
): Promise<number> {
	const ref = lastRef(uid, placeId);

	return adminDb.runTransaction(async (tx) => {
		const last = seconds > 0 ? ((await tx.get(ref)).data() as LastMessageRecord | undefined) : undefined;
		const now = Date.now();
		if (last && waitLeft(last.at, seconds, now) > 0) {
			throw error(429, { message: 'Slow mode is on. Wait before you send again.', lastMessage: { at: last.at, now } });
		}
		write(tx);
		const record: LastMessageRecord = { uid, placeId, at: now };
		tx.set(ref, record);

		return now;
	});
}

/** For the form's answer: what the browser needs for the countdown, when slow mode refused the message. */
export function lastMessageIn(e: unknown): { lastMessage?: LastMessage } {
	return isHttpError(e) && e.body.lastMessage ? { lastMessage: e.body.lastMessage } : {};
}
