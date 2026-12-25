/** GET ?q=[&group=] → { found: FoundMessage[] }: messages with these words, in one group or in all of mine. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { searchMessages } from '$lib/server/messageSearch';

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	const query = url.searchParams.get('q') ?? '';
	const group = url.searchParams.get('group') || undefined;

	return json({ found: await searchMessages(locals.user.uid, query, group) });
};
