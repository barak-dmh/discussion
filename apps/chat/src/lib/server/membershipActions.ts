/**
 * Form actions shared by `/c/[id]` and `/g/[id]`: join, leave, approve, reject,
 * and for admins: rename, and choose who else is an admin.
 * Each acts on the page's own statement (`params.id`).
 */
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { rename, setAdmin } from './groupAdmin';
import { answerJoinRequest, join, leave } from './groupWrites';
import { messageOf, statusOf } from './groupForms';
import { requireUser } from './requireUser';

type Event = RequestEvent<{ id: string }>;

export const membershipActions = {
	join: async ({ locals, params, url }: Event) => {
		const user = requireUser(locals.user, url);
		try {
			return { joined: await join(user, params.id) };
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to join') });
		}
	},
	leave: async ({ locals, params, url }: Event) => {
		const user = requireUser(locals.user, url);
		try {
			await leave(user, params.id);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to leave') });
		}
		throw redirect(303, '/chats');
	},
	approve: async ({ locals, params, url, request }: Event) => answer(locals.user, params.id, url, request, true),
	reject: async ({ locals, params, url, request }: Event) => answer(locals.user, params.id, url, request, false),
	rename: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const name = String((await request.formData()).get('name') ?? '');
		try {
			await rename(user, params.id, name);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to rename') });
		}

		return { renamed: true };
	},
	setAdmin: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const memberId = String(form.get('memberId') ?? '');
		const admin = form.get('admin');
		if (!memberId || (admin !== 'true' && admin !== 'false')) return fail(400, { error: 'Missing member' });
		try {
			await setAdmin(user, params.id, memberId, admin === 'true');
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to change admin') });
		}

		return { changed: memberId };
	},
};

async function answer(
	sessionUser: App.Locals['user'],
	statementId: string,
	url: URL,
	request: Request,
	approve: boolean,
) {
	const user = requireUser(sessionUser, url);
	const memberId = String((await request.formData()).get('memberId') ?? '');
	if (!memberId) return fail(400, { error: 'Missing member' });
	try {
		await answerJoinRequest(user, statementId, memberId, approve);
	} catch (e) {
		return fail(statusOf(e), { error: messageOf(e, 'Failed to answer request') });
	}

	return { answered: memberId };
}
