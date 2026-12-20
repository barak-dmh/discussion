/** Light / dark choice, stored on this device. Without one, the system setting decides. */
import { writable } from 'svelte/store';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'chat.theme';

export const theme = writable<Theme>('dark');

function show(next: Theme): void {
	theme.set(next);
	document.documentElement.setAttribute('data-theme', next);
}

export function setTheme(next: Theme): void {
	show(next);
	try {
		localStorage.setItem(STORAGE_KEY, next);
	} catch {
		// Storage is blocked: the choice lasts until the page is closed.
	}
}

/** Call once, in the browser, when the app starts. */
export function initTheme(): void {
	let stored: string | null = null;
	try {
		stored = localStorage.getItem(STORAGE_KEY);
	} catch {
		// Storage is blocked: follow the system setting.
	}
	if (stored === 'dark' || stored === 'light') return show(stored);
	show(window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}
