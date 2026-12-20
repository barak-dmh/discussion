/**
 * `npm run setup` — connects this copy of the chat to the developer's own
 * Firebase project: web app, database, rules, indexes and settings file.
 * Safe to run again.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { KEY_NAME, SHARED_PROJECTS, checkNode, envFile, keyFile, projectOfEnv, projectOfKey, root, stop } from './lib.mjs';
import { updateCopy } from './update.mjs';

const LOCATION = 'eur3';
const APP_NAME = 'chat-local';

checkNode();
updateCopy();
const project = findKey();
if (SHARED_PROJECTS.includes(project)) {
	stop(`"${project}" is shared by the whole team. Use a Firebase project of your own.`);
}
console.info(`\nSetting up your Firebase project "${project}".\n`);

console.info('1/4 Signing in to Firebase. A browser window may open.');
if (firebase(['login'], { show: true }).status !== 0) stop('Could not sign in to Firebase. Run "npm run setup" again.');

console.info('\n2/4 Preparing the database...');
await prepareDatabase();

console.info('3/4 Getting the settings of your project...');
writeSettings(webConfig());

console.info('4/4 Checking Google sign-in...');
await checkGoogleSignIn();

console.info('\n✓ Done. Now run:  npm start\n');

/** Accepts the key under the long name it was downloaded with, and renames it. */
function findKey() {
	if (!existsSync(keyFile)) {
		const found = readdirSync(root).filter(
			(name) => name.endsWith('.json') && projectOfKey(path.join(root, name)),
		);
		if (found.length > 1) stop(`There is more than one key file here: ${found.join(', ')}. Keep only one.`);
		if (found.length === 0) {
			stop(`There is no key file yet.\n  Do "Create your Firebase project" in README.md, and put the file you download here:\n  ${root}`);
		}
		renameSync(path.join(root, found[0]), keyFile);
		console.info(`Found your key file and renamed it to ${KEY_NAME}.`);
	}
	chmodSync(keyFile, 0o600);

	return projectOfKey(keyFile) ?? stop(`${KEY_NAME} is not a Firebase key. Download it again.`);
}

function firebase(args, { show = false } = {}) {
	const env = { ...process.env };
	// The command line signs in as the developer, who owns the project.
	delete env.GOOGLE_APPLICATION_CREDENTIALS;
	const result = spawnSync('npx', ['-y', 'firebase-tools@16', ...args], {
		cwd: path.join(root, 'dev-project'),
		stdio: show ? 'inherit' : ['inherit', 'pipe', 'pipe'],
		encoding: 'utf8',
		// npx is a .cmd file on Windows, which only starts through a shell.
		shell: process.platform === 'win32',
		env,
	});

	return result;
}

/** Runs a command with --json and returns its result. */
function ask(args) {
	const { stdout } = firebase([...args, '--project', project, '--json']);
	let answer;
	try {
		answer = JSON.parse(stdout.slice(stdout.indexOf('{')));
	} catch {
		stop(`Firebase gave no clear answer to "${args[0]}". Check your internet connection and run setup again.`);
	}
	if (answer.status !== 'success') {
		stop(`Firebase said: ${answer.error}\n  Did you sign in with the Google account that owns "${project}"?\n  To switch account:  npx firebase-tools@16 login --reauth`);
	}

	return answer.result;
}

async function prepareDatabase() {
	const listed = firebase(['firestore:databases:list', '--project', project, '--json']);
	const hasDatabase = /\(default\)/.test(listed.stdout);
	// Settings for this project mean that setup has been here before.
	if (hasDatabase && projectOfEnv() !== project) {
		const io = createInterface({ input: process.stdin, output: process.stdout });
		console.info(`\n"${project}" already has a database. Setup replaces its rules.`);
		console.info('If another app uses this project, stop and create a new one for the chat.');
		const typed = await io.question('Type the project name to continue: ');
		io.close();
		if (typed.trim() !== project) stop('Stopped. Nothing was changed.');
	} else if (!hasDatabase) {
		ask(['firestore:databases:create', '(default)', '--location', LOCATION].map(quote));
	}
	if (firebase(['deploy', '--only', 'firestore', '--project', project, '--non-interactive'], { show: true }).status !== 0) {
		stop('Could not install the database rules. The message above says why.');
	}
}

/** A shell (Windows only) would read the brackets in "(default)" as code. */
function quote(arg) {
	return process.platform === 'win32' && /[()]/.test(arg) ? `"${arg}"` : arg;
}

function webConfig() {
	const apps = ask(['apps:list', 'WEB']);
	const app = apps.find((a) => a.displayName === APP_NAME) ?? apps[0] ?? ask(['apps:create', 'WEB', APP_NAME]);

	return ask(['apps:sdkconfig', 'WEB', app.appId]).sdkConfig;
}

function writeSettings(config) {
	if (existsSync(envFile)) copyFileSync(envFile, `${envFile}.old`);
	writeFileSync(
		envFile,
		`# Written by "npm run setup". Settings of your own Firebase project.
VITE_FIREBASE_API_KEY=${config.apiKey}
VITE_FIREBASE_AUTH_DOMAIN=${config.authDomain}
VITE_FIREBASE_PROJECT_ID=${config.projectId}
VITE_FIREBASE_STORAGE_BUCKET=${config.storageBucket ?? ''}
VITE_FIREBASE_MESSAGING_SENDER_ID=${config.messagingSenderId}
VITE_FIREBASE_APP_ID=${config.appId}
FIREBASE_PROJECT_ID=${config.projectId}
`,
	);
	process.env.CHAT_API_KEY = config.apiKey;
}

async function checkGoogleSignIn() {
	const response = await fetch(
		`https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${process.env.CHAT_API_KEY}`,
		{
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ providerId: 'google.com', continueUri: 'http://localhost:3005' }),
		},
	);
	const answer = await response.json().catch(() => ({}));
	if (answer.authUri) return;
	stop(`Google sign-in is not turned on yet.
  Open https://console.firebase.google.com/project/${project}/authentication/providers
  Turn on Google, save, and run "npm run setup" again.`);
}
