import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = async (event) => {
	const group = await loadScreen(`g/${event.params.id}`, event);
	// Non-members see the join screen on the conversation page instead.
	if (!group.canRead) throw redirect(303, `/g/${event.params.id}`);

	return group;
};
