/** GET `/statement/<id>` — the address in Freedi's pushes. Here it is `/q/<id>`. */
import { redirect, type RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = ({ params }) => {
	throw redirect(307, `/q/${encodeURIComponent(params.id ?? '')}`);
};
