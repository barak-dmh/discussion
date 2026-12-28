/**
 * Changing your own message in a group or a branch (admin SDK, like every write).
 * Only the writer may, and there is no time limit. Questions (/q) are not
 * groups, so their messages are never reached from here.
 */
import { error } from "@sveltejs/kit";
import { Collections } from "@freedi/shared-types";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import type { Statement } from "@freedi/shared-types";
import { adminDb } from "./firebaseAdmin";
import { getStatement } from "./conversation";
import { readAccessOf } from "./groups";
import { MAX_MESSAGE_LENGTH } from "./groupWrites";
import { checkMentions, mentionAudience, tellMentioned } from "./mentions";
import { canPost, isGroup, isMessage } from "$lib/groups/model";
import type { Mention } from "$lib/groups/mentions";
import { isHidden } from "$lib/groups/hidden";
import {
  descriptionOf,
  fullText,
  splitMessage,
} from "$lib/groups/messageText";
import {
  readParagraphs,
  withLines,
  writeParagraphs,
  type StoredParagraph,
} from "./messageBody";
import { refuseSuspended } from "./suspensions";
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

/** The texts of messages that an admin hid (`messageHide.ts`). */
export const HIDDEN = "chatHidden";

type Preview = NonNullable<Statement["lastSubStatements"]>;

/**
 * Inside a transaction: reads the message and the documents that keep a copy of
 * it in `lastSubStatements` (its parent, and the group when that is a branch
 * root), refuses a message that was deleted meanwhile, then lets `change` say
 * what to write. Reading fresh here is what stops an edit that started before a
 * delete from writing the text back, and a preview rewrite from undoing a
 * message sent in between. A hidden message is refused too, by its mark and by
 * the server's own record: the record is erased one day, and the writer could
 * take the mark off. `hideAgain` lets a message through whose mark is off.
 * `also` writes in the same transaction, given the paragraphs of the message.
 */
export async function changeInTransaction(
  groupId: string,
  messageId: string,
  change: (
    message: Statement,
    preview: (list: Preview) => Preview,
  ) => Record<string, unknown>,
  previewOf: (entry: Preview[number]) => Preview[number] | null,
  also: (
    tx: Transaction,
    message: Statement,
    paragraphs: StoredParagraph[],
    hidden: unknown,
  ) => void,
  { hideAgain = false }: { hideAgain?: boolean } = {},
): Promise<string[]> {
  const statements = adminDb.collection(Collections.statements);
  return adminDb.runTransaction(async (tx) => {
    const messageRef = statements.doc(messageId);
    const message = (await tx.get(messageRef)).data() as Statement | undefined;
    if (!message) throw error(404, "Message not found");
    if (message.deletedAt) throw error(409, "This message was deleted");
    const hidden = (
      await tx.get(adminDb.collection(HIDDEN).doc(messageId))
    ).data();
    if (isHidden(message) || (hidden && !hideAgain))
      throw error(409, "This message was hidden by an admin");

    // A branch reply is kept on its root message; a group message on the group.
    const holderIds = [...new Set([message.parentId, groupId])];
    const holders = await Promise.all(
      holderIds.map(async (id) => ({
        id,
        doc: (await tx.get(statements.doc(id))).data() as Statement | undefined,
      })),
    );

    const paragraphs = await readParagraphs(tx, messageId);

    const rewrite = (list: Preview): Preview =>
      list.flatMap((entry) =>
        entry.statementId === messageId ? (previewOf(entry) ?? []) : [entry],
      );
    tx.update(messageRef, change(message, rewrite));
    also(tx, message, paragraphs, hidden);
    for (const { id, doc } of holders) {
      const list = doc?.lastSubStatements;
      if (list?.some((entry) => entry.statementId === messageId)) {
        tx.update(statements.doc(id), { lastSubStatements: rewrite(list) });
      }
    }

    return paragraphs.map(({ ref }) => ref.id);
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
  // Deleting stays open to them: that only takes words back.
  await refuseSuspended(user.uid, [groupId, group.parentId]);
  if (message.deletedAt) throw error(409, "This message was deleted");
  if (body === fullText((await withLines([message]))[0])) return;
  const { title, paragraphs } = splitMessage(body);
  const description = descriptionOf(paragraphs);

  const mentions = await checkMentions(
    body,
    claimed,
    groupId,
    message.mentions,
  );
  const now = Date.now();
  await changeInTransaction(
    groupId,
    messageId,
    () => ({
      statement: title,
      description: description || FieldValue.delete(),
      editedAt: now,
      lastUpdate: now,
      mentions: mentions.length ? mentions : FieldValue.delete(),
    }),
    ({ description: _, ...entry }) => ({
      ...entry,
      statement: title,
      ...(description ? { description } : {}),
    }),
    (tx, fresh, stored) => writeParagraphs(tx, fresh, paragraphs, stored),
  );

  // Whoever was tagged before the edit was told then.
  const before = new Set(message.mentions?.map((m) => m.uid));
  const added = mentions.filter((m) => !before.has(m.uid));
  if (added.length === 0) return;
  try {
    const branch =
      message.parentId === groupId ? null : await getStatement(message.parentId);
    await tellMentioned(
      { ...message, statement: title, description },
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

  const now = Date.now();
  // Without its entry the chat list falls back to the group's description.
  const paragraphIds = await changeInTransaction(
    groupId,
    messageId,
    () => ({
      statement: "",
      description: FieldValue.delete(),
      deletedAt: now,
      lastUpdate: now,
      editedAt: FieldValue.delete(),
      reactions: FieldValue.delete(),
      mentions: FieldValue.delete(),
      replyTo: FieldValue.delete(),
    }),
    () => null,
    (tx, _, stored) => {
      for (const { ref } of stored) tx.delete(ref);
    },
  );

  await setCopies(messageId, "", paragraphIds);
}

/** As long as a quote may be (`sendGroupMessage`). */
export const QUOTE_LENGTH = 140;

/**
 * Changes the copies of a message's text elsewhere: empty when the message is
 * gone, its words when it comes back. Then only the quotes get them: old notices
 * stay empty. Freedi's functions may have made a notice of a paragraph too. The
 * message itself has changed already, so a failure here is logged and undoes
 * nothing.
 */
export async function setCopies(
  messageId: string,
  text: string,
  paragraphIds: string[] = [],
): Promise<void> {
  const statements = adminDb.collection(Collections.statements);
  try {
    const notices = adminDb.collection(Collections.inAppNotifications);
    const about = [messageId, ...paragraphIds];
    const [quotes, branchNotices, ...ownNotices] = await Promise.all([
      statements.where("replyTo.statementId", "==", messageId).get(),
      ...(text
        ? []
        : [
            notices.where("parentId", "==", messageId).get(),
            ...about.map((id) => notices.where("statementId", "==", id).get()),
          ]),
    ]);
    const wipes = [
      ...quotes.docs.map((d) => ({
        ref: d.ref,
        data: { "replyTo.statement": text.slice(0, QUOTE_LENGTH) },
      })),
      ...ownNotices.flatMap((found) =>
        found.docs.map((d) => ({ ref: d.ref, data: { text: "" } })),
      ),
      ...(branchNotices?.docs ?? []).map((d) => ({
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
      "[chat] copies of a message not changed:",
      e instanceof Error ? e.message : e,
    );
  }
}
