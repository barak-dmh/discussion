/**
 * Data for the desktop side pane. On a phone nothing extra is loaded; on a wide
 * window both lists are, so the rail can switch between them at once. The same
 * `chat:screen` and `chat:unread` invalidations that refresh the pages refresh
 * this too.
 */
import { browser } from '$app/environment';
import type { LayoutLoad } from './$types';
import { DESKTOP_QUERY } from '$lib/desktopLayout';
import { loadScreen } from '$lib/screens';

export const load: LayoutLoad = async ({ fetch, url, depends, parent, untrack }) => {
	depends('chat:unread');
	if (!browser || !matchMedia(DESKTOP_QUERY).matches) return { side: null };

	const { user } = await parent();
	if (!user) return { side: null };

	// Not tracking `url`: moving between chats must not reload the lists.
	const event = { fetch, depends, url: untrack(() => url) };
	try {
		const [chats, communities] = await Promise.all([
			loadScreen('chats', event),
			loadScreen('communities', event),
		]);

		return { side: { uid: chats.uid, chats: chats.chats, communities: communities.communities } };
	} catch {
		// The page itself shows the error or sends me to sign in; the side pane stays empty.
		return { side: null };
	}
};
