/**
 * WizCol-Chat web push (FCM) client.
 *
 * Client responsibilities only: detect support, register the FCM service
 * worker, request permission, and mint the FCM token. Persistence (storing the
 * token, per-question follows) is done
 * server-side via `/api/push` with the admin SDK — the browser just posts the
 * token it minted. Everything here dynamically imports the Firebase SDK so
 * nothing lands in the SSR/first-paint bundle.
 */
import type { FirebaseApp } from 'firebase/app';
import type { Messaging, MessagePayload } from 'firebase/messaging';
import type { Toast } from './stores/notifications';

/** Public Firebase config (same values as firebaseClient, mirrored for the SW query string). */
const firebaseConfig = {
	apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
	authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
	projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
	storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
	messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
	appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/** Optional: without one, Firebase uses its own default key. */
const vapidKey: string | undefined = import.meta.env.VITE_FIREBASE_VAPID_KEY || undefined;

const SW_URL = '/firebase-messaging-sw.js';
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

export type PushSupport = { supported: true } | { supported: false; reason: string };

/** iOS only allows web push from an installed (home-screen) PWA on 16.4+. */
export function isIOS(): boolean {
	if (typeof navigator === 'undefined') return false;

	return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalone(): boolean {
	if (typeof window === 'undefined') return false;
	const displayMode = window.matchMedia('(display-mode: standalone)').matches;
	const iosStandalone =
		'standalone' in window.navigator &&
		(window.navigator as Navigator & { standalone?: boolean }).standalone === true;

	return displayMode || iosStandalone;
}

/** Whether this browser/context can receive web push at all. */
export function getPushSupport(): PushSupport {
	if (typeof window === 'undefined') return { supported: false, reason: 'ssr' };
	if (!('serviceWorker' in navigator)) return { supported: false, reason: 'no-service-worker' };
	if (!('Notification' in window)) return { supported: false, reason: 'no-notification-api' };
	if (!('PushManager' in window)) return { supported: false, reason: 'no-push-manager' };
	if (isIOS() && !isStandalone()) {
		return { supported: false, reason: 'ios-needs-install' };
	}

	return { supported: true };
}

/** Current notification permission, or 'unsupported'. */
export function getPermission(): NotificationPermission | 'unsupported' {
	if (!('Notification' in window)) return 'unsupported';

	return Notification.permission;
}

/**
 * Register the FCM service worker, passing the Firebase config in the query
 * string (the SW can't read `import.meta.env`).
 */
async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
	const query = new URLSearchParams({
		apiKey: firebaseConfig.apiKey,
		authDomain: firebaseConfig.authDomain,
		projectId: firebaseConfig.projectId,
		storageBucket: firebaseConfig.storageBucket,
		messagingSenderId: firebaseConfig.messagingSenderId,
		appId: firebaseConfig.appId,
	}).toString();

	const registration = await navigator.serviceWorker.register(`${SW_URL}?${query}`, {
		scope: FCM_SW_SCOPE,
	});
	await untilActive(registration);

	return registration;
}

/**
 * `navigator.serviceWorker.ready` waits for a worker that controls this page.
 * The push worker's scope covers no page, so that would wait forever.
 */
function untilActive(registration: ServiceWorkerRegistration): Promise<void> {
	const worker = registration.active ?? registration.waiting ?? registration.installing;
	if (!worker || worker.state === 'activated') return Promise.resolve();

	return new Promise((resolve, reject) => {
		worker.addEventListener('statechange', () => {
			if (worker.state === 'activated') resolve();
			if (worker.state === 'redundant') reject(new Error('service-worker-failed'));
		});
	});
}

let messagingPromise: Promise<Messaging> | null = null;

async function getMessagingClient(): Promise<Messaging> {
	if (!messagingPromise) {
		messagingPromise = (async () => {
			const { getApps, getApp, initializeApp } = await import('firebase/app');
			// Reuse the shared FirebaseApp if firebaseClient already created it;
			// otherwise create it here so the foreground handler can run standalone.
			const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
			const { getMessaging } = await import('firebase/messaging');

			return getMessaging(app);
		})();
	}

	return messagingPromise;
}

type ApiResult = { ok: true; data: Record<string, unknown> } | { ok: false; reason: string };

async function postPush(body: Record<string, unknown>): Promise<ApiResult> {
	try {
		const res = await fetch('/api/push', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			return { ok: false, reason: (data as { error?: string }).error ?? `http-${res.status}` };
		}

		return { ok: true, data };
	} catch (error) {
		return { ok: false, reason: error instanceof Error ? error.message : 'network-error' };
	}
}

/**
 * Registering and forgetting this device must not overlap, or a sign-out could
 * leave a device that another tab registered in the meantime. One job at a
 * time, over all tabs where the browser has Web Locks.
 */
let lastJob: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
	if (navigator.locks) return navigator.locks.request('chat-push-device', job) as Promise<T>;
	const next = lastJob.then(job);
	lastJob = next.catch(() => {});

	return next;
}

