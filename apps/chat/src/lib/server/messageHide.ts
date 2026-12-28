/**
 * Admins hide a message of somebody else, and can bring it back. The text moves
 * to `chatHidden/{messageId}`, which only the server reads and writes: Freedi's
 * rules refuse every collection they do not name. A message document would not
 * do, as its writer may change it.
 */
import { error } from '@sveltejs/kit';
import { Collections, NotificationTriggerType, SourceApp } from '@freedi/shared-types';
import type { NotificationType, Statement } from '@freedi/shared-types';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HIDE_REASONS, goneText, hiddenNoticeId, mayHide, type HideReason } from '$lib/groups/hidden';
import { descriptionOf, fullText } from '$lib/groups/messageText';
import { isGroup, isMessage } from '$lib/groups/model';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { belongsTo } from './groupWrites';
import { readParagraphs } from './messageBody';
import { rolesOf } from './groups';
import { HIDDEN, QUOTE_LENGTH, changeInTransaction, setCopies } from './messageEdit';
import { LOG, closeMessageReports, forgetHidden, tellAdminsHidden } from './reports';
import type { SessionUser } from './writeActions';

const DAY_MS = 24 * 60 * 60 * 1000;
/** After this the text is erased, and the message cannot come back. */
const KEPT_DAYS = 30;
const ERASED_AT_ONCE = 100;

/** What a hidden message loses, as it was. */
type Kept = Partial<Pick<Statement, 'statement' | 'description' | 'mentions' | 'editedAt' | 'replyTo'>>;
const KEPT_FIELDS = ['statement', 'description', 'mentions', 'editedAt', 'replyTo'] as const;

interface HiddenRecord {
	messageId: string;
	groupId: string;
	kept: Kept;
	/** The words of its paragraphs, which stay where they are, empty. Missing on older records. */
	paragraphs?: { id: string; text: string }[];
	reason: HideReason;
	byUid: string;
	byName: string;
	hiddenAt: number;
	/** A `Timestamp`, so that Firestore can erase the record by itself where a TTL policy is set. */
	expiresAt: Timestamp;
}

/** What an admin sees before bringing a message back. */
export interface HiddenView {
	text: string;
	reason: HideReason;
	byName: string;
	hiddenAt: number;
}

const hiddenRef = (messageId: string) => adminDb.collection(HIDDEN).doc(messageId);
const noticeRef = (message: Statement) =>
	adminDb.collection(Collections.inAppNotifications).doc(hiddenNoticeId(message.creatorId, message.statementId));

/** The group and the message, once this person is known to be allowed to hide it. */
async function moderated(
	user: SessionUser,
	groupId: string,
	messageId: string,
): Promise<{ group: Statement; message: Statement }> {
	const [group, message] = await Promise.all([getStatement(groupId), getStatement(messageId)]);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	if (!message || !isMessage(message) || !(await belongsTo(groupId, message))) throw error(404, 'Message not found');
	if (message.creatorId === user.uid) throw error(400, 'You cannot do this to your own message');

	const [mine, theirs] = await Promise.all(
		[user.uid, message.creatorId].map(async (uid) => {
			const roles = await rolesOf(uid, [groupId, group.parentId]);

			return { group: roles.get(groupId), community: roles.get(group.parentId) };
		}),
	);
	if (!mayHide(mine, theirs)) throw error(403, 'You cannot hide this message');

	return { group, message };
}

const logEntry = (action: 'hide' | 'restore', user: SessionUser, groupId: string, message: Statement, reason: HideReason) => ({
	action,
	reason,
	messageId: message.statementId,
	writerId: message.creatorId,
	writerName: message.creator?.displayName ?? 'Anonymous',
	groupId,
	byUid: user.uid,
	byName: user.displayName ?? 'Anonymous',
	at: Date.now(),
});

export async function hideMessage(
	user: SessionUser,
	groupId: string,
	messageId: string,
	reason: HideReason,
): Promise<void> {
	const { group, message } = await moderated(user, groupId, messageId);
	const now = Date.now();
	const paragraphIds = await changeInTransaction(
		groupId,
		messageId,
		() => ({
			statement: '',
			hiddenAt: now,
			lastUpdate: now,
			description: FieldValue.delete(),
			mentions: FieldValue.delete(),
			editedAt: FieldValue.delete(),
			replyTo: FieldValue.delete(),
		}),
		() => null,
		(tx, fresh, stored, earlier) => {
			// Hidden already, and its writer took the mark off: what they put there since is dropped.
			const before = earlier && !isExpired(earlier as HiddenRecord) ? (earlier as HiddenRecord) : null;
			// The paragraphs and not `description`, which may be cut short.
			const whole = stored.length ? { ...fresh, description: descriptionOf(stored.map(({ data }) => data.statement)) } : fresh;
			const kept: Kept =
				before?.kept ??
				Object.fromEntries(
					KEPT_FIELDS.filter((field) => whole[field] !== undefined).map((field) => [field, whole[field]]),
				);
			const paragraphs =
				before?.paragraphs ?? stored.map(({ ref, data }) => ({ id: ref.id, text: data.statement }));
			for (const { ref } of stored) tx.update(ref, { statement: '', hide: true, lastUpdate: now });
			const record: HiddenRecord = {
				messageId,
				groupId,
				kept,
				paragraphs,
				reason,
				byUid: user.uid,
				byName: user.displayName ?? 'Anonymous',
				hiddenAt: now,
				expiresAt: Timestamp.fromMillis(now + KEPT_DAYS * DAY_MS),
			};
			tx.set(hiddenRef(messageId), record);
			tx.set(adminDb.collection(LOG).doc(), logEntry('hide', user, groupId, message, reason));
		},
		{ hideAgain: true },
	);

	// The message is hidden: what fails from here on is logged and undoes nothing.
	await setCopies(messageId, '', paragraphIds);
	await closeMessageReports(messageId).catch(logError('reports not closed'));
	await tellWriter(group, message, reason, now).catch(logError('writer not told'));
	await tellAdminsHidden(user, group, message, reason, now).catch(logError('admins not told of a hidden message'));
	await eraseExpired(now).catch(logError('old hidden messages not erased'));
}

