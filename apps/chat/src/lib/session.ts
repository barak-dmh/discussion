/**
 * Tells the app that the signed-in person may have changed: signed in or out,
 * here or in another tab, or the login expired. `ScreenKeeper.svelte` listens.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
const tell = () => listeners.forEach((listener) => listener());

/** Reaches the other tabs only. */
const tabs = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('chat-session') : null;
if (tabs) tabs.onmessage = tell;

/** The server no longer knows who I am. */
export const sessionLost = tell;

/** I signed in or out here: the other tabs still show the last person. */
export function tellOtherTabs(): void {
	tabs?.postMessage('changed');
}

export function onSessionChange(listener: Listener): () => void {
	listeners.add(listener);

	return () => listeners.delete(listener);
}
