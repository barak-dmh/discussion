/**
 * `npm start` — runs the chat on this computer, using the shared `freedi-test`
 * database. Checks the setup first, so a mistake gives a clear message.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = 'freedi-test';
const KEY_NAME = 'freedi-test-key.json';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const keyFile = path.join(root, KEY_NAME);

function stop(message) {
	console.error(`\n✗ ${message}\n`);
	process.exit(1);
}

if (Number(process.versions.node.split('.')[0]) < 22) {
	stop(`You have Node ${process.versions.node}. Install Node 22 or newer from https://nodejs.org`);
}

if (!existsSync(path.join(root, 'node_modules', 'vite'))) {
	stop('Run this first:  npm install');
}

const env = { ...process.env };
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

if (existsSync(keyFile)) {
	let key;
	try {
		key = JSON.parse(readFileSync(keyFile, 'utf8'));
	} catch {
		stop(`${KEY_NAME} is damaged. Ask Tal for the file again.`);
	}
	if (key.project_id !== PROJECT) {
		stop(`${KEY_NAME} belongs to "${key.project_id}", not "${PROJECT}". Ask Tal for the right file.`);
	}
	env.GOOGLE_APPLICATION_CREDENTIALS = keyFile;
} else if (existsSync(gcloudLogin())) {
	console.info(`No ${KEY_NAME} found, so your gcloud login will be used.`);
	// Auth calls made with a personal login must name the project they bill to.
	env.GOOGLE_CLOUD_QUOTA_PROJECT = PROJECT;
} else {
	stop(`The file ${KEY_NAME} is missing.\n  Ask Tal for it, and put it here:\n  ${root}`);
}

console.info('\nStarting. Open http://localhost:3005 in your browser.');
console.info('You share this data with the whole team. Press Ctrl+C to stop.\n');

const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const child = spawn(
	process.execPath,
	[vite, 'dev', '--mode', PROJECT, '--port', '3005', '--strictPort'],
	{ cwd: path.join(root, 'apps', 'chat'), stdio: 'inherit', env },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));

function gcloudLogin() {
	const dir =
		process.platform === 'win32'
			? path.join(process.env.APPDATA ?? '', 'gcloud')
			: path.join(os.homedir(), '.config', 'gcloud');

	return path.join(dir, 'application_default_credentials.json');
}
