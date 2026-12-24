/**
 * Reactions on the messages of an open conversation (a group or a branch): mine
 * show at once, and are saved in the background. `ReactionLayer.svelte` draws
 * the bar and the list.
 */
import type { Statement } from '@freedi/shared-types';
import { get } from 'svelte/store';
import { untrack } from 'svelte';
import { t } from '$lib/i18n';
import { reactionsOf, withReaction, type Reactions } from './reactions';

export class MessageReactions {
	/** My reactions that the server has not confirmed yet, by message (null = removed). */
	#picks = $state<Record<string, string | null>>({});
	/** The message whose reaction bar is open, and where it is on the screen. */
	target = $state<{ message: Statement; anchor: DOMRect } | null>(null);
	/** The message whose list of reactions is open. */
	shownId = $state<string | null>(null);
	error = $state('');
	#saving: Promise<void> = Promise.resolve();
	#groupId: () => string;
	#uid: () => string;

	constructor(groupId: () => string, uid: () => string) {
		this.#groupId = groupId;
		this.#uid = uid;
	}

	/** Another conversation is on screen now. */
	reset() {
		this.#picks = {};
		this.target = null;
		this.shownId = null;
	}

	of(message: Statement): Reactions {
		const pick = this.#picks[message.statementId];
		const saved = reactionsOf(message);

		return pick === undefined ? saved : withReaction(saved, this.#uid(), pick);
	}

	forgetConfirmed(next: Statement[]) {
		const waiting = untrack(() => this.#picks);
		const saved = Object.fromEntries(next.map((m) => [m.statementId, reactionsOf(m)[this.#uid()] ?? null]));
		this.#picks = Object.fromEntries(Object.entries(waiting).filter(([id, pick]) => saved[id] !== pick));
	}

	/** Shows my reaction at once and saves it. Picking the same emoji again removes it. */
	react(message: Statement, emoji: string) {
		const id = message.statementId;
		const inGroup = this.#groupId();
		const pick = this.of(message)[this.#uid()] === emoji ? null : emoji;
		this.#picks = { ...this.#picks, [id]: pick };
		this.target = null;
		this.error = '';
		// One at a time, so a quick change of mind is saved in the right order.
		this.#saving = this.#saving.then(async () => {
			try {
				const res = await fetch(`/g/${inGroup}/react`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ messageId: id, emoji: pick }),
				});
				if (!res.ok) throw new Error(`status ${res.status}`);
			} catch (e) {
				console.error('[chat] reaction not saved:', e instanceof Error ? e.message : e);
				if (inGroup !== this.#groupId() || this.#picks[id] !== pick) return;
				const { [id]: _failed, ...rest } = this.#picks;
				this.#picks = rest;
				this.error = get(t)('Your reaction was not saved. Try again.');
			}
		});
	}
}
