/** `/chats` — every group I'm in, newest activity first, with unread badges. */
import type { PageLoad } from './$types';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = (event) => {
	// NotificationListener reloads this when a message arrives in one of my groups.
	event.depends('chat:unread');

	return loadScreen('chats', event);
};
