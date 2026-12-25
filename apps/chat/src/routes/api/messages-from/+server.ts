/** GET ?group=&message= → { messages, myVotes }: the group's messages from just before that one up to now. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { messagesFrom } from '$lib/server/messageSearch';

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	const group = url.searchParams.get('group');
	const message = url.searchParams.get('message');
	if (!group || !message) return json({ error: 'Invalid request' }, { status: 400 });

	return json(await messagesFrom(locals.user.uid, group, message));
};
