/**
 * My unread group messages: the number on the Chats tab and on the installed
 * app's icon. The server owns the count. While the app is closed, the push
 * service worker (`static/firebase-messaging-sw.js`) updates the icon.
 *
 * Browsers without the Badging API (Chrome on Android shows its own dot) only
 * get the number inside the app.
 */
import { writable } from 'svelte/store';
import { sessionLost } from './session';

export const unreadTotal = writable(0);

export const isBadgeSupported = (): boolean =>
	typeof navigator !== 'undefined' && 'setAppBadge' in navigator;

let latest = 0;

/** The group I am reading now: open on the screen, in the window that has focus. */
export function readingGroup(): string | undefined {
	if (typeof document === 'undefined' || !document.hasFocus()) return undefined;

	// The chat itself; its info page shows no messages.
	return /^\/g\/([^/]+)\/?$/.exec(window.location.pathname)?.[1];
}

/** `/api/unread`, without the group I am reading. */
function unreadUrl(): string {
	const reading = readingGroup();

	return reading ? `/api/unread?reading=${encodeURIComponent(reading)}` : '/api/unread';
}

async function show(unread: number): Promise<void> {
	unreadTotal.set(unread);
	if (!isBadgeSupported()) return;
	await (unread > 0 ? navigator.setAppBadge(unread) : navigator.clearAppBadge());
}

/**
 * Ask the server for my unread total and show it. Keeps the old number when
 * offline or on a server error; clears it when I am signed out. Returns the
 * groups that were counted, or null without an answer.
 */
export async function refreshBadge(): Promise<string[] | null> {
	const request = ++latest;
	try {
		const res = await fetch(unreadUrl());
		// Signed out, or the login expired: nothing is waiting for anyone here.
		if (res.status === 401) {
			if (request === latest) await show(0).catch(() => {});
			sessionLost();

			return null;
		}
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
