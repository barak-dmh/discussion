/**
 * A message of several lines, stored as every Freedi product stores a text: the
 * first line is the `statement`, each later line is a paragraph statement under
 * it (`server/messageBody.ts`), and `description` holds those lines together.
 * But `description` is only a preview: when a paragraph or a reply is edited or
 * deleted, Freedi's `updateParentWithLatestChildren` cuts it short. So whoever
 * loads messages puts the paragraphs back in it with `linesFrom`.
 */
import type { Statement } from '@freedi/shared-types';

/** Between two paragraphs in `description`, as Freedi's `fn_syncParagraphChildrenToDescription` joins them. */
const BETWEEN = '\n\n';
/** Lines after these stay together in the last paragraph: a message must fit in one write. */
const MAX_PARAGRAPHS = 100;

type Lines = Pick<Statement, 'statementId' | 'statement' | 'description'>;
type Paragraph = Pick<Statement, 'statement' | 'parentId' | 'order' | 'createdAt' | 'hide'>;

/** In reading order. Those that Freedi's functions made have no `order`, only a time. */
export function inOrder<T extends Pick<Statement, 'order' | 'createdAt'>>(paragraphs: T[]): T[] {
	const place = (p: T) => p.order ?? p.createdAt ?? 0;

	return [...paragraphs].sort((a, b) => place(a) - place(b));
}

export interface MessageParts {
	title: string;
	paragraphs: string[];
}

/** Empty lines, and spaces around a line, are not kept: Freedi's functions drop them too. */
export function splitMessage(text: string): MessageParts {
	const [title = '', ...lines] = text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const rest = lines.slice(MAX_PARAGRAPHS - 1);

	return { title, paragraphs: rest.length > 1 ? [...lines.slice(0, MAX_PARAGRAPHS - 1), rest.join(' ')] : lines };
}

export function descriptionOf(paragraphs: string[]): string {
	return paragraphs.join(BETWEEN);
}

/**
 * Gives a message all its later lines, from these paragraph statements. One that
 * has none here, or that is not split yet, stays as it is.
 */
export function linesFrom(paragraphs: Paragraph[]): <T extends Lines>(message: T) => T {
	const under = new Map<string, Paragraph[]>();
	for (const paragraph of paragraphs) {
		if (paragraph.hide || !paragraph.statement) continue;
		under.set(paragraph.parentId, [...(under.get(paragraph.parentId) ?? []), paragraph]);
	}
	const bodies = new Map(
		[...under].map(([id, own]) => [id, descriptionOf(inOrder(own).map((p) => p.statement))] as const),
	);

	return (message) => {
		const description = bodies.get(message.statementId);

		return description === undefined || message.statement.includes('\n') ? message : { ...message, description };
	};
}

/** All that the writer wrote, a line for each paragraph. */
export function fullText(message: Partial<Pick<Statement, 'statement' | 'description'>>): string {
	const title = message.statement ?? '';

	return message.description ? [title, ...message.description.split(BETWEEN)].join('\n') : title;
}
