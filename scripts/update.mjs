/**
 * Keeps a developer's copy up to date. A fork never updates by itself, so
 * `npm start` and `npm run setup` first bring in the newest team version.
 *
 * It only moves `main` forward. It never touches another branch, and Git
 * refuses the update when it would overwrite a file the developer changed.
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { root } from './lib.mjs';

const TEAM_REPO = 'https://github.com/delib-org/discussion.git';
const BY_HAND = `git pull --no-rebase ${TEAM_REPO} main`;
const FETCH_TIMEOUT_MS = 20_000;

function git(...args) {
	const result = spawnSync('git', args, {
		cwd: root,
		encoding: 'utf8',
		timeout: FETCH_TIMEOUT_MS,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
	});

	return { ok: result.status === 0, out: (result.stdout ?? '').trim() };
}

/** Updates the copy. After an update, runs the same command again with the new code. */
export function updateCopy() {
	if (process.env.CHAT_JUST_UPDATED) return showVersion();

	const top = git('rev-parse', '--show-toplevel');
	if (!top.ok || realpathSync(top.out) !== realpathSync(root)) {
		console.info('\n! This folder was not downloaded with "git clone", so it cannot update itself. See README.md.');

		return;
	}
	if (!git('fetch', '--quiet', TEAM_REPO, 'main').ok) {
		console.info('\n! Could not check for a newer version. Continuing with the one you have.');

		return showVersion();
	}
	const newest = git('rev-parse', 'FETCH_HEAD').out;
	if (git('merge-base', '--is-ancestor', newest, 'HEAD').ok) return showVersion();

	const branch = git('branch', '--show-current').out;
	if (branch !== 'main') {
		console.info(`\n! There is a newer version. You are on your own branch "${branch}", so it was not changed.`);
		console.info(`  To bring the new version in, save your work in a commit and run:\n  ${BY_HAND}`);

		return showVersion();
	}

	const before = git('rev-parse', 'HEAD').out;
	if (!git('merge', '--ff-only', '--quiet', newest).ok) {
		console.info('\n! There is a newer version, but you changed files on "main", so nothing was updated.');
		console.info(`  Save your work in a commit and run:\n  ${BY_HAND}`);

		return showVersion();
	}

	console.info('\n✓ Updated to the newest version.');
	if (!git('diff', '--quiet', before, newest, '--', 'package-lock.json', 'package.json', 'packages', 'apps/chat/package.json').ok) {
		console.info('Installing what the new version needs...');
		// npm is a .cmd file on Windows, which only starts through a shell.
		const install = spawnSync('npm', ['install'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
		if (install.status !== 0) {
			console.error('\n✗ The installation failed. Run:  npm install\n');
			process.exit(1);
		}
	}
	const again = spawnSync(process.execPath, process.argv.slice(1), {
		stdio: 'inherit',
		env: { ...process.env, CHAT_JUST_UPDATED: '1' },
	});
	process.exit(again.status ?? 0);
}

function showVersion() {
	console.info(`\nYour version: ${git('log', '-1', '--format=%h from %cd', '--date=format:%d %b %Y, %H:%M').out}`);
}
