/** Form action of `/g/[id]/info` with which an admin sets slow mode. */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { isSlowModeSeconds } from '$lib/groups/slowMode';
import { setSlowMode } from './groupAdmin';
import { messageOf, statusOf } from './groupForms';
import { requireUser } from './requireUser';

type Event = RequestEvent<{ id: string }>;

export const slowModeActions = {
	slowMode: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const value = (await request.formData()).get('seconds');
		const seconds = typeof value === 'string' && value ? Number(value) : NaN;
		if (!isSlowModeSeconds(seconds)) return fail(400, { error: 'Unknown time' });
		try {
			await setSlowMode(user, params.id, seconds);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to change slow mode') });
		}

		return { slowMode: seconds };
	},
};
