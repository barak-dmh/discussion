/**
 * A message of several lines, stored as every Freedi product stores a text: the
 * first line is the `statement`, each later line is a paragraph statement under
 * it (`server/messageBody.ts`), and `description` holds those lines together.
 * The chat reads only `description`, so a message never needs a second query.
 */
import type { Statement } from '@freedi/shared-types';

/** Between two paragraphs in `description`, as Freedi's `fn_syncParagraphChildrenToDescription` joins them. */
const BETWEEN = '\n\n';
/** Lines after these stay together in the last paragraph: a message must fit in one write. */
const MAX_PARAGRAPHS = 100;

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

/** All that the writer wrote, a line for each paragraph. */
export function fullText(message: Partial<Pick<Statement, 'statement' | 'description'>>): string {
	const title = message.statement ?? '';

	return message.description ? [title, ...message.description.split(BETWEEN)].join('\n') : title;
}
