/** Copies the built server into `site/`, the Cloud Function that serves the shared test site. */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'apps', 'chat', 'build');
const to = path.join(root, 'site', 'chat-build');

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
// `client/` is served by Firebase Hosting, so it stays out of the function.
for (const entry of ['handler.js', 'env.js', 'shims.js', 'server']) {
	const source = path.join(from, entry);
	if (!existsSync(source)) throw new Error(`Missing ${source}. Build the chat first.`);
	cpSync(source, path.join(to, entry), { recursive: true });
}
console.info('✓ Site is ready to deploy.');
