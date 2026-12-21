/**
 * My unread group messages: the number on the Chats tab and on the installed
 * app's icon. The server owns the count. While the app is closed, the push
 * service worker (`static/firebase-messaging-sw.js`) updates the icon.
 *
 * Browsers without the Badging API (Chrome on Android shows its own dot) only
 * get the number inside the app.
 */
import { writable } from 'svelte/store';

export const unreadTotal = writable(0);

export const isBadgeSupported = (): boolean =>
	typeof navigator !== 'undefined' && 'setAppBadge' in navigator;

let latest = 0;

async function show(unread: number): Promise<void> {
	unreadTotal.set(unread);
	if (!isBadgeSupported()) return;
	await (unread > 0 ? navigator.setAppBadge(unread) : navigator.clearAppBadge());
}

/**
 * Ask the server for my unread total and show it. Keeps the old number when
 * offline. Returns the groups that were counted, or null without an answer.
 */
export async function refreshBadge(): Promise<string[] | null> {
	const request = ++latest;
	try {
		const res = await fetch('/api/unread');
		if (!res.ok) return null;
		const { unread, groupIds } = (await res.json()) as { unread: number; groupIds: string[] };
		// A slower, older answer must not overwrite a newer one. The system may
		// refuse an icon badge; the number inside the app still counts.
		if (request === latest) await show(unread).catch(() => {});

		return groupIds;
	} catch {
		return null;
	}
}

/** Signing out: nobody's messages are waiting any more. */
export async function clearBadge(): Promise<void> {
	latest++;
	await show(0).catch(() => {});
}
