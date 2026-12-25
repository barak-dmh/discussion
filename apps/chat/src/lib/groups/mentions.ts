/**
 * Tagging a person with @ in a group or a branch. The text keeps the name as it
 * was written ("@Dana Levi"); `Statement.mentions` says who that is.
 */
import type { NotificationType } from '@freedi/shared-types';

export interface Mention {
	uid: string;
	name: string;
}

export const MAX_MENTIONS = 20;
const MAX_QUERY_LENGTH = 40;
const MAX_MATCHES = 6;

const WORD = /[\p{L}\p{M}\p{N}_]/u;
/** In dana@mail.com the @ tags nobody. A Hebrew prefix before it (ל@דנה) is fine. */
const IN_ADDRESS = /[A-Za-z0-9_.+-]/;

const startsTag = (text: string, at: number): boolean => text[at] === '@' && !IN_ADDRESS.test(text[at - 1] ?? '');

/** The text in pieces; the tagged names, with their @, are pieces of their own. */
export function splitMentions(text: string, names: string[]): { text: string; tagged: boolean }[] {
	// The longest first: "@Dana Levi" is not "@Dana" and a word.
	const known = names.filter(Boolean).sort((a, b) => b.length - a.length);
	const pieces: { text: string; tagged: boolean }[] = [];
	let last = 0;

	for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
		if (at < last || !startsTag(text, at)) continue;
		const name = known.find((n) => {
			const next = text.codePointAt(at + 1 + n.length);

			return text.startsWith(n, at + 1) && (next === undefined || !WORD.test(String.fromCodePoint(next)));
		});
		if (!name) continue;
		if (at > last) pieces.push({ text: text.slice(last, at), tagged: false });
		last = at + 1 + name.length;
		pieces.push({ text: text.slice(at, last), tagged: true });
	}
	if (last < text.length) pieces.push({ text: text.slice(last), tagged: false });

	return pieces;
}

/** Those of `people` whose name is tagged in the text. Of two with one name, the first. */
export function mentionedIn(text: string, people: Mention[]): Mention[] {
	const tagged = new Set(
		splitMentions(text, people.map((p) => p.name))
			.filter((piece) => piece.tagged)
			.map((piece) => piece.text.slice(1)),
	);

	return people.filter(({ name }) => tagged.delete(name)).slice(0, MAX_MENTIONS);
}

/** The name being typed after an @, up to the caret. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
	const start = text.lastIndexOf('@', caret - 1);
	if (caret < 1 || start === -1 || !startsTag(text, start)) return null;
	const query = text.slice(start + 1, caret);

	return query.length > MAX_QUERY_LENGTH || /^\s|\n/.test(query) ? null : { start, query };
}

/** People with a first, middle or last name that starts with what was typed. */
export function matchPeople<T extends { displayName: string }>(people: T[], query: string): T[] {
	const typed = query.toLowerCase();

	return people
		.filter(({ displayName }) => {
			const name = displayName.toLowerCase();

			return name.startsWith(typed) || name.includes(` ${typed}`);
		})
		.slice(0, MAX_MATCHES);
}

/** The `mentions` field of the message form. The server checks every person in it. */
export function parseMentions(value: unknown): Mention[] {
	try {
		const list: unknown = JSON.parse(String(value ?? '[]'));
		if (!Array.isArray(list)) return [];

		return list
			.filter((m): m is Mention => typeof m?.uid === 'string' && m.uid !== '' && typeof m.name === 'string')
			.slice(0, MAX_MENTIONS);
	} catch {
		return [];
	}
}

const NOTICE_SUFFIX = '_mention';

/**
 * Freedi's functions write a notice for every group message, at `<uid>_<message>`.
 * A tag has one of its own beside it, so neither overwrites the other.
 */
export function mentionNoticeId(uid: string, messageId: string): string {
	return `${uid}_${messageId}${NOTICE_SUFFIX}`;
}

export function isMentionNotice(notice: Pick<NotificationType, 'notificationId'>): boolean {
	return notice.notificationId.endsWith(NOTICE_SUFFIX);
}
