/** GET `/api/screens/<key>` — the data of one messenger screen, for me. */
import { json, type RequestHandler } from '@sveltejs/kit';
import { loadScreen } from '$lib/server/screens';

export const GET: RequestHandler = async ({ locals, params }) => {
	const headers = { 'cache-control': 'private, no-store' };
	if (!locals.user) return json({ message: 'Not authenticated' }, { status: 401, headers });

	return json(await loadScreen(params.key ?? '', locals.user.uid), { headers });
};
