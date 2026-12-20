/**
 * Serves the shared test site (freedi-test only). Wraps the built SvelteKit
 * server in one Cloud Function; Firebase Hosting sends every page request here.
 *
 * The name differs from Freedi-app's `ssrChat` on purpose, so that deploying
 * one repo can never replace the other's function.
 */
import { Readable } from 'node:stream';
import { onRequest } from 'firebase-functions/v2/https';

// Behind Hosting the server sees an internal host name, and SvelteKit would
// reject form posts as cross-site. Must be set before the handler loads.
process.env.ORIGIN ??= 'https://freedi-test-chat.web.app';

let handlerPromise;

/** Cloud Functions has already read the body, so give SvelteKit a fresh copy. */
function withReplayableBody(req) {
	if (!req.rawBody?.length) return req;

	const replay = new Readable({ read() {} });
	replay.push(req.rawBody);
	replay.push(null);

	return Object.assign(replay, {
		headers: req.headers,
		method: req.method,
		url: req.url,
		httpVersion: req.httpVersion,
		httpVersionMajor: req.httpVersionMajor,
		httpVersionMinor: req.httpVersionMinor,
		socket: req.socket,
	});
}

export const chatTestSite = onRequest(
	{ region: 'me-west1', memory: '512MiB', invoker: 'public', maxInstances: 5 },
	async (req, res) => {
		try {
			handlerPromise ??= import('./chat-build/handler.js');
			const { handler } = await handlerPromise;
			handler(withReplayableBody(req), res);
		} catch (error) {
			handlerPromise = undefined;
			console.error('[chatTestSite] failed', error);
			res.status(500).send('Internal Server Error');
		}
	},
);
