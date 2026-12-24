/**
 * My votes on the messages of an open conversation (a group or a branch): they
 * show at once, and are saved in the background.
 */
import type { Statement } from '@freedi/shared-types';
import { get } from 'svelte/store';
import { untrack } from 'svelte';
import { t } from '$lib/i18n';
import { updateScreen } from '$lib/screens';
import { countsOf, sameCounts, withVote, type Vote, type VoteCounts, type Votes } from './votes';

/** The server counts a vote a moment after it is saved. After this long, its counts are taken as they are. */
const COUNTED_WITHIN_MS = 15_000;

interface Pick {
	/** The press this came from. Stays the same when new counts arrive while it is being saved. */
	press: symbol;
	vote: Vote;
	/** What the message's counts were, and my vote in them, until the server counts this one. */
	uncounted: { counts: VoteCounts; vote: Vote } | null;
}

export class MessageVotes {
	/** What I chose on this screen, by message. */
	#picks = $state.raw<Record<string, Pick>>({});
	error = $state('');
	/** Votes the server took since the screen opened. */
	#taken: Votes = {};
	#saving: Promise<void> = Promise.resolve();
	#groupId: () => string;
	#saved: () => Votes;

	constructor(groupId: () => string, saved: () => Votes) {
		this.#groupId = groupId;
		this.#saved = saved;
	}

	/** Another conversation is on screen now. */
	reset() {
		this.#picks = {};
		this.#taken = {};
		this.error = '';
	}

	mine(message: Statement): Vote {
		const id = message.statementId;

		return this.#picks[id]?.vote ?? this.#saved()[id] ?? 0;
	}

	counts(message: Statement): VoteCounts {
		const now = countsOf(message);
		const pick = this.#picks[message.statementId];
		if (!pick?.uncounted || !sameCounts(now, pick.uncounted.counts)) return now;

		return withVote(now, pick.uncounted.vote, pick.vote);
	}

	/** New counts arrived: where they changed, my vote is in them. */
	forgetCounted(next: Statement[]) {
		const picks = untrack(() => this.#picks);
		const counted = next.filter((message) => {
			const uncounted = picks[message.statementId]?.uncounted;

			return uncounted && !sameCounts(countsOf(message), uncounted.counts);
		});
		if (counted.length === 0) return;
		this.#picks = {
			...picks,
			...Object.fromEntries(
				counted.map(({ statementId }) => [statementId, { ...picks[statementId], uncounted: null }]),
			),
		};
	}

	/** Shows my vote at once and saves it. The same vote again takes it back. */
	vote(message: Statement, choice: Vote) {
		const id = message.statementId;
		const inGroup = this.#groupId();
		const before = this.mine(message);
		const vote: Vote = before === choice ? 0 : choice;
		const waiting = this.#picks[id]?.uncounted;
		const press = Symbol();
		const pick: Pick = { press, vote, uncounted: waiting ?? { counts: countsOf(message), vote: before } };
		this.#picks = { ...this.#picks, [id]: pick };
		this.error = '';
		const taken = this.#taken;
		// One at a time, so a quick change of mind is saved in the right order.
		this.#saving = this.#saving.then(async () => {
			try {
				const res = await fetch(`/g/${inGroup}/vote`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ messageId: id, vote }),
				});
				if (!res.ok) throw new Error(`status ${res.status}`);
				taken[id] = vote;
				const remember = <S extends { myVotes: Votes }>(screen: S): S => ({
					...screen,
					myVotes: { ...screen.myVotes, [id]: vote },
				});
				updateScreen(`g/${inGroup}`, remember);
				updateScreen(`b/${id}`, remember);
				updateScreen(`b/${message.parentId}`, remember);
				setTimeout(() => {
					if (this.#picks[id] === pick) this.#picks = { ...this.#picks, [id]: { press, vote, uncounted: null } };
				}, COUNTED_WITHIN_MS);
			} catch (e) {
				console.error('[chat] vote not saved:', e instanceof Error ? e.message : e);
				if (this.#picks[id]?.press !== press) return;
				const { [id]: _failed, ...rest } = this.#picks;
				this.#picks = id in taken ? { ...rest, [id]: { press, vote: taken[id], uncounted: null } } : rest;
				this.error = get(t)('Your vote was not saved. Try again.');
			}
		});
	}
}
