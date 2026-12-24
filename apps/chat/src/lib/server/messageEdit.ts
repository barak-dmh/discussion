/**
 * Changing your own message in a group or a branch (admin SDK, like every write).
 * Only the writer may, and there is no time limit. Questions (/q) are not
 * groups, so their messages are never reached from here.
 */
import { error } from '@sveltejs/kit';
import { Collections } from '@freedi/shared-types';
import { FieldValue } from 'firebase-admin/firestore';
import type { Statement } from '@freedi/shared-types';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { readAccessOf } from './groups';
import { MAX_MESSAGE_LENGTH } from './groupWrites';
import { canPost, isGroup, isMessage } from '$lib/groups/model';
import type { SessionUser } from './writeActions';

/** The group and the message, once this person is allowed to change that message. */
async function ownMessage(
	user: SessionUser,
	groupId: string,
	messageId: string,
): Promise<{ group: Statement; message: Statement }> {
	const [group, message] = await Promise.all([getStatement(groupId), getStatement(messageId)]);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	if (!message || !isMessage(message)) throw error(404, 'Message not found');

	// In the group's own conversation, or in a branch of one of its messages.
	const inGroup =
		message.parentId === groupId || (await getStatement(message.parentId))?.parentId === groupId;
	if (!inGroup) throw error(404, 'Message not found');

	// Not even an admin changes what someone else wrote.
	if (message.creatorId !== user.uid) throw error(403, 'You can only change your own messages');

	// Someone who was banned, removed or demoted (Announcements) can no longer write here.
	const { role, communityRole, readable } = await readAccessOf(group, group.parentId, user.uid);
	if (!readable || !canPost(group, role, communityRole)) throw error(403, 'You cannot post in this group');

	return { group, message };
}

/** Saves new text for one of my messages and stamps it `editedAt`. */
export async function editMessage(
	user: SessionUser,
	groupId: string,
	messageId: string,
	text: string,
): Promise<void> {
	const body = text.trim();
	if (!body) throw error(400, 'Empty message');
	if (body.length > MAX_MESSAGE_LENGTH) throw error(400, 'Message is too long');

	const { group, message } = await ownMessage(user, groupId, messageId);
	if (message.deletedAt) throw error(409, 'This message was deleted');
	if (body === message.statement) return;

	const now = Date.now();
	const batch = adminDb.batch();
	batch.update(adminDb.collection(Collections.statements).doc(messageId), {
		statement: body,
		editedAt: now,
		lastUpdate: now,
	});
	// The chat list shows the group's latest message: keep it in step with the edit.
	const latest = group.lastSubStatements?.[0];
	if (latest?.statementId === messageId) {
		batch.update(adminDb.collection(Collections.statements).doc(groupId), {
			lastSubStatements: [{ ...latest, statement: body }, ...(group.lastSubStatements?.slice(1) ?? [])],
		});
	}
	await batch.commit();
}

/** Firestore takes at most 500 writes in a batch; stay well under. */
const CHUNK = 400;

/**
 * Deletes one of my messages, keeping its place. The text is removed from the
 * stored document (not only hidden), and from the copies of it that other
 * documents keep: quotes in replies, the group's preview, in-app notices.
 * A push that was already sent cannot be taken back.
 */
export async function deleteMessage(user: SessionUser, groupId: string, messageId: string): Promise<void> {
	const { group, message } = await ownMessage(user, groupId, messageId);
	if (message.deletedAt) throw error(409, 'This message was already deleted');

	const statements = adminDb.collection(Collections.statements);
	const now = Date.now();
	const batch = adminDb.batch();
	batch.update(statements.doc(messageId), {
		statement: '',
		deletedAt: now,
		lastUpdate: now,
		editedAt: FieldValue.delete(),
		reactions: FieldValue.delete(),
		replyTo: FieldValue.delete(),
	});
	// Without the entry the chat list falls back to the group's description.
	if (group.lastSubStatements?.some((s) => s.statementId === messageId)) {
		batch.update(statements.doc(groupId), {
			lastSubStatements: group.lastSubStatements.filter((s) => s.statementId !== messageId),
		});
	}
	await batch.commit();

	// Copies of the text elsewhere. The message is already gone for readers, so
	// a failure here is logged and does not undo the delete.
	try {
		const notices = adminDb.collection(Collections.inAppNotifications);
		const [quotes, ownNotices, branchNotices] = await Promise.all([
			statements.where('replyTo.statementId', '==', messageId).get(),
			notices.where('statementId', '==', messageId).get(),
			notices.where('parentId', '==', messageId).get(),
		]);
		const wipes = [
			...quotes.docs.map((d) => ({ ref: d.ref, data: { 'replyTo.statement': '' } })),
			...ownNotices.docs.map((d) => ({ ref: d.ref, data: { text: '' } })),
			...branchNotices.docs.map((d) => ({ ref: d.ref, data: { parentStatement: '' } })),
		];
		for (let i = 0; i < wipes.length; i += CHUNK) {
			const chunk = adminDb.batch();
			for (const { ref, data } of wipes.slice(i, i + CHUNK)) chunk.update(ref, data);
			await chunk.commit();
		}
	} catch (e) {
		console.error('[chat] copies of a deleted message not cleared:', e instanceof Error ? e.message : e);
	}
}
