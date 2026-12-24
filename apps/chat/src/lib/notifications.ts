/**
 * In-app notification live listener + mark-read client. `onMount`-only: lazily
 * imports `firebase/firestore` and opens an authenticated `onSnapshot` on the
 * user's own `inAppNotifications` (rules allow reading your own). Patches the
 * store on added/modified/removed. Mirrors `realtime.ts`.
 *
 * Reads are live and client-side; WRITES (mark read) go through `/api/notifications`
 * (admin SDK) to keep chat's "all writes server-side" invariant.
 */
import { Collections, type NotificationType } from '@freedi/shared-types';
import { refreshBadge } from './badge';
import { firestoreAuthed } from './firebaseClient';
import { onForegroundMessage } from './push';
import {
	removeNotifications,
	setNotifications,
	upsertNotifications,
	markReadLocally,
	markAllReadLocally,
	unreadIds,
} from './stores/notifications';

/** How many recent notifications to keep live (matches the server list limit). */
const LIMIT = 50;

/** Older unread ones are kept too, so that the bell counts them all; its number stops at 99+. */
const UNREAD_LIMIT = 200;

/** Unread notices written after `since`, oldest first, so the newest toast stays. */
export function newNotices(changed: NotificationType[], since: number): NotificationType[] {
	return changed.filter((n) => n.createdAt > since && !n.read).sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Start listening to the signed-in user's notifications. Optionally seed the
 * store first (SSR first paint) so the bell badge is correct before the snapshot
 * resolves. `onNew` gets each unread notice that arrives from now on, from
 * any of the apps (the bell lists them all, and their push used to pop up).
 * Returns an unsubscribe.
 */
export function subscribeToNotifications(
	uid: string,
	seed?: NotificationType[],
	onNew?: (notice: NotificationType) => void,
): () => void {
	if (seed && seed.length) setNotifications(seed);

	let stops: (() => void)[] = [];
	let cancelled = false;

	(async () => {
		try {
			const { db } = await firestoreAuthed();
			const { collection, query, where, orderBy, limit, onSnapshot } = await import(
				'firebase/firestore'
			);
			const q = query(
				collection(db, Collections.inAppNotifications),
				where('userId', '==', uid),
				orderBy('createdAt', 'desc'),
				limit(LIMIT),
			);

			// What was there already is not new, nor is an older one that moves up into the list.
			// The baseline comes from the server: offline, the first answer is the
			// cache, maybe empty, and then every notice the server holds would look new.
			let newest: number | null = null;
			// Which notices each of the two listeners holds: one that leaves the first
			// list may still be in the other.
			const recent = new Set<string>();
			const unread = new Set<string>();
			const stopRecent = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
				const changed: NotificationType[] = [];
				const removed: string[] = [];
				for (const change of snap.docChanges()) {
					const data = change.doc.data() as NotificationType;
					if (change.type === 'removed') {
						recent.delete(data.notificationId);
						if (!unread.has(data.notificationId)) removed.push(data.notificationId);
					} else {
						recent.add(data.notificationId);
						changed.push(data);
					}
				}
				upsertNotifications(changed);
				removeNotifications(removed);
				if (snap.metadata.fromCache && newest === null) return;
				const before = newest;
				newest = Math.max(before ?? 0, ...snap.docs.map((d) => (d.data() as NotificationType).createdAt));
				if (before === null) return;
				for (const n of newNotices(changed, before)) onNew?.(n);
			});

			const unreadQuery = query(
				collection(db, Collections.inAppNotifications),
				where('userId', '==', uid),
				where('read', '==', false),
				limit(UNREAD_LIMIT),
			);
			const stopUnread = onSnapshot(
				unreadQuery,
				(snap) => {
					const changed: NotificationType[] = [];
					const removed: string[] = [];
					for (const change of snap.docChanges()) {
						const data = change.doc.data() as NotificationType;
						if (change.type === 'removed') {
							unread.delete(data.notificationId);
							if (!recent.has(data.notificationId)) removed.push(data.notificationId);
						} else {
							unread.add(data.notificationId);
							changed.push(data);
						}
					}
					upsertNotifications(changed);
					removeNotifications(removed);
				},
				(e) => console.error('[chat] unread notices listener failed:', e.message),
			);

			stops = [stopRecent, stopUnread];
			if (cancelled) stops.forEach((stop) => stop());
		} catch (e) {
			console.error('[chat] notifications subscribe failed:', e instanceof Error ? e.message : e);
		}
	})();

	return () => {
		cancelled = true;
		stops.forEach((stop) => stop());
	};
}

/**
 * Pushes that arrive while the app is open: the system shows nothing. The toast
 * comes from the live data (`NotificationListener.svelte`), with or without
 * push, so only the counters are refreshed here. Returns an unsubscribe.
 */
export function listenForPush(): Promise<() => void> {
	return onForegroundMessage(() => void refreshBadge());
}

async function postNotifications(body: Record<string, unknown>): Promise<boolean> {
	try {
		const res = await fetch('/api/notifications', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		});

		return res.ok;
	} catch {
		return false;
	}
}

/** Mark specific notifications read (optimistic, then server-confirmed). */
export async function markNotificationsRead(ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	markReadLocally(ids);
	await postNotifications({ action: 'markRead', ids });
}

/** Mark every notification read (optimistic, then server-confirmed). */
export async function markAllNotificationsRead(): Promise<void> {
	const ids = unreadIds();
	if (ids.length === 0) return;
	markAllReadLocally();
	await postNotifications({ action: 'markAllRead' });
}
