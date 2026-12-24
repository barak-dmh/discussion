/** One lint setup for the whole repo. Run it with `npm run lint`. */
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default defineConfig(
	globalIgnores(['**/dist/', '**/build/', '**/.svelte-kit/', '**/coverage/', 'site/chat-build/', '.claude/worktrees/']),
	js.configs.recommended,
	ts.configs.recommended,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// `const { [id]: _removed, ...rest } = all` is how we leave one key out.
			'@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, varsIgnorePattern: '^_' }],
		},
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		extends: [svelte.configs.recommended],
		languageOptions: { parserOptions: { parser: ts.parser } },
		rules: {
			// Only matters for an app that is served from a subfolder. Ours is at the root.
			'svelte/no-navigation-without-resolve': 'off',
		},
	},
	{
		files: ['**/*.cjs', '**/jest.config.js'],
		languageOptions: { sourceType: 'commonjs' },
		rules: { '@typescript-eslint/no-require-imports': 'off' },
	},
	{
		files: ['apps/chat/static/firebase-messaging-sw.js'],
		languageOptions: { globals: globals.serviceworker },
	},
	{
		files: ['packages/shared-i18n/**/*.{ts,tsx}'],
		extends: [reactHooks.configs.flat.recommended],
	},
	{
		// Copied from Freedi-app and not edited here, so what it already has is only a warning.
		files: ['packages/**', 'functions/**'],
		rules: {
			'@typescript-eslint/no-explicit-any': 'warn',
			'@typescript-eslint/no-unused-vars': ['warn', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
			'no-irregular-whitespace': 'warn',
			'no-useless-assignment': 'warn',
		},
	},
	{
		files: ['packages/shared-i18n/**/*.{ts,tsx}'],
		rules: { 'react-hooks/set-state-in-effect': 'warn' },
	},
);
