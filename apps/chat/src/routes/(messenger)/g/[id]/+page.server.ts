/** `/g/[id]` — one group: messages, composer, join/leave, join requests. */
import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { joinWithCommunity, markSeen, sendGroupMessage } from '$lib/server/groupWrites';
import { membershipActions } from '$lib/server/membershipActions';
import { messageOf, statusOf } from '$lib/server/groupForms';
import { requireUser } from '$lib/server/requireUser';
import { getStatement } from '$lib/server/conversation';

export const actions: Actions = {
	...membershipActions,
	/** Join the community and this group in one step (asked first on the page). */
	joinWithCommunity: async ({ locals, params, url }) => {
		const user = requireUser(locals.user, url);
		try {
			return { joined: await joinWithCommunity(user, params.id) };
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to join') });
		}
	},
	send: async ({ request, locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const text = String(form.get('text') ?? '');
		const replyTo = String(form.get('replyTo') ?? '') || undefined;
		try {
			await sendGroupMessage(user, params.id, text, { replyToId: replyTo });
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to send'), text });
		}

		return { sent: true };
	},
	/** Called after live messages arrive while the group is open, so the badge stays at 0. */
	seen: async ({ locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const group = await getStatement(params.id);
		if (group) await markSeen(user.uid, group);

		return { seen: true };
	},
};
