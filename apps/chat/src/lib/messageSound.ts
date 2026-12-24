/**
 * The chat's own short sound for a new message: three soft wooden notes, made
 * here with Web Audio, so there is no file to load. On by default; the switch
 * in the notification settings is kept on this device.
 *
 * Browsers allow sound only after the person touched the page once, so the
 * audio starts with the first tap or key press.
 */
const STORAGE_KEY = 'chat-message-sound';
const LOCK = 'chat-message-sound';
/** Messages that arrive together make one sound, also with the chat open in several tabs. */
const PAUSE_MS = 1500;

const VOLUME = 0.22;
/** Pitch in Hz and start in seconds: up, up, and a little back down. */
const NOTES = [
	{ hz: 587.33, at: 0 },
	{ hz: 880, at: 0.09 },
	{ hz: 783.99, at: 0.2 },
];
const NOTE_SECONDS = 0.32;
/** A wooden bar also rings about four times higher, softer and shorter. */
const OVERTONE = { ratio: 3.93, volume: 0.3, seconds: 0.07 };

export function isSoundOn(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) !== 'off';
	} catch {
		return true;
	}
}

export function setSoundOn(on: boolean): void {
	try {
		localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
	} catch {
		// Storage is blocked: the choice cannot be kept.
	}
}

function ring(ctx: BaseAudioContext, hz: number, volume: number, start: number, seconds: number): void {
	const tone = ctx.createOscillator();
	const gain = ctx.createGain();
	tone.frequency.value = hz;
	gain.gain.setValueAtTime(0, start);
	gain.gain.linearRampToValueAtTime(volume, start + 0.005);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
	tone.connect(gain).connect(ctx.destination);
	tone.start(start);
	tone.stop(start + seconds);
}

/** Puts the three notes on the given audio, starting now. */
export function compose(ctx: BaseAudioContext): void {
	for (const { hz, at } of NOTES) {
		const start = ctx.currentTime + at;
		ring(ctx, hz, VOLUME, start, NOTE_SECONDS);
		ring(ctx, hz * OVERTONE.ratio, VOLUME * OVERTONE.volume, start, OVERTONE.seconds);
	}
}

let audio: AudioContext | undefined;

/** Call from a tap or key press. */
async function wakeAudio(): Promise<void> {
	try {
		audio ??= new AudioContext();
		if (audio.state !== 'running') await audio.resume();
	} catch {
		// No audio on this device.
	}
}

/** Get ready for sound at the person's first touch, and again when the system stopped it. */
export function prepareSound(): () => void {
	const wake = () => {
		if (isSoundOn()) void wakeAudio();
	};
	window.addEventListener('pointerup', wake);
	window.addEventListener('keydown', wake);

	return () => {
		window.removeEventListener('pointerup', wake);
		window.removeEventListener('keydown', wake);
	};
}

/** Play for a new message. Silent when turned off, or while the browser does not allow sound yet. */
export async function playMessageSound(): Promise<void> {
	const ctx = audio;
	// Notes put on stopped audio would all play later, at the next tap.
	if (!isSoundOn() || !ctx || ctx.state !== 'running') return;
	if (!navigator.locks) return compose(ctx);
	// One tab gets the lock and keeps it for a moment; the others stay quiet.
	await navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
		if (!lock) return;
		compose(ctx);
		await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
	});
}

/** Let the person hear it, from the switch in the settings. */
export async function previewSound(): Promise<void> {
	await wakeAudio();
	if (audio?.state === 'running') compose(audio);
}
