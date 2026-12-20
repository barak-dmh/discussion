/**
 * POST `/g/[id]/react` `{ messageId, emoji }` — sets my reaction on a message,
 * or removes it when `emoji` is null.
 */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isReactionEmoji } from '$lib/groups/reactions';
import { setReaction } from '$lib/server/groupWrites';

export const POST: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) throw error(401, 'Not authenticated');
	const body: { messageId?: unknown; emoji?: unknown } | null = await request.json().catch(() => null);
	const messageId = body?.messageId;
	const emoji = body?.emoji;
	if (typeof messageId !== 'string' || !messageId || messageId.includes('/')) throw error(400, 'Missing message');
	if (emoji !== null && !isReactionEmoji(emoji)) throw error(400, 'Unknown emoji');
	await setReaction(locals.user, params.id, messageId, emoji);

	return json({ ok: true });
};
