/** Form actions of `/g/[id]/info` with which an admin suspends a member or ends it. */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { isHideReason } from '$lib/groups/hidden';
import { isSuspendFor } from '$lib/groups/suspensions';
import { messageOf, statusOf } from './groupForms';
import { requireUser } from './requireUser';
import { endSuspension, suspendMember } from './suspendMember';

type Event = RequestEvent<{ id: string }>;

const memberIn = (form: FormData): string | null => {
	const id = String(form.get('memberId') ?? '');

	return id && !id.includes('/') ? id : null;
};

export const suspendActions = {
	suspend: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const memberId = memberIn(form);
		const length = form.get('length');
		const reason = form.get('reason');
		if (!memberId || !isSuspendFor(length) || !isHideReason(reason)) return fail(400, { error: 'Missing member, time or reason' });
		try {
			await suspendMember(user, params.id, memberId, { length, reason, wide: form.get('wide') === 'true' });
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to suspend') });
		}

		return { suspended: memberId };
	},
	unsuspend: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const memberId = memberIn(await request.formData());
		if (!memberId) return fail(400, { error: 'Missing member' });
		try {
			await endSuspension(user, params.id, memberId);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to end the suspension') });
		}

		return { unsuspended: memberId };
	},
};
