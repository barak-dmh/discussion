/** Form actions of `/g/[id]/info` with which an admin removes a member for good or undoes it. */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { isHideReason } from '$lib/groups/hidden';
import { messageOf, statusOf } from './groupForms';
import { removeMember, undoRemoval } from './removeMember';
import { requireUser } from './requireUser';

type Event = RequestEvent<{ id: string }>;

const memberIn = (form: FormData): string | null => {
	const id = String(form.get('memberId') ?? '');

	return id && !id.includes('/') ? id : null;
};

export const removeActions = {
	remove: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const memberId = memberIn(form);
		const reason = form.get('reason');
		if (!memberId || !isHideReason(reason)) return fail(400, { error: 'Missing member or reason' });
		try {
			await removeMember(user, params.id, memberId, { reason, wide: form.get('wide') === 'true' });
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to remove') });
		}

		return { removed: memberId };
	},
	undoRemove: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const memberId = memberIn(await request.formData());
		if (!memberId) return fail(400, { error: 'Missing member' });
		try {
			await undoRemoval(user, params.id, memberId);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to undo the removal') });
		}

		return { undone: memberId };
	},
};
