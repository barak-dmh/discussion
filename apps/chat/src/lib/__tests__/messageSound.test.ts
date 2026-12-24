import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const started = vi.fn();
let state: string;

/** Just enough Web Audio to count the tones. */
class FakeAudio {
	currentTime = 0;
	destination = {};
	get state() {
		return state;
	}
	async resume() {
		state = 'running';
	}
	createOscillator() {
		return { frequency: { value: 0 }, connect: (next: unknown) => next, start: started, stop: vi.fn() };
	}
	createGain() {
		const step = vi.fn();

		return {
			gain: { setValueAtTime: step, linearRampToValueAtTime: step, exponentialRampToValueAtTime: step },
			connect: vi.fn(),
		};
	}
}

describe('message sound', () => {
	let stored: Map<string, string>;
	let page: EventTarget;
	let sound: typeof import('../messageSound');

	beforeEach(async () => {
		vi.resetModules();
		started.mockClear();
		state = 'suspended';
		stored = new Map();
		page = new EventTarget();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => stored.get(key) ?? null,
			setItem: (key: string, value: string) => stored.set(key, value),
		});
		vi.stubGlobal('window', page);
		vi.stubGlobal('navigator', {});
		vi.stubGlobal('AudioContext', FakeAudio);
		sound = await import('../messageSound');
	});
	afterEach(() => vi.unstubAllGlobals());

	it('is silent until the person touched the page, then plays', async () => {
		const stop = sound.prepareSound();
		await sound.playMessageSound();
		expect(started).not.toHaveBeenCalled();

		page.dispatchEvent(new Event('pointerup'));
		await sound.playMessageSound();
		expect(started).toHaveBeenCalled();
		stop();
	});

	it('does not pile up notes while the system has stopped the audio', async () => {
		sound.prepareSound();
		page.dispatchEvent(new Event('pointerup'));
		state = 'interrupted';
		await sound.playMessageSound();
		expect(started).not.toHaveBeenCalled();
	});

	it('is on by default and stays off once turned off', async () => {
		expect(sound.isSoundOn()).toBe(true);
		sound.prepareSound();
		page.dispatchEvent(new Event('pointerup'));
		sound.setSoundOn(false);
		expect(sound.isSoundOn()).toBe(false);
		await sound.playMessageSound();
		expect(started).not.toHaveBeenCalled();
	});

	it('leaves the sound to one tab when several are open', async () => {
		sound.prepareSound();
		page.dispatchEvent(new Event('pointerup'));
		vi.stubGlobal('navigator', {
			locks: { request: (_: string, __: unknown, run: (lock: null) => unknown) => run(null) },
		});
		await sound.playMessageSound();
		expect(started).not.toHaveBeenCalled();
	});
});
