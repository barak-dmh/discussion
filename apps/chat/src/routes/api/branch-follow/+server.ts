/**
 * How I hear about one branch.
 *  GET  ?group=&message=                    → { state: instant | daily | off | none }
 *  POST { group, message, choice }          — choice: instant | daily | off
 */
import { error, isHttpError, json, type RequestHandler } from '@sveltejs/kit';
import { isBranchChoice } from '$lib/groups/branchFollow';
import { getBranchFollow, setBranchFollow } from '$lib/server/branchFollow';

function failure(e: unknown) {
	if (isHttpError(e)) return json({ error: e.body.message }, { status: e.status });

	return json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 500 });
}

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	const group = url.searchParams.get('group') ?? '';
	const message = url.searchParams.get('message') ?? '';
	try {
		return json({ state: await getBranchFollow(locals.user, group, message) });
	} catch (e) {
		return failure(e);
	}
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	try {
		const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
		const { group, message, choice } = body ?? {};
		if (typeof group !== 'string' || typeof message !== 'string' || !isBranchChoice(choice)) {
			throw error(400, 'Invalid request');
		}
		await setBranchFollow(locals.user, group, message, choice);

		return json({ state: choice });
	} catch (e) {
		return failure(e);
	}
};
