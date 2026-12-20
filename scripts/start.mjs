/**
 * `npm start` — runs the chat on this computer with the developer's own
 * Firebase project. Checks the setup first, so a mistake gives a clear message.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KEY_NAME, SHARED_PROJECTS, checkNode, keyFile, projectOfEnv, projectOfKey, root, stop } from './lib.mjs';
import { updateCopy } from './update.mjs';

checkNode();
updateCopy();
if (!existsSync(path.join(root, 'node_modules', 'vite'))) stop('Run this first:  npm install');

const env = { ...process.env, VITE_USE_EMULATORS: 'false' };
// Settings left over from another project must not redirect the app.
for (const name of [
	'FIRESTORE_EMULATOR_HOST',
	'FIREBASE_AUTH_EMULATOR_HOST',
	'FIREBASE_SERVICE_ACCOUNT',
	'FIREBASE_PROJECT_ID',
	'GOOGLE_APPLICATION_CREDENTIALS',
]) {
	delete env[name];
}

const project = projectOfEnv();
if (!project) stop('This copy is not connected to Firebase yet. Run this first:  npm run setup');

if (existsSync(keyFile)) {
	if (projectOfKey(keyFile) !== project) {
		stop(`${KEY_NAME} and your settings are from different projects. Run:  npm run setup`);
	}
	env.GOOGLE_APPLICATION_CREDENTIALS = keyFile;
} else if (existsSync(gcloudLogin())) {
	console.info(`No ${KEY_NAME} found, so your gcloud login will be used.`);
	// Auth calls made with a personal login must name the project they bill to.
	env.GOOGLE_CLOUD_QUOTA_PROJECT = project;
} else {
	stop(`The file ${KEY_NAME} is missing. Run:  npm run setup`);
}

// A developer's own project has no Cloud Functions, so the chat server does
// the small part of their work that the screens need.
if (!SHARED_PROJECTS.includes(project)) env.CHAT_WITHOUT_FUNCTIONS = 'true';

console.info(`\nStarting with the Firebase project "${project}".`);
console.info('Open http://localhost:3005 in your browser. Press Ctrl+C to stop.\n');

const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const child = spawn(process.execPath, [vite, 'dev', '--port', '3005', '--strictPort'], {
	cwd: path.join(root, 'apps', 'chat'),
	stdio: 'inherit',
	env,
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));

function gcloudLogin() {
	const dir =
		process.platform === 'win32'
			? path.join(process.env.APPDATA ?? '', 'gcloud')
			: path.join(os.homedir(), '.config', 'gcloud');

	return path.join(dir, 'application_default_credentials.json');
}
