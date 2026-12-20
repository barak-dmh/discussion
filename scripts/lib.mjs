/** Helpers shared by `npm run setup` and `npm start`. */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEY_NAME = 'firebase-key.json';
export const keyFile = path.join(root, KEY_NAME);
export const envFile = path.join(root, 'apps', 'chat', '.env.local');

/** Projects that belong to the whole team. Setup must never change them. */
export const SHARED_PROJECTS = ['freedi-test', 'wizcol-app', 'synthesistalyaron', 'delib-v3-dev'];

export function stop(message) {
	console.error(`\n✗ ${message}\n`);
	process.exit(1);
}

export function checkNode() {
	if (Number(process.versions.node.split('.')[0]) < 22) {
		stop(`You have Node ${process.versions.node}. Install Node 22 or newer from https://nodejs.org`);
	}
}

/** The project a key file belongs to, or null if the file is not a Firebase key. */
export function projectOfKey(file) {
	try {
		const key = JSON.parse(readFileSync(file, 'utf8'));

		return key.type === 'service_account' && key.private_key ? key.project_id : null;
	} catch {
		return null;
	}
}

/** The project in `.env.local`, or null if setup has not run. */
export function projectOfEnv() {
	if (!existsSync(envFile)) return null;

	return readFileSync(envFile, 'utf8').match(/^VITE_FIREBASE_PROJECT_ID=(.+)$/m)?.[1].trim() ?? null;
}
