/** `/join/[token]` — an invite link or QR: shows what it is to, and joins with one press. */
import { fail, isHttpError, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { messageOf, statusOf } from '$lib/server/groupForms';
import { acceptInvite, viewInvite, type InviteView } from '$lib/server/invites';
import { requireUser } from '$lib/server/requireUser';

export const load: PageServerLoad = async ({ locals, params }) => {
	let invite: InviteView | null = null;
	try {
		invite = await viewInvite(params.token, locals.user?.uid ?? null);
	} catch (e) {
		// A reset or mistyped link gets a friendly page, not an error screen.
		if (!isHttpError(e, 404)) throw e;
	}
	if (invite?.isMember) throw redirect(303, invite.path);

	return { invite };
};

export const actions: Actions = {
	default: async ({ locals, params, url }) => {
		const user = requireUser(locals.user, url);
		let path: string;
		try {
			path = await acceptInvite(user, params.token);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to join') });
		}
		throw redirect(303, path);
	},
};
