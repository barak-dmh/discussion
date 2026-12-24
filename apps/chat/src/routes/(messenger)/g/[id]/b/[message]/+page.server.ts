/** `/g/[id]/b/[message]` — a branch: one message of the group and the replies to it. */
import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { sendGroupMessage } from '$lib/server/groupWrites';
import { messageOf, statusOf } from '$lib/server/groupForms';
import { requireUser } from '$lib/server/requireUser';

export const actions: Actions = {
	send: async ({ request, locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const text = String(form.get('text') ?? '');
		const replyToId = String(form.get('replyTo') ?? '') || undefined;
		try {
			await sendGroupMessage(user, params.id, text, { replyToId, branchOf: params.message });
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to send'), text });
		}

		return { sent: true };
	},
};
