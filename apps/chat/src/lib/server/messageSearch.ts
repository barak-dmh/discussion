/**
 * Searching messages, in one group or in all of mine. Firestore has no text
 * search, so the newest messages are read and compared here.
 * shortcut: every search reads up to these many messages; move to a search service when groups outgrow them.
 */
import { error } from '@sveltejs/kit';
import { Collections } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { isAnnouncements, isGroup, isMessage } from '$lib/groups/model';
import { fullText } from '$lib/groups/messageText';
import { MIN_QUERY, cleanQuery, snippetOf, type FoundMessage } from '$lib/groups/search';
import type { Votes } from '$lib/groups/votes';
import { getStatement, toStatement, withTimeout } from './conversation';
import { adminDb } from './firebaseAdmin';
import { loadMyChats, readAccessOf } from './groups';
import { withLines } from './messageBody';
import { votesOf } from './messageVotes';

const IN_ONE_GROUP = 2000;
const IN_EACH_GROUP = 300;
const MAX_GROUPS = 30;
const MAX_RESULTS = 50;
const MAX_IDS_PER_QUERY = 30;
/** Shown above the message that a result opens. */
const CONTEXT = 30;

/** All that is needed to compare and show a message, so that the rest is not sent. */
const FIELDS = [
	'statementId',
	'statement',
	'description',
	'statementType',
	'parentId',
	'hide',
	'createdAt',
	'creator.displayName',
	'descendantMessageCount',
] as const;

const statements = () => adminDb.collection(Collections.statements);

async function readable(group: Statement, uid: string): Promise<boolean> {
	return !group.hide && (await readAccessOf(group, group.parentId, uid)).readable;
}

/** The newest messages of a group, and the replies in their branches. */
async function messagesOf(groupId: string, limit: number): Promise<Statement[]> {
	const snap = await withTimeout(
		statements().where('parentId', '==', groupId).orderBy('createdAt', 'desc').limit(limit).select(...FIELDS).get(),
		'search messages',
	);
	const messages = snap.docs.map((d) => d.data() as Statement).filter(isMessage);

	const roots = messages.filter((m) => (m.descendantMessageCount ?? 0) > 0).map((m) => m.statementId);
	const asked = [];
	for (let i = 0; i < roots.length; i += MAX_IDS_PER_QUERY) {
		const ids = roots.slice(i, i + MAX_IDS_PER_QUERY);
		asked.push(statements().where('parentId', 'in', ids).limit(limit).select(...FIELDS).get());
	}
	const replies = await withTimeout(Promise.all(asked), 'search replies');

	return withLines([...messages, ...replies.flatMap((s) => s.docs.map((d) => d.data() as Statement)).filter(isMessage)]);
}

/** Newest first. Without a group: in the groups I am in, the most active ones. */
export async function searchMessages(uid: string, text: string, groupId?: string): Promise<FoundMessage[]> {
	const query = cleanQuery(text);
	if (query.length < MIN_QUERY) return [];

	let groups: Statement[];
	if (groupId) {
		const group = await getStatement(groupId);
		if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
		if (!(await readable(group, uid))) throw error(403, 'Not allowed');
		groups = [group];
	} else {
		const mine = (await loadMyChats(uid)).slice(0, MAX_GROUPS).map((row) => row.group);
		const allowed = await Promise.all(mine.map((group) => readable(group, uid)));
		groups = mine.filter((_, i) => allowed[i]);
	}

	const found = await Promise.all(
		groups.map(async (group) =>
			(await messagesOf(group.statementId, groupId ? IN_ONE_GROUP : IN_EACH_GROUP)).flatMap((message): FoundMessage[] => {
				const snippet = snippetOf(fullText(message), query);
				if (!snippet) return [];

				return [
					{
						messageId: message.statementId,
						groupId: group.statementId,
						groupName: group.statement,
						isAnnouncements: isAnnouncements(group),
						branchOf: message.parentId === group.statementId ? null : message.parentId,
						writer: message.creator?.displayName ?? '',
						createdAt: message.createdAt,
						snippet,
					},
				];
			}),
		),
	);

	return found
		.flat()
		.sort((a, b) => b.createdAt - a.createdAt)
		.slice(0, MAX_RESULTS);
}

/** A group's messages from a little before this one up to now, for opening the chat there. */
export async function messagesFrom(
	uid: string,
	groupId: string,
	messageId: string,
): Promise<{ messages: Statement[]; myVotes: Votes }> {
	const [group, target] = await Promise.all([getStatement(groupId), getStatement(messageId)]);
	if (!group || !isGroup(group)) throw error(404, 'Group not found');
	if (!(await readable(group, uid))) throw error(403, 'Not allowed');
	if (!target || !isMessage(target) || target.parentId !== groupId) throw error(404, 'Message not found');

	const newestFirst = statements().where('parentId', '==', groupId).orderBy('createdAt', 'desc');
	const [after, before] = await withTimeout(
		Promise.all([
			newestFirst.where('createdAt', '>=', target.createdAt).limit(IN_ONE_GROUP).get(),
			newestFirst.where('createdAt', '<', target.createdAt).limit(CONTEXT).get(),
		]),
		'messages from',
	);
	const messages = await withLines(
		[...after.docs, ...before.docs]
			.map((d) => toStatement(d.data()))
			.filter(isMessage)
			.reverse(),
	);

	return { messages, myVotes: await votesOf(uid, messages) };
}
