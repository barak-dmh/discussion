/**
 * The messenger's screens, kept in memory so that opening one does not wait for
 * the server. A screen opens with what we have, and is refreshed right after
 * (`ScreenKeeper.svelte`). Only in memory, and only for one person: signing out
 * empties it.
 */
import { error, redirect, type LoadEvent } from '@sveltejs/kit';
import { browser } from '$app/environment';
import type { Screens } from './server/screens';

type Key = keyof Screens & string;
type Screen = { uid: string };

/** Every screen's load depends on this, so that one `invalidate` refreshes what is shown. */
export const SCREEN = 'chat:screen';

const MAX_SCREENS = 40;
const GROUPS_AHEAD = 5;

/** Oldest first. */
const memory = new Map<string, Screen>();
/** Changes when the memory is emptied, so that late answers for the last person are dropped. */
let person = 0;
/** The address on screen now. Loading it again means: give me the newest. */
let shownPath = '';

export function setShownPath(path: string): void {
	shownPath = path;
}

export function forgetScreens(): void {
	person++;
	memory.clear();
}

function remember(key: string, screen: Screen): void {
	const [first] = memory.values();
	// Somebody else signed in, in another tab. Answers still on their way are for
	// the last person: this drops them too.
	if (first && first.uid !== screen.uid) forgetScreens();
	memory.delete(key);
	memory.set(key, screen);
	if (memory.size > MAX_SCREENS) memory.delete(memory.keys().next().value as string);
}

/** Changes a remembered screen, for something this page already knows. */
export function updateScreen<K extends Key>(key: K, change: (screen: Screens[K]) => Screens[K]): void {
	const screen = memory.get(key) as Screens[K] | undefined;
	if (screen) memory.set(key, change(screen));
}

async function ask(key: string, fetcher: typeof fetch): Promise<Response> {
	return fetcher(`/api/screens/${key.split('/').map(encodeURIComponent).join('/')}`);
}

/** For a page's `load`. `fromMemory` tells the page that a refresh follows. */
export async function loadScreen<K extends Key>(
	key: K,
	{ fetch, url, depends }: Pick<LoadEvent, 'fetch' | 'url' | 'depends'>,
): Promise<Screens[K] & { fromMemory: boolean }> {
	depends(SCREEN);
	const known = browser ? (memory.get(key) as Screens[K] | undefined) : undefined;
	if (known && url.pathname !== shownPath) return { ...known, fromMemory: true };

	const asked = person;
	let res: Response;
	try {
		res = await ask(key, fetch);
	} catch (e) {
		if (known) return { ...known, fromMemory: true }; // Offline: better old than nothing.
		throw e;
	}
	if (res.status === 401) {
		if (browser) forgetScreens();
		throw redirect(303, `/signin?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
	}
	if (!res.ok) {
		if (known && res.status >= 500) return { ...known, fromMemory: true };
		// Gone, or no longer mine to see.
		if (browser) memory.delete(key);
		throw error(res.status, ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Error');
	}
	const screen = (await res.json()) as Screens[K];
	if (browser && asked === person) remember(key, screen);

	return { ...screen, fromMemory: false };
}

/** The screens I will probably open next: both lists, then groups with news, then the latest. */
function likelyNext(): string[] {
	const chats = (memory.get('chats') as Screens['chats'] | undefined)?.chats ?? [];
	const groups = [...chats.filter((c) => c.unread > 0), ...chats.filter((c) => c.unread === 0)];

	return ['chats', 'communities', ...groups.slice(0, GROUPS_AHEAD).map((c) => `g/${c.group.statementId}`)];
}

let loadingAhead = false;

/** Loads the likely next screens, one at a time, and each only when it is not known yet. */
export async function loadAhead(): Promise<void> {
	const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
	if (loadingAhead || connection?.saveData || connection?.effectiveType?.includes('2g')) return;
	loadingAhead = true;
	const asked = person;
	const tried = new Set<string>();
	try {
		// Asked again each time: the groups are only known once the chat list is.
		for (let key; (key = likelyNext().find((k) => !memory.has(k) && !tried.has(k))); ) {
			tried.add(key);
			const res = await ask(key, fetch);
			if (!res.ok) continue;
			const screen = (await res.json()) as Screen;
			if (asked !== person) return;
			// The person may have opened it in the meantime: that one is newer.
			if (!memory.has(key)) remember(key, screen);
		}
	} catch {
		// Offline: the screens load when they are opened.
	} finally {
		loadingAhead = false;
	}
}
