/**
 * WizCol-Chat FCM background service worker.
 *
 * Lives at the origin root (`/firebase-messaging-sw.js`) — required by FCM.
 * A service worker cannot read Vite's `import.meta.env`, so the client passes
 * the Firebase config in the registration query string
 * (`/firebase-messaging-sw.js?apiKey=...&projectId=...&...`), which we parse
 * from `self.location.search`. The config values are public by design.
 */
/* global firebase */

const BADGE_RECHECK_MS = 3000;

/** The group open in the focused window, as `readingGroup()` in `src/lib/badge.ts`. */
async function readingGroup() {
	const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
	const focused = windows.find((client) => client.focused);
	if (!focused) return undefined;

	return /^\/g\/([^/]+)\/?$/.exec(new URL(focused.url).pathname)?.[1];
}

/** Same number as `src/lib/badge.ts`, also when the app is closed. */
async function updateBadge() {
	if (!('setAppBadge' in navigator)) return;
	try {
		const reading = await readingGroup();
		const res = await fetch(
			reading ? `/api/unread?reading=${encodeURIComponent(reading)}` : '/api/unread',
		);
		// 401: signed out, so no messages are waiting for anyone here.
		if (!res.ok && res.status !== 401) return;
		const unread = res.ok ? (await res.json()).unread : 0;
		await (unread > 0 ? navigator.setAppBadge(unread) : navigator.clearAppBadge());
	} catch {
		// Offline: the next push or opening the app corrects the number.
	}
}

// Runs for every push, whoever sent it and whether or not the app is open.
self.addEventListener('push', (event) => {
	event.waitUntil(
		(async () => {
			await updateBadge();
			// On the shared projects the push can arrive just before the message is counted.
			await new Promise((resolve) => setTimeout(resolve, BADGE_RECHECK_MS));
			await updateBadge();
		})(),
	);
});

importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js');

const params = new URL(self.location).searchParams;
const firebaseConfig = {
	apiKey: params.get('apiKey'),
	authDomain: params.get('authDomain'),
	projectId: params.get('projectId'),
	storageBucket: params.get('storageBucket'),
	messagingSenderId: params.get('messagingSenderId'),
	appId: params.get('appId'),
};

if (firebaseConfig.projectId && firebaseConfig.messagingSenderId) {
	firebase.initializeApp(firebaseConfig);
	const messaging = firebase.messaging();

	messaging.onBackgroundMessage((payload) => {
		const notification = payload.notification || {};
		const data = payload.data || {};
		const title = notification.title || data.title || 'WizCol-Chat';
		const url = data.url || (data.statementId ? `/q/${data.statementId}` : '/');

		const options = {
			body: notification.body || data.body || '',
			icon: '/icons/wizcol-chat-192.png',
			badge: '/icons/wizcol-chat-48.png',
			tag: data.tag || data.statementId || 'wizcol-chat',
			// A newer message in the same group replaces the old notification; alert again.
			renotify: Boolean(data.tag),
			data: { ...data, url },
			dir: data.dir || 'auto',
		};

		return self.registration.showNotification(title, options);
	});
} else {
	console.warn('[firebase-messaging-sw] Missing Firebase config in query string; push disabled.');
}

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = (event.notification.data && event.notification.data.url) || '/';

	event.waitUntil(
		(async () => {
			const clientList = await self.clients.matchAll({
				type: 'window',
				includeUncontrolled: true,
			});
			for (const client of clientList) {
				if (client.url.includes(url) && 'focus' in client) {
					return client.focus();
				}
			}
			if (self.clients.openWindow) {
				return self.clients.openWindow(url);
			}
		})(),
	);
});
