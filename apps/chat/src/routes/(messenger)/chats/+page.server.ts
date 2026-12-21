/** `/chats` — every group I'm in, newest activity first, with unread badges. */
import type { PageServerLoad } from './$types';
import { loadMyChats } from '$lib/server/groups';
import { requireUser } from '$lib/server/requireUser';

export const load: PageServerLoad = async ({ locals, url, depends }) => {
	// NotificationListener reloads this when a message arrives in one of my groups.
	depends('chat:unread');
	const user = requireUser(locals.user, url);

	return { chats: await loadMyChats(user.uid), uid: user.uid };
};
