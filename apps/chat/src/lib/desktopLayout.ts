/**
 * The desktop (two-pane) layout: which pane each messenger route belongs in,
 * and which rail tab is lit. Pure, so it can be tested without a browser.
 */

/** From this window width the chat list sits beside the conversation. Keep in step with the CSS. */
export const DESKTOP_QUERY = '(min-width: 900px)';

export type PaneKind =
	/** /chats and /communities: the list itself; on desktop the side list takes its place. */
	| 'list'
	/** /c/[id]: a community's page; on desktop it opens in the left pane. */
	| 'community'
	/** /g/[id], its branches, info and search: opens in the right pane. */
	| 'conversation';

export type RailTab = 'chats' | 'communities';

const KINDS: Record<string, PaneKind> = {
	'/(messenger)/chats': 'list',
	'/(messenger)/communities': 'list',
	'/(messenger)/c/[id]': 'community',
	'/(messenger)/g/[id]': 'conversation',
	'/(messenger)/g/[id]/info': 'conversation',
	'/(messenger)/g/[id]/search': 'conversation',
	'/(messenger)/g/[id]/b/[message]': 'conversation',
};

/** Screens not listed (new community, new group) stay one centred column on every width. */
export function paneKindOf(routeId: string | null | undefined): PaneKind | null {
	return (routeId && KINDS[routeId]) || null;
}

/**
 * The rail tab a route lights, or null when the route does not say (a
 * conversation does not tell which list I came from; the layout keeps the
 * tab I had).
 */
export function railTabFor(routeId: string | null | undefined): RailTab | null {
	if (routeId === '/(messenger)/communities' || routeId === '/(messenger)/c/[id]') return 'communities';
	if (routeId === '/(messenger)/chats') return 'chats';

	return null;
}

/** True in a browser whose window is wide enough for the two-pane layout; false on the server. */
export function isDesktopWindow(): boolean {
	return typeof matchMedia === 'function' && matchMedia(DESKTOP_QUERY).matches;
}
