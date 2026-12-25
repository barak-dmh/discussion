/** Finding words in messages. Capital letters, accents and Hebrew vowel points make no difference. */

/** One letter finds nearly everything. */
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
const BEFORE_HIT = 30;
const SNIPPET_LENGTH = 160;

export interface Snippet {
	before: string;
	hit: string;
	after: string;
}

export interface FoundMessage {
	messageId: string;
	groupId: string;
	groupName: string;
	isAnnouncements: boolean;
	/** The message whose branch it is in, or null in the group's own chat. */
	branchOf: string | null;
	writer: string;
	createdAt: number;
	snippet: Snippet;
}

/** The text without case and marks, and where each of its characters stood. */
function fold(text: string): { folded: string; at: number[] } {
	let folded = '';
	const at: number[] = [];
	let index = 0;
	for (const char of text) {
		for (const unit of char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()) {
			for (let i = 0; i < unit.length; i++) at.push(index);
			folded += unit;
		}
		index += char.length;
	}
	at.push(index);

	return { folded, at };
}

export function cleanQuery(query: string): string {
	return fold(query.trim().slice(0, MAX_QUERY)).folded;
}

/** The part of the text around the words, or null when they are not in it. `query` is a clean one. */
export function snippetOf(text: string, query: string): Snippet | null {
	const { folded, at } = fold(text);
	const found = query ? folded.indexOf(query) : -1;
	if (found === -1) return null;
	const start = at[found];
	const end = at[found + query.length];

	// Start at a word, so that the hit is on the first line of a long message.
	const from = start <= BEFORE_HIT ? 0 : text.indexOf(' ', start - BEFORE_HIT) + 1;
	const cut = from > 0 && from <= start ? from : start <= BEFORE_HIT ? 0 : start;

	return {
		before: (cut > 0 ? '…' : '') + text.slice(cut, start),
		hit: text.slice(start, end),
		after: text.slice(end, end + SNIPPET_LENGTH),
	};
}

/** The conversation, opened at the message. */
export function foundPath({ groupId, branchOf, messageId }: Pick<FoundMessage, 'groupId' | 'branchOf' | 'messageId'>): string {
	return `/g/${groupId}${branchOf ? `/b/${branchOf}` : ''}?m=${encodeURIComponent(messageId)}`;
}
