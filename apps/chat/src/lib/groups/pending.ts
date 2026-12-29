import { StatementType, getRandomUID } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import type { Mention } from './mentions';
import { descriptionOf, splitMessage } from './messageText';

const ID_LENGTH = 20;
const MESSAGE_ID = new RegExp(`^[A-Za-z0-9-]{${ID_LENGTH}}$`);

/** The `newId` field of the message form: the id my browser gave the message, if it looks like one. */
export function parseNewId(value: unknown): string | undefined {
	return typeof value === 'string' && MESSAGE_ID.test(value) ? value : undefined;
}

/** The text box after a message was not sent: its text again, before what I typed since. */
export function putBack(unsent: string, typedSince: string): string {
	return [unsent, typedSince].filter((text) => text.trim()).join('\n');
}

/**
 * My message as it shows until the server's copy arrives. Nothing is copied from the
 * messages beside it: a deleted one would mark this one deleted too.
 * The server stores it under this same id: with another one, both would show for a moment.
 */
export function pendingMessage(
	parentId: string,
	body: string,
	uid: string,
	quoted: Statement | null,
	mentions: Mention[],
): Statement {
	const now = Date.now();
	const { title, paragraphs } = splitMessage(body);

	return {
		statementId: getRandomUID(ID_LENGTH),
		parentId,
		statementType: StatementType.statement,
		statement: title,
		description: descriptionOf(paragraphs) || undefined,
		creatorId: uid,
		mentions,
		createdAt: now,
		lastUpdate: now,
		replyTo: quoted
			? {
					statementId: quoted.statementId,
					statement: quoted.statement,
					creatorDisplayName: quoted.creator?.displayName ?? '',
				}
			: undefined,
	} as Statement;
}
