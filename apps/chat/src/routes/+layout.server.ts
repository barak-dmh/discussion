/**
 * Exposes the signed-in user (from the session cookie, resolved in
 * hooks.server.ts) to the layout, so every screen knows who is signed in.
 * Do not use `url` here: then every screen change would wait for the server.
 */
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	return {
		user: locals.user,
		lang: locals.lang,
	};
};
