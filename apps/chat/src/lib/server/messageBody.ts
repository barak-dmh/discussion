/**
 * The later lines of a message: paragraph statements under it, the shape that
 * all Freedi products share. `groups/messageText.ts` says how a text is divided.
 */
import { error } from '@sveltejs/kit';
import { Collections, ParagraphType, SourceApp, StatementType, createParagraphChildStatement } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { inOrder, linesFrom } from '$lib/groups/messageText';
import { adminDb } from './firebaseAdmin';

const statements = () => adminDb.collection(Collections.statements);

export interface StoredParagraph {
	ref: DocumentReference;
	data: Statement;
}

const MAX_IDS_PER_QUERY = 30;

/** These messages with all their later lines. Only those that have a `description` have any. */
export async function withLines<T extends Statement>(messages: T[]): Promise<T[]> {
	const ids = messages.filter((m) => m.description).map((m) => m.statementId);
	const asked = [];
	for (let i = 0; i < ids.length; i += MAX_IDS_PER_QUERY) {
		asked.push(
			statements()
				.where('parentId', 'in', ids.slice(i, i + MAX_IDS_PER_QUERY))
				.where('statementType', '==', StatementType.paragraph)
				.get(),
		);
	}
	const found = await Promise.all(asked);

	return messages.map(linesFrom(found.flatMap((snap) => snap.docs.map((doc) => doc.data() as Statement))));
}

/** In reading order. */
export async function readParagraphs(tx: Transaction, messageId: string): Promise<StoredParagraph[]> {
	const found = await tx.get(
		statements().where('parentId', '==', messageId).where('statementType', '==', StatementType.paragraph),
	);
	const stored = found.docs.map((doc) => {
		const data = doc.data() as Statement;

		return { ref: doc.ref, data, order: data.order, createdAt: data.createdAt };
	});

	return inOrder(stored).map(({ ref, data }) => ({ ref, data }));
}

function newParagraph(message: Statement, content: string, order: number): Statement {
	const paragraph = createParagraphChildStatement({
		content,
		order,
		host: message,
		creator: message.creator,
		sourceApp: SourceApp.CHAT,
	});
	if (!paragraph) throw error(500, 'Failed to build message');

	return { ...paragraph, parents: [...(message.parents ?? []), message.statementId] };
}

/** A transaction or a batch. */
interface Writer {
	set: (ref: DocumentReference, data: Statement) => unknown;
	update: (ref: DocumentReference, data: Partial<Statement>) => unknown;
	delete: (ref: DocumentReference) => unknown;
}

/**
 * Makes these the paragraphs of the message. Those already there are used again,
 * because Freedi's functions may tell the branch's followers about a new one.
 */
export function writeParagraphs(
	tx: Writer,
	message: Statement,
	paragraphs: string[],
	stored: StoredParagraph[] = [],
): void {
	paragraphs.forEach((text, order) => {
		const old = stored[order];
		if (!old) {
			const paragraph = newParagraph(message, text, order);
			tx.set(statements().doc(paragraph.statementId), paragraph);
		} else if (old.data.statement !== text || old.data.order !== order) {
			tx.update(old.ref, { statement: text, order, blockType: ParagraphType.paragraph, lastUpdate: Date.now() });
		}
	});
	for (const { ref } of stored.slice(paragraphs.length)) tx.delete(ref);
}
