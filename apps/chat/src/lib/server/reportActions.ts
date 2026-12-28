/** Form actions with which a member reports a message or a member, and an admin closes the reports. */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { isHideReason } from '$lib/groups/hidden';
import { messageOf, statusOf } from './groupForms';
import { dismissReports, report } from './reports';
import { requireUser } from './requireUser';

type Event = RequestEvent<{ id: string }>;

const idIn = (form: FormData): string | null => {
	const id = String(form.get('targetId') ?? '');

	return id && !id.includes('/') ? id : null;
};

export const reportActions = {
	report: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const id = idIn(form);
		const kind = form.get('kind');
		const reason = form.get('reason');
		if (!id || (kind !== 'message' && kind !== 'member') || !isHideReason(reason)) {
			return fail(400, { error: 'Missing message or reason' });
		}
		try {
			return { reported: await report(user, params.id, { kind, id }, reason, String(form.get('note') ?? '')) };
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to report') });
		}
	},
	dismiss: async ({ locals, params, url, request }: Event) => {
		const user = requireUser(locals.user, url);
		const form = await request.formData();
		const id = idIn(form);
		const seenAt = Number(form.get('seenAt'));
		if (!id || !Number.isFinite(seenAt)) return fail(400, { error: 'Missing report' });
		try {
			await dismissReports(user, params.id, id, seenAt);
		} catch (e) {
			return fail(statusOf(e), { error: messageOf(e, 'Failed to close') });
		}

		return { dismissed: true };
	},
};
