/** GET `/g/[id]/reports`: the open reports of a group. For its admins only. */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { listReports } from '$lib/server/reports';

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) throw error(401, 'Not authenticated');

	return json(await listReports(locals.user, params.id), { headers: { 'Cache-Control': 'no-store' } });
};
