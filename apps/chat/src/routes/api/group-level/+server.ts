/**
 * What I hear from one group.
 *  GET  ?group=            → { level: all | mentions | none }
 *  POST { group, level }
 */
import { error, isHttpError, json, type RequestHandler } from '@sveltejs/kit';
import { isGroupLevel } from '$lib/groups/groupLevel';
import { getGroupLevel, setGroupLevel } from '$lib/server/groupLevel';

function failure(e: unknown) {
	if (isHttpError(e)) return json({ error: e.body.message }, { status: e.status });

	return json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 500 });
}

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	try {
		const group = url.searchParams.get('group');
		if (!group) throw error(400, 'Invalid request');

		return json({ level: await getGroupLevel(locals.user, group) });
	} catch (e) {
		return failure(e);
	}
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	try {
		const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
		const { group, level } = body ?? {};
		if (typeof group !== 'string' || !group || !isGroupLevel(level)) throw error(400, 'Invalid request');
		await setGroupLevel(locals.user, group, level);

		return json({ level });
	} catch (e) {
		return failure(e);
	}
};
