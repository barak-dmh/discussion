/** POST { statementId, reset? } → the link to invite people with: { path, direct, canReset }. */
import { error, isHttpError, json, type RequestHandler } from '@sveltejs/kit';
import { getInviteLink } from '$lib/server/invites';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Not authenticated' }, { status: 401 });
	try {
		const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
		const { statementId, reset } = body ?? {};
		if (typeof statementId !== 'string' || !statementId || statementId.includes('/')) {
			throw error(400, 'Invalid request');
		}

		return json(await getInviteLink(locals.user, statementId, { reset: reset === true }));
	} catch (e) {
		if (isHttpError(e)) return json({ error: e.body.message }, { status: e.status });
		console.error('[chat] invite link failed:', e);

		return json({ error: 'Failed' }, { status: 500 });
	}
};
