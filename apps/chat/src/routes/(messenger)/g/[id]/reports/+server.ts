/** GET `/g/[id]/reports`: the open reports of a group, and what its admins did. For its admins only. */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { viewModeration } from '$lib/server/reports';

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) throw error(401, 'Not authenticated');

	return json(await viewModeration(locals.user, params.id), { headers: { 'Cache-Control': 'no-store' } });
};