/** The text of a hidden message and why it was hidden, for whoever may bring it back. */
export async function viewHidden(user: SessionUser, groupId: string, messageId: string): Promise<HiddenView> {
	await moderated(user, groupId, messageId);
	const record = (await hiddenRef(messageId).get()).data() as HiddenRecord | undefined;
	if (!record || isExpired(record)) throw error(404, 'The text is not kept any more');
	const { kept, reason, byName, hiddenAt } = record;

	return { text: fullText(kept), reason, byName, hiddenAt };
}

/** Brings a hidden message back as it was. Its reactions, votes and replies never left. */
export async function restoreMessage(user: SessionUser, groupId: string, messageId: string): Promise<void> {
	const { group, message } = await moderated(user, groupId, messageId);
	const statementRef = adminDb.collection(Collections.statements).doc(messageId);
	const kept = await adminDb.runTransaction(async (tx) => {
		const record = (await tx.get(hiddenRef(messageId))).data() as HiddenRecord | undefined;
		if (!record || isExpired(record)) throw error(404, 'The text is not kept any more');
		const stored = await readParagraphs(tx, messageId);
		// The message it quotes may have gone, or come back, in the meantime.
		const { replyTo } = record.kept;
		if (replyTo) {
			const ref = adminDb.collection(Collections.statements).doc(replyTo.statementId);
			const quoted = (await tx.get(ref)).data() as Statement | undefined;
			const words = quoted && !goneText(quoted) ? replyTo.statement || quoted.statement.slice(0, QUOTE_LENGTH) : '';
			record.kept.replyTo = { ...replyTo, statement: words };
		}
		// From the record alone: the writer may have changed the message document.
		const back = Object.fromEntries(KEPT_FIELDS.map((field) => [field, record.kept[field] ?? FieldValue.delete()]));
		tx.update(statementRef, {
			...back,
			statement: record.kept.statement ?? '',
			hiddenAt: FieldValue.delete(),
			lastUpdate: Date.now(),
		});
		const words = new Map(record.paragraphs?.map(({ id, text }) => [id, text]));
		for (const { ref } of stored) {
			const text = words.get(ref.id);
			if (text !== undefined) tx.update(ref, { statement: text, hide: false, lastUpdate: Date.now() });
		}
		tx.delete(hiddenRef(messageId));
		tx.set(adminDb.collection(LOG).doc(), logEntry('restore', user, groupId, message, record.reason));

		return record.kept;
	});

	await setCopies(messageId, kept.statement ?? '');
	await noticeRef(message).delete().catch(logError('notice not removed'));
	await forgetHidden(group, messageId).catch(logError('admins’ notices not removed'));
}

const isExpired = (record: HiddenRecord): boolean => record.expiresAt.toMillis() <= Date.now();

const logError = (what: string) => (e: unknown) =>
	console.error(`[chat] ${what}:`, e instanceof Error ? e.message : e);

/** In the bell, with the reason. Not who did it: a writer should not have to argue with one admin. */
async function tellWriter(group: Statement, message: Statement, reason: HideReason, now: number): Promise<void> {
	const notice: NotificationType = {
		userId: message.creatorId,
		// The message and not the group, whose messages the bell leaves to the group's own count.
		parentId: message.statementId,
		parentStatement: group.statement,
		statementType: message.statementType,
		text: HIDE_REASONS[reason],
		creatorId: group.statementId,
		creatorName: group.statement,
		creatorImage: null,
		createdAt: now,
		read: false,
		notificationId: hiddenNoticeId(message.creatorId, message.statementId),
		statementId: message.statementId,
		viewedInList: false,
		viewedInContext: false,
		triggerType: NotificationTriggerType.STATEMENT_REPLY,
		sourceApp: SourceApp.CHAT,
		targetPath: `/g/${group.statementId}`,
	};
	await noticeRef(message).set(notice);
}

/**
 * Erases texts whose time is over, of every group. There is no clock on the
 * server that could do it, so it happens whenever somebody hides a message.
 */
async function eraseExpired(now: number): Promise<void> {
	const old = await adminDb
		.collection(HIDDEN)
		.where('expiresAt', '<=', Timestamp.fromMillis(now))
		.limit(ERASED_AT_ONCE)
		.get();
	if (old.empty) return;
	const batch = adminDb.batch();
	for (const doc of old.docs) batch.delete(doc.ref);
	await batch.commit();
}
