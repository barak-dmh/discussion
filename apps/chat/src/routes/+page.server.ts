/** `/` opens the Chats screen. Signed-out visitors are sent to sign in from there. */
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	throw redirect(303, '/chats');
};