const REGISTER_TIMEOUT_MS = 10_000;
const FORGET_TIMEOUT_MS = 4_000;
const SIGN_OUT_TIMEOUT_MS = 5_000;

const after = (ms: number): Promise<'timeout'> =>
	new Promise((resolve) => setTimeout(() => resolve('timeout'), ms));

/**
 * Firebase can hang instead of failing, and must not block the next job. The
 * job asks `late()` after each wait, and then stops instead of changing
 * something behind the back of the job that follows.
 */
async function within<T>(ms: number, job: (late: () => boolean) => Promise<T>): Promise<T> {
	let isLate = false;
	const result = await Promise.race([job(() => isLate), after(ms)]);
	if (result === 'timeout') {
		isLate = true;
		throw new Error('timeout');
	}

	return result as T;
}

/** Set while a sign-out still has to forget this device, also after a restart. */
const FORGET_KEY = 'chat-forget-push-device';

function mustForget(value?: boolean): boolean {
	try {
		if (value === true) localStorage.setItem(FORGET_KEY, '1');
		if (value === false) localStorage.removeItem(FORGET_KEY);

		return localStorage.getItem(FORGET_KEY) !== null;
	} catch {
		return false; // No storage: no second try.
	}
}

const hasPush = (): boolean => getPushSupport().supported && getPermission() === 'granted';

/** This device's token, without asking for permission. */
async function currentToken(): Promise<string | null> {
	const registration = await registerServiceWorker();
	const messaging = await getMessagingClient();
	const { getToken } = await import('firebase/messaging');

	return (await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration })) || null;
}

/** Without this channel no push reaches the device, whatever the servers still think. */
async function closeChannel(): Promise<void> {
	const registration = await navigator.serviceWorker.getRegistration(FCM_SW_SCOPE);
	const subscription = await registration?.pushManager.getSubscription();
	await subscription?.unsubscribe();
}

/** Only inside `oneAtATime`. Clears the mark only when everything worked. */
async function forgetToken(): Promise<void> {
	try {
		await within(FORGET_TIMEOUT_MS, async (late) => {
			const token = await currentToken();
			if (late()) return;
			// Without a session (a later try) this is refused; deleting the token is enough then.
			if (token) await postPush({ action: 'unregister', token });
			const { deleteToken } = await import('firebase/messaging');
			const messaging = await getMessagingClient();
			if (late()) return;
			await deleteToken(messaging);
			if (!late()) mustForget(false);
		});
	} catch {
		// Offline, or Firebase is down or hangs.
		await closeChannel();
	}
}

/** Gets this device's token and hands it to the server, as one job. */
function sendToken(send: (token: string) => Promise<ApiResult>): Promise<ApiResult> {
	return oneAtATime(async () => {
		// The person before me signed out, but this device was not forgotten yet.
		if (mustForget()) await forgetToken();

		return within(REGISTER_TIMEOUT_MS, async (late): Promise<ApiResult> => {
			const token = await currentToken();
			if (!token || late()) return { ok: false, reason: 'no-token' };

			return send(token);
		});
	}).catch((error) => ({ ok: false, reason: error instanceof Error ? error.message : 'unknown-error' }));
}

/**
 * Asks for permission when needed, then sends the token. MUST be called from a
 * user gesture so the permission prompt isn't blocked.
 */
async function askAndSendToken(send: (token: string) => Promise<ApiResult>): Promise<ApiResult> {
	const support = getPushSupport();
	if (!support.supported) return { ok: false, reason: support.reason };

	const permission = await Notification.requestPermission();
	if (permission !== 'granted') return { ok: false, reason: 'permission-denied' };

	return sendToken(send);
}

export type EnablePushResult = { ok: true } | { ok: false; reason: string };

/**
 * Global opt-in (the header bell): mint a token and register it server-side,
 * which reaches all of the user's push-enabled subscriptions.
 */
export async function enablePush(): Promise<EnablePushResult> {
	const result = await askAndSendToken((token) => postPush({ action: 'register', token }));

	return result.ok ? { ok: true } : result;
}

/**
 * Push was allowed earlier: register this device again at startup, without a
 * prompt. People whose first try hung on "Enabling…" got the permission but no
 * saved device, and the app hides the button for them, so this is their only
 * way back. It also renews a token that the browser changed.
 */
export async function registerQuietly(): Promise<void> {
	// Best effort: the next start tries again.
	if (hasPush()) await sendToken((token) => postPush({ action: 'register', token }));
}

