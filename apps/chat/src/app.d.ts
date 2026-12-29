// See https://svelte.dev/docs/kit/types#app
declare global {
	namespace App {
		interface Error {
			message: string;
			/** Slow mode refused a message: when the sender wrote last. */
			lastMessage?: import('$lib/groups/slowMode').LastMessage;
		}
		interface Locals {
			/** Verified session user (from the session cookie), or null if anonymous. */
			user: SessionUser | null;
			/** Language code resolved per-request (cookie → Accept-Language → en). */
			lang: string;
		}
		interface PageData {
			/** The screen opened from memory; a refresh follows (`$lib/screens.ts`). */
			fromMemory?: boolean;
		}
	}

	/** Minimal authenticated user resolved by hooks.server.ts from the session cookie. */
	interface SessionUser {
		uid: string;
		displayName: string | null;
		email: string | null;
		photoURL: string | null;
	}
}

export {};
