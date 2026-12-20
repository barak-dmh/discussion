/** Builds the shared packages. Runs by itself after `npm install`. */
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');

// `shared-i18n` ships its source as is and needs no build.
for (const name of ['shared-types', 'evidence']) {
	const cwd = path.join(root, 'packages', name);
	rmSync(path.join(cwd, 'dist'), { recursive: true, force: true });
	for (const config of ['tsconfig.json', 'tsconfig.esm.json']) {
		execFileSync(process.execPath, [tsc, '-p', config], { cwd, stdio: 'inherit' });
	}
}

console.info('✓ Shared packages are ready.');
