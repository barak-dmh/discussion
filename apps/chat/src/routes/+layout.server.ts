/**
 * Exposes the signed-in user (from the session cookie, resolved in
 * hooks.server.ts) to the layout, so every screen knows who is signed in.
 */
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, url }) => {
	return {
		user: locals.user,
		pathname: url.pathname,
		lang: locals.lang,
	};
};
