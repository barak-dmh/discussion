/** POST `/g/[id]/vote` `{ messageId, vote }` — 1 agrees with a message, -1 disagrees, 0 takes the vote back. */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isVote } from '$lib/groups/votes';
import { setVote } from '$lib/server/messageVotes';

export const POST: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) throw error(401, 'Not authenticated');
	const body: { messageId?: unknown; vote?: unknown } | null = await request.json().catch(() => null);
	const messageId = body?.messageId;
	const vote = body?.vote;
	if (typeof messageId !== 'string' || !messageId || messageId.includes('/')) throw error(400, 'Missing message');
	if (!isVote(vote)) throw error(400, 'Unknown vote');
	await setVote(locals.user, params.id, messageId, vote);

	return json({ ok: true });
};
