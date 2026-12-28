import { splitMentions } from '$lib/groups/mentions';
import { linksIn } from './links';

/** The first letter that has a direction: group 1 is set when it is right-to-left. */
const FIRST_STRONG = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]|([\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC])/;

/** The direction a text is read in, or null when it has no letters (only emojis or digits). */
export function textDirection(text: string): 'ltr' | 'rtl' | null {
	const strong = FIRST_STRONG.exec(text);
	if (!strong) return null;

	return strong[1] === undefined ? 'ltr' : 'rtl';
}

/**
 * Value for `dir`. Browsers treat `auto` text without letters as left-to-right;
 * leaving `dir` out makes a message with only emojis follow the page instead.
 */
export function dirFor(text: string): 'auto' | undefined {
	return textDirection(text) ? 'auto' : undefined;
}

/**
 * The side on which the last line of a message ends, as the browser lays it out
 * with `unicode-bidi: plaintext`: every line by its own first letter, where links
 * and tagged names do not count, and left-to-right when there is none. Null for a
 * message without any letters, which follows the page.
 */
export function lastLineDirection(text: string, names: string[] = []): 'ltr' | 'rtl' | null {
	if (!textDirection(text)) return null;
	const words = linksIn(text.slice(text.lastIndexOf('\n') + 1))
		.flatMap((part) => (part.type === 'text' ? splitMentions(part.text, names) : []))
		.filter((piece) => !piece.tagged)
		.map((piece) => piece.text);

	return textDirection(words.join(' ')) ?? 'ltr';
}