/** Starting signed out: finish a sign-out that could not forget this device. */
export async function finishForgetting(): Promise<void> {
	if (!mustForget() || !hasPush()) return;
	await oneAtATime(forgetToken).catch(() => {});
}

/**
 * Signing out: first stop pushes to this device, while the server still knows
 * who is asking, then run `endSession`. Never waits more than a few seconds; an
 * unfinished job goes on in the background, or at the next start.
 */
export async function forgetDevice(endSession: () => Promise<void>): Promise<void> {
	if (!hasPush()) return endSession();
	mustForget(true);
	let sessionEnded = () => {};
	const ended = new Promise<void>((resolve) => (sessionEnded = resolve));
	const forgotten = new Promise<void>((resolve) => {
		void oneAtATime(async () => {
			await forgetToken().catch(() => {});
			resolve();
			// Until then another tab could still register this device for me.
			await ended;
		});
	});
	const result = await Promise.race([forgotten, after(SIGN_OUT_TIMEOUT_MS)]);
	// Another job holds this device: at least nothing may arrive after I left.
	if (result === 'timeout') await Promise.race([closeChannel().catch(() => {}), after(1_000)]);
	try {
		await endSession();
	} finally {
		sessionEnded();
	}
}

export type FollowResult = { ok: true; following: boolean } | { ok: false; reason: string };

/** Follow a specific question for push (per-question opt-in). */
export async function followQuestion(statementId: string): Promise<FollowResult> {
	const result = await askAndSendToken((token) => postPush({ action: 'follow', statementId, token }));

	return result.ok ? { ok: true, following: true } : result;
}

/** Stop push for a specific question. */
export async function unfollowQuestion(statementId: string): Promise<FollowResult> {
	const send = (token?: string) => postPush({ action: 'unfollow', statementId, token });
	// With the token the server can also drop it from the old `tokens[]` list.
	let result = hasPush() ? await sendToken(send) : await send();
	if (!result.ok) result = await send();

	return result.ok ? { ok: true, following: false } : result;
}

export type SubscriptionState = 'unsubscribed' | 'instant' | 'daily' | 'weekly' | 'muted';

/**
 * Set the notification frequency for a question (per-discussion override). Used
 * by the BranchBell. `instant` also opts the device into push if a token can be
 * minted; `unsubscribed`/`muted` stop delivery without deleting the follow.
 */
export async function setQuestionFrequency(
	statementId: string,
	state: SubscriptionState,
): Promise<{ ok: true; state: SubscriptionState } | { ok: false; reason: string }> {
	const send = (token?: string) => postPush({ action: 'setFrequency', statementId, state, token });
	// For instant we want push too (best effort, user gesture). The choice itself is
	// saved also without a token.
	let result = state === 'instant' ? await askAndSendToken(send) : await send();
	if (!result.ok && state === 'instant') result = await send();
	if (!result.ok) return { ok: false, reason: result.reason };

	return { ok: true, state };
}

/** Read the current per-question subscription state (server-side truth). */
export async function getSubscriptionState(statementId: string): Promise<SubscriptionState> {
	try {
		const res = await fetch(
			`/api/push?statementId=${encodeURIComponent(statementId)}&detail=state`,
		);
		if (!res.ok) return 'unsubscribed';
		const data = (await res.json()) as { state?: SubscriptionState };

		return data.state ?? 'unsubscribed';
	} catch {
		return 'unsubscribed';
	}
}

/** Read whether the user currently follows a question (server-side truth). */
export async function getFollowStatus(statementId: string): Promise<boolean> {
	try {
		const res = await fetch(`/api/push?statementId=${encodeURIComponent(statementId)}`);
		if (!res.ok) return false;
		const data = (await res.json()) as { following?: boolean };

		return Boolean(data.following);
	} catch {
		return false;
	}
}

/**
 * Foreground message handler — FCM does NOT auto-display notifications while the
 * tab is focused, so we surface them ourselves. Returns an unsubscribe fn.
 */
export async function onForegroundMessage(
	handler: (payload: MessagePayload) => void,
): Promise<() => void> {
	if (getPermission() !== 'granted') return () => {};

	try {
		const messaging = await getMessagingClient();
		const { onMessage } = await import('firebase/messaging');

		return onMessage(messaging, handler);
	} catch {
		return () => {};
	}
}

/** What a push says. Freedi-app fills `notification`; this app's own server fills `data`. */
export function toastFrom(payload: MessagePayload, fallbackTitle: string): Omit<Toast, 'id'> {
	return {
		title: payload.notification?.title ?? payload.data?.title ?? fallbackTitle,
		body: payload.notification?.body ?? payload.data?.body ?? '',
		targetPath: payload.data?.url,
	};
}
