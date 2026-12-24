/** `/communities` — the communities I'm in. */
import type { PageLoad } from './$types';
import { isDesktopWindow } from '$lib/desktopLayout';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = async (event) => {
	// On desktop the layout has loaded this list already for the side pane: reuse it.
	if (isDesktopWindow()) {
		const { side } = await event.parent();
		if (side) return { uid: side.uid, communities: side.communities, fromMemory: false };
	}

	return loadScreen('communities', event);
};
