/**
 * Live messages of one group, after hydration only. Queries the same shape
 * Freedi's rules accept (`accessScope in readScopesOf(group)`), newest page
 * first, using the existing (parentId, accessScope, createdAt desc) index.
 */
import { Collections, readScopesOf } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { firestoreAuthed } from '$lib/firebaseClient';
import { isMessage } from './model';

const PAGE = 100;

export function subscribeToGroupMessages(
	group: Pick<Statement, 'statementId' | 'accessScope'>,
	onMessages: (messages: Statement[]) => void,
): () => void {
	let unsub: (() => void) | null = null;
	let cancelled = false;

	(async () => {
		try {
			const { db, auth } = await firestoreAuthed();
			// Wait for the persisted sign-in; a listener opened before it is refused by the rules.
			await auth.authStateReady();
			if (cancelled) return;
			const { collection, query, where, orderBy, limit, onSnapshot } = await import('firebase/firestore');
			const q = query(
				collection(db, Collections.statements),
				where('parentId', '==', group.statementId),
				where('accessScope', 'in', readScopesOf(group)),
				orderBy('createdAt', 'desc'),
				limit(PAGE),
			);
			const stop = onSnapshot(
				q,
				(snap) => {
					// Offline, Firestore answers from an empty cache: that says nothing.
					if (snap.empty && snap.metadata.fromCache) return;
					const messages = snap.docs
						.map((d) => d.data() as Statement)
						.filter(isMessage)
						.reverse();
					onMessages(messages);
				},
				(e) => console.error('[chat] group listener failed:', e.message),
			);
			if (cancelled) stop();
			else unsub = stop;
		} catch (e) {
			console.error('[chat] group subscribe failed:', e instanceof Error ? e.message : e);
		}
	})();

	return () => {
		cancelled = true;
		unsub?.();
	};
}
