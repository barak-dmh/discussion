/**
 * Reactions on a group message. They are kept on the message itself, as
 * `reactions: { <user id>: <emoji> }`, so each person has at most one and the
 * live message listener delivers them.
 */
import type { Statement } from '@freedi/shared-types';
import { EMOJI_GROUPS } from '$lib/chat/emoji';

export type Reactions = Record<string, string>;

/** One tap away, as in WhatsApp. The + opens the rest. */
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const ALLOWED = new Set([...QUICK_REACTIONS, ...EMOJI_GROUPS.flatMap((g) => g.emojis)]);
const MAX_SHOWN = 4;

export function isReactionEmoji(value: unknown): value is string {
	return typeof value === 'string' && ALLOWED.has(value);
}

export function reactionsOf(message: Statement): Reactions {
	return (message as Statement & { reactions?: Reactions }).reactions ?? {};
}

/** `reactions` after `uid` picks `emoji`, or takes the reaction back with null. */
export function withReaction(reactions: Reactions, uid: string, emoji: string | null): Reactions {
	const { [uid]: _mine, ...others } = reactions;

	return emoji ? { ...others, [uid]: emoji } : others;
}

/** What the small pill shows: the most used emojis first, and how many people reacted. */
export function summarize(reactions: Reactions): { emojis: string[]; total: number } {
	const counts = new Map<string, number>();
	const all = Object.values(reactions);
	for (const emoji of all) counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
	const emojis = [...counts].sort((a, b) => b[1] - a[1]).map(([emoji]) => emoji);

	return { emojis: emojis.slice(0, MAX_SHOWN), total: all.length };
}
