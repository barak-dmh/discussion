/** GET `/api/unread` — my unread messages in all groups, and which groups those are. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { loadUnread } from '$lib/server/groups';

export const GET: RequestHandler = async ({ locals }) => {
	const headers = { 'cache-control': 'private, no-store' };
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401, headers });

	return json(await loadUnread(locals.user.uid), { headers });
};
