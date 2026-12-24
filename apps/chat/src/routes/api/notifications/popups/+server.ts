/**
 * GET — which pop-ups the signed-in person wants inside the app
 * (`{ inApp, quiet }`, see `$lib/server/popUpRules`).
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { popUpRulesOf } from '$lib/server/popUpRules';

export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.user;
	if (!user) return json({ error: 'Not authenticated' }, { status: 401 });

	try {
		return json(await popUpRulesOf(user.uid));
	} catch (e) {
		return json(
			{ error: e instanceof Error ? e.message : 'Failed to read notification choices' },
			{ status: 500 },
		);
	}
};
