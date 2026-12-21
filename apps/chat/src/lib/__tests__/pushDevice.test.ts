import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getToken, deleteToken } = vi.hoisted(() => ({ getToken: vi.fn(), deleteToken: vi.fn() }));
vi.mock('firebase/app', () => ({ getApps: () => [{}], getApp: () => ({}), initializeApp: () => ({}) }));
vi.mock('firebase/messaging', () => ({ getMessaging: () => ({}), getToken, deleteToken }));

const FORGET = 'chat-forget-push-device';
const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What happened on the server and the device, in order. */
let steps: string[];
let storage: Map<string, string>;
const unsubscribe = vi.fn(async () => true);
const endSession = async () => {
	steps.push('session ended');
};

describe.each(['with Web Locks', 'without Web Locks'])('this push device, %s', (kind) => {
	let push: typeof import('../push');

	beforeEach(async () => {
		steps = [];
		storage = new Map();
		unsubscribe.mockClear();
		getToken.mockReset().mockResolvedValue('token');
		deleteToken.mockReset().mockImplementation(async () => {
			steps.push('deleted');
		});
		const registration = {
			active: { state: 'activated' },
			pushManager: { getSubscription: async () => ({ unsubscribe }) },
		};
		let queue: Promise<unknown> = Promise.resolve();
		const locks = {
			request: (_: string, job: () => Promise<unknown>) => {
				const next = queue.then(job);
				queue = next.catch(() => {});

				return next;
			},
		};
		vi.stubGlobal('navigator', {
			userAgent: 'Chrome',
			serviceWorker: { register: async () => registration, getRegistration: async () => registration },
			...(kind === 'with Web Locks' ? { locks } : {}),
		});
		const Notification = { permission: 'granted', requestPermission: async () => 'granted' };
		vi.stubGlobal('Notification', Notification);
		vi.stubGlobal('window', {
			Notification,
			PushManager: class {},
			isSecureContext: true,
			matchMedia: () => ({ matches: false }),
		});
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => storage.set(key, value),
			removeItem: (key: string) => storage.delete(key),
		});
		vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
			steps.push(JSON.parse(body).action);

			return { ok: true, json: async () => ({}) };
		});
		vi.resetModules();
		push = await import('../push');
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('forgets the device before the session ends', async () => {
		await push.forgetDevice(endSession);
		expect(steps).toEqual(['unregister', 'deleted', 'session ended']);
		expect(storage.has(FORGET)).toBe(false);
	});

	it('signing out waits for a registration that is still running', async () => {
		getToken.mockImplementationOnce(async () => {
			await later(20);

			return 'token';
		});
		const registering = push.registerQuietly();
		await later(5); // It has started, and waits for its token.
		await push.forgetDevice(endSession);
		await registering;
		expect(steps).toEqual(['register', 'unregister', 'deleted', 'session ended']);
	});

	it('registers nobody while the session is ending', async () => {
		let registering: Promise<void> | undefined;
		await push.forgetDevice(async () => {
			registering = push.registerQuietly();
			await later(20);
			steps.push('session ended');
		});
		await registering;
		expect(steps).toEqual(['unregister', 'deleted', 'session ended', 'register']);
	});

	it('closes the push channel when Firebase fails, and finishes at the next start', async () => {
		deleteToken.mockRejectedValueOnce(new Error('offline'));
		await push.forgetDevice(endSession);
		expect(unsubscribe).toHaveBeenCalledOnce();
		expect(steps).toEqual(['unregister', 'session ended']);
		expect(storage.has(FORGET)).toBe(true);

		await push.finishForgetting();
		expect(steps).toContain('deleted');
		expect(storage.has(FORGET)).toBe(false);
	});

	it('signs out after a few seconds even when Firebase never answers', async () => {
		vi.useFakeTimers();
		getToken.mockReturnValue(new Promise(() => {}));
		const signingOut = push.forgetDevice(endSession);
		await vi.advanceTimersByTimeAsync(5_000);
		await signingOut;
		expect(steps).toEqual(['session ended']);
		expect(unsubscribe).toHaveBeenCalled();
		expect(storage.has(FORGET)).toBe(true);
	});

	it('closes the push channel when another job hangs, and does not register later', async () => {
		vi.useFakeTimers();
		let answer: (token: string) => void = () => {};
		getToken.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const registering = push.registerQuietly();
		await vi.advanceTimersByTimeAsync(10);
		const signingOut = push.forgetDevice(endSession);
		await vi.advanceTimersByTimeAsync(5_000);
		await signingOut;
		expect(unsubscribe).toHaveBeenCalledOnce();
		expect(steps).toEqual(['session ended']);

		await vi.advanceTimersByTimeAsync(10_000);
		answer('token');
		await registering;
		expect(steps).toEqual(['session ended', 'unregister', 'deleted']);
		expect(storage.has(FORGET)).toBe(false);
	});

	it.each([
		['turning on push', 'register', () => push.enablePush()],
		['following a question', 'follow', () => push.followQuestion('q')],
		['choosing instant', 'setFrequency', () => push.setQuestionFrequency('q', 'instant')],
	])('%s waits until the session has ended', async (_, action, start) => {
		let started: Promise<unknown> | undefined;
		await push.forgetDevice(async () => {
			started = start();
			await later(20);
			steps.push('session ended');
		});
		await started;
		expect(steps).toEqual(['unregister', 'deleted', 'session ended', action]);
	});

	it('stops following also when there is no token', async () => {
		getToken.mockRejectedValueOnce(new Error('offline'));
		expect(await push.unfollowQuestion('q')).toEqual({ ok: true, following: false });
		expect(steps).toEqual(['unfollow']);
	});

	it('does nothing at a normal signed-out start', async () => {
		await push.finishForgetting();
		expect(getToken).not.toHaveBeenCalled();
	});
});
