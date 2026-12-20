/** Copies the built server into `site/`, the Cloud Function that serves the shared test site. */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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

// The browser and server halves must come from the same build, or every page loads
// with dead buttons. Running `npm run check` during a build can mix them.
const idsIn = (dir, pattern) =>
	new Set(
		readdirSync(dir, { recursive: true })
			.filter((file) => file.endsWith('.js'))
			.flatMap((file) =>
				[...readFileSync(path.join(dir, file), 'utf8').matchAll(pattern)].map((match) => match[1]),
			),
	);
const browserIds = idsIn(path.join(from, 'client'), /globalThis\.__sveltekit_(\w+)/g);
const serverIds = idsIn(path.join(from, 'server'), /version_hash: "(\w+)"/g);
if (browserIds.size !== 1 || serverIds.size !== 1 || ![...browserIds].every((id) => serverIds.has(id))) {
	rmSync(to, { recursive: true, force: true });
	throw new Error('The browser and server files are from different builds. Run the build again, with nothing else running.');
}
console.info('✓ Site is ready to deploy.');
