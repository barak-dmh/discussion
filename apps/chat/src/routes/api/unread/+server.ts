/**
 * GET `/api/unread` — my unread messages in all groups, and which groups those
 * are. `?reading=<groupId>`: that group is open and focused, so it doesn't count.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { loadUnread } from '$lib/server/groups';

export const GET: RequestHandler = async ({ locals, url }) => {
	const headers = { 'cache-control': 'private, no-store' };
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401, headers });

	const reading = url.searchParams.get('reading') ?? undefined;

	return json(await loadUnread(locals.user.uid, reading), { headers });
};
