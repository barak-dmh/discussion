/**
 * Changing your own message in a group or a branch (admin SDK, like every write).
 * Only the writer may, and there is no time limit. Questions (/q) are not
 * groups, so their messages are never reached from here.
 */
import { error } from '@sveltejs/kit';
import { Collections } from '@freedi/shared-types';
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
