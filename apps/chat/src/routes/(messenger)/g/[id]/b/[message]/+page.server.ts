/** `/g/[id]/b/[message]` — a branch: one message of the group and the replies to it. */
import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { sendGroupMessage } from '$lib/server/groupWrites';
import { parseMentions } from '$lib/groups/mentions';
import { parseNewId } from '$lib/groups/pending';
import type { LastMessage } from '$lib/groups/slowMode';
import { messageOf, statusOf } from '$lib/server/groupForms';
import { hideActions } from '$lib/server/hideActions';
import { reportActions } from '$lib/server/reportActions';
import { deleteMessage, editMessage } from '$lib/server/messageEdit';
import { requireUser } from '$lib/server/requireUser';
import { lastMessageIn } from '$lib/server/slowMode';

export const actions: Actions = {
	...hideActions,
	...reportActions,
	send: async ({ request, locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const text = String(form.get('text') ?? '');
		const replyToId = String(form.get('replyTo') ?? '') || undefined;
		let lastMessage: LastMessage;
		try {
			lastMessage = await sendGroupMessage(user, params.id, text, {
				id: parseNewId(form.get('newId')),
				replyToId,
				branchOf: params.message,
				mentions: parseMentions(form.get('mentions')),
			});
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to send'), text, ...lastMessageIn(e) });
		}

		return { sent: true, lastMessage };
	},
	/** Delete one of my own messages (the server checks it is mine). */
	delete: async ({ request, locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const messageId = String((await request.formData()).get('messageId') ?? '');
		try {
			await deleteMessage(user, params.id, messageId);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to delete') });
		}

		return { deleted: true };
	},
	/** Change the text of one of my own messages (the server checks it is mine). */
	edit: async ({ request, locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const text = String(form.get('text') ?? '');
		const messageId = String(form.get('messageId') ?? '');
		try {
			await editMessage(user, params.id, messageId, text, parseMentions(form.get('mentions')));
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to save'), text });
		}

		return { edited: true };
	},
};
