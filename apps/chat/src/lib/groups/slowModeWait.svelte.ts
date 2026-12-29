/**
 * My wait in slow mode, for an open conversation (a group or a branch). Counted
 * from the time that passed on the server's clock, so a wrong clock on the
 * phone does not matter, and from the group's setting now, so a change by an
 * admin counts at once.
 */
import type { ActionResult } from '@sveltejs/kit';
import { waitLeft, type LastMessage } from './slowMode';

export class SlowModeWait {
	/** By this device's clock. */
	#lastAt = $state<number | null>(null);
	#now = $state(Date.now());
	#place = '';
	/** The server's time in the newest answer, so that an older one cannot bring a wait back. */
	#heardAt = 0;
	#seconds: () => number;

	/** Milliseconds until I may send. */
	readonly left = $derived.by(() => waitLeft(this.#lastAt, this.#seconds(), this.#now));

	/** `seconds`: the group's slow mode, or 0 when it is off or does not apply to me. */
	constructor(seconds: () => number) {
		this.#seconds = seconds;
	}

	/** The page shows this place now. `last` is missing while the page only has what it remembers. */
	open(place: string, last?: LastMessage) {
		if (place !== this.#place) {
			this.#place = place;
			this.#lastAt = null;
			this.#heardAt = 0;
		}
		if (last) this.#heard(last);
	}

	/** After sending, whether it was taken or refused. */
	answered(result: ActionResult) {
		const last = result.type === 'success' || result.type === 'failure' ? (result.data?.lastMessage as LastMessage | undefined) : undefined;
		if (last) this.#heard(last);
	}

	tick() {
		this.#now = Date.now();
	}

	#heard({ at, now }: LastMessage) {
		if (now <= this.#heardAt) return;
		this.#heardAt = now;
		const here = Date.now();
		this.#now = here;
		this.#lastAt = at === null ? null : here - (now - at);
	}
}
