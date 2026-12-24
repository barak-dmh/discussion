/** `/chats` — every group I'm in, newest activity first, with unread badges. */
import type { PageLoad } from './$types';
import { isDesktopWindow } from '$lib/desktopLayout';
import { loadScreen } from '$lib/screens';

/** On desktop the layout has loaded this list already for the side pane: reuse it. */
async function fromSidePane(event: Parameters<PageLoad>[0]) {
	if (!isDesktopWindow()) return null;
	const { side } = await event.parent();

	return side ? { uid: side.uid, chats: side.chats, fromMemory: false } : null;
}

export const load: PageLoad = async (event) => {
	// NotificationListener reloads this when a message arrives in one of my groups.
	event.depends('chat:unread');

	return (await fromSidePane(event)) ?? loadScreen('chats', event);
};
