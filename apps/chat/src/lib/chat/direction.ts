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
