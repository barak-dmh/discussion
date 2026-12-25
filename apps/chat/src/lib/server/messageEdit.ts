/**
 * Changing your own message in a group or a branch (admin SDK, like every write).
 * Only the writer may, and there is no time limit. Questions (/q) are not
 * groups, so their messages are never reached from here.
 */
import { error } from "@sveltejs/kit";
import { Collections } from "@freedi/shared-types";
import { FieldValue } from "firebase-admin/firestore";
import type { Statement } from "@freedi/shared-types";
import { adminDb } from "./firebaseAdmin";
import { getStatement } from "./conversation";
import { readAccessOf } from "./groups";
import { MAX_MESSAGE_LENGTH } from "./groupWrites";
import { checkMentions, mentionAudience, tellMentioned } from "./mentions";
import { canPost, isGroup, isMessage } from "$lib/groups/model";
import type { Mention } from "$lib/groups/mentions";
import type { SessionUser } from "./writeActions";

/** The group and the message, once this person is allowed to change that message. */
async function ownMessage(
  user: SessionUser,
  groupId: string,
  messageId: string,
): Promise<{ group: Statement; message: Statement }> {
  const [group, message] = await Promise.all([
    getStatement(groupId),
    getStatement(messageId),
  ]);
  if (!group || !isGroup(group) || group.hide)
    throw error(404, "Group not found");
  if (!message || !isMessage(message)) throw error(404, "Message not found");

  // In the group's own conversation, or in a branch of one of its messages.
  const inGroup =
    message.parentId === groupId ||
    (await getStatement(message.parentId))?.parentId === groupId;
  if (!inGroup) throw error(404, "Message not found");

  // Not even an admin changes what someone else wrote.
  if (message.creatorId !== user.uid)
    throw error(403, "You can only change your own messages");

  // Someone who was banned, removed or demoted (Announcements) can no longer write here.
  const { role, communityRole, readable } = await readAccessOf(
    group,
    group.parentId,
    user.uid,
  );
  if (!readable || !canPost(group, role, communityRole))
    throw error(403, "You cannot post in this group");

  return { group, message };
}

type Preview = NonNullable<Statement["lastSubStatements"]>;

/**
 * Inside a transaction: reads the message and the documents that keep a copy of
 * it in `lastSubStatements` (its parent, and the group when that is a branch
 * root), refuses a message that was deleted meanwhile, then lets `change` say
 * what to write. Reading fresh here is what stops an edit that started before a
 * delete from writing the text back, and a preview rewrite from undoing a
 * message sent in between.
 */
async function changeInTransaction(
  groupId: string,
  messageId: string,
  change: (
    message: Statement,
    preview: (list: Preview) => Preview,
  ) => Record<string, unknown>,
  previewOf: (entry: Preview[number]) => Preview[number] | null,
): Promise<void> {
  const statements = adminDb.collection(Collections.statements);
  await adminDb.runTransaction(async (tx) => {
    const messageRef = statements.doc(messageId);
    const message = (await tx.get(messageRef)).data() as Statement | undefined;
    if (!message) throw error(404, "Message not found");
    if (message.deletedAt) throw error(409, "This message was deleted");

    // A branch reply is kept on its root message; a group message on the group.
    const holderIds = [...new Set([message.parentId, groupId])];
    const holders = await Promise.all(
      holderIds.map(async (id) => ({
        id,
        doc: (await tx.get(statements.doc(id))).data() as Statement | undefined,
      })),
    );

    const rewrite = (list: Preview): Preview =>
      list.flatMap((entry) =>
        entry.statementId === messageId ? (previewOf(entry) ?? []) : [entry],
      );
    tx.update(messageRef, change(message, rewrite));
    for (const { id, doc } of holders) {
      const list = doc?.lastSubStatements;
      if (list?.some((entry) => entry.statementId === messageId)) {
        tx.update(statements.doc(id), { lastSubStatements: rewrite(list) });
      }
    }
  });
}

