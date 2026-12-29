/** `/g/[id]` — one group: messages, composer, join/leave, join requests. */
import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { joinWithCommunity, markSeen, sendGroupMessage } from '$lib/server/groupWrites';
import { membershipActions } from '$lib/server/membershipActions';
import { parseMentions } from '$lib/groups/mentions';
import { parseNewId } from '$lib/groups/pending';
import type { LastMessage } from '$lib/groups/slowMode';
import { messageOf, statusOf } from '$lib/server/groupForms';
import { hideActions } from '$lib/server/hideActions';
import { reportActions } from '$lib/server/reportActions';
import { deleteMessage, editMessage } from '$lib/server/messageEdit';
import { requireUser } from '$lib/server/requireUser';
import { lastMessageIn } from '$lib/server/slowMode';
import { getStatement } from '$lib/server/conversation';

export const actions: Actions = {
	...hideActions,
	...reportActions,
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
		let lastMessage: LastMessage;
		try {
			lastMessage = await sendGroupMessage(user, params.id, text, {
				id: parseNewId(form.get('newId')),
				replyToId: replyTo,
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
	/** Called after live messages arrive while the group is open, so the badge stays at 0. */
	seen: async ({ locals, params, url }) => {
		const user = requireUser(locals.user, url);
		const group = await getStatement(params.id);
		if (group) await markSeen(user.uid, group);

		return { seen: true };
	},
};
