/**
 * GET `/api/desktop-version` — the newest published version of the desktop app,
 * or null when GitHub does not say. The app asks here and not at GitHub, so that
 * GitHub learns nothing about who uses the chat.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { NEWEST_RELEASE, versionInTag } from '$lib/downloads';

const TIMEOUT_MS = 5000;

export const GET: RequestHandler = async () => {
	let version: string | null = null;
	try {
		// The page of the newest release sends us on to an address that ends in its tag.
		const answer = await fetch(NEWEST_RELEASE, {
			method: 'HEAD',
			redirect: 'manual',
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		version = versionInTag(answer.headers.get('location') ?? '');
	} catch (e) {
		console.error('[chat] newest desktop version not found:', e instanceof Error ? e.message : e);
	}

	return json(
		{ version },
		{ headers: { 'cache-control': version ? 'public, max-age=600, s-maxage=3600' : 'no-store' } },
	);
};