/** Saves new text for one of my messages and stamps it `editedAt`. */
export async function editMessage(
  user: SessionUser,
  groupId: string,
  messageId: string,
  text: string,
  claimed: Mention[] = [],
): Promise<void> {
  const body = text.trim();
  if (!body) throw error(400, "Empty message");
  if (body.length > MAX_MESSAGE_LENGTH) throw error(400, "Message is too long");

  const { group, message } = await ownMessage(user, groupId, messageId);
  if (message.deletedAt) throw error(409, "This message was deleted");
  if (body === message.statement) return;

  const mentions = await checkMentions(body, claimed, groupId);
  const now = Date.now();
  await changeInTransaction(
    groupId,
    messageId,
    () => ({
      statement: body,
      editedAt: now,
      lastUpdate: now,
      mentions: mentions.length ? mentions : FieldValue.delete(),
    }),
    (entry) => ({ ...entry, statement: body }),
  );

  // Whoever was tagged before the edit was told then.
  const before = new Set(message.mentions?.map((m) => m.uid));
  const added = mentions.filter((m) => !before.has(m.uid));
  if (added.length === 0) return;
  try {
    const branch =
      message.parentId === groupId ? null : await getStatement(message.parentId);
    await tellMentioned(
      { ...message, statement: body },
      group,
      await mentionAudience(added, user.uid, groupId),
      { branch, edited: true },
    );
  } catch (e) {
    // The edit is saved: only the notice failed.
    console.error(
      "[chat] tagged people not told:",
      e instanceof Error ? e.message : e,
    );
  }
}

/** Firestore takes at most 500 writes in a batch; stay well under. */
const CHUNK = 400;

/**
 * Deletes one of my messages, keeping its place. The text is removed from the
 * stored document (not only hidden), and from the copies of it that other
 * documents keep: quotes in replies, the group's preview, in-app notices.
 * A push that was already sent cannot be taken back.
 */
export async function deleteMessage(
  user: SessionUser,
  groupId: string,
  messageId: string,
): Promise<void> {
  const { message } = await ownMessage(user, groupId, messageId);
  if (message.deletedAt) throw error(409, "This message was already deleted");

  const statements = adminDb.collection(Collections.statements);
  const now = Date.now();
  // Without its entry the chat list falls back to the group's description.
  await changeInTransaction(
    groupId,
    messageId,
    () => ({
      statement: "",
      deletedAt: now,
      lastUpdate: now,
      editedAt: FieldValue.delete(),
      reactions: FieldValue.delete(),
      mentions: FieldValue.delete(),
      replyTo: FieldValue.delete(),
    }),
    () => null,
  );

  // Copies of the text elsewhere. The message is already gone for readers, so
  // a failure here is logged and does not undo the delete.
  try {
    const notices = adminDb.collection(Collections.inAppNotifications);
    const [quotes, ownNotices, branchNotices] = await Promise.all([
      statements.where("replyTo.statementId", "==", messageId).get(),
      notices.where("statementId", "==", messageId).get(),
      notices.where("parentId", "==", messageId).get(),
    ]);
    const wipes = [
      ...quotes.docs.map((d) => ({
        ref: d.ref,
        data: { "replyTo.statement": "" },
      })),
      ...ownNotices.docs.map((d) => ({ ref: d.ref, data: { text: "" } })),
      ...branchNotices.docs.map((d) => ({
        ref: d.ref,
        data: { parentStatement: "" },
      })),
    ];
    for (let i = 0; i < wipes.length; i += CHUNK) {
      const chunk = adminDb.batch();
      for (const { ref, data } of wipes.slice(i, i + CHUNK))
        chunk.update(ref, data);
      await chunk.commit();
    }
  } catch (e) {
    console.error(
      "[chat] copies of a deleted message not cleared:",
      e instanceof Error ? e.message : e,
    );
  }
}
