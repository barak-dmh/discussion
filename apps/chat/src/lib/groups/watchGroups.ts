/**
 * Live signal that something happened in one of my groups. Every new message
 * changes its group's document (the message count), so watching those few
 * documents is enough to keep all unread counters fresh.
 */
import { Collections } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { firestoreAuthed } from '$lib/firebaseClient';

export function watchGroups(
	groupIds: string[],
	onChange: (groupId: string, group: Statement | undefined) => void,
): () => void {
	let stops: (() => void)[] = [];
	let cancelled = false;

	(async () => {
		try {
			const { db, auth } = await firestoreAuthed();
			// Wait for the persisted sign-in; a listener opened before it is refused by the rules.
			await auth.authStateReady();
			const { doc, onSnapshot } = await import('firebase/firestore');
			if (cancelled) return;
			stops = groupIds.map((id) =>
				onSnapshot(
					doc(db, Collections.statements, id),
					(snap) => onChange(id, snap.data() as Statement | undefined),
					(e) => console.error('[chat] unread listener failed:', e.message),
				),
			);
		} catch (e) {
			console.error('[chat] unread subscribe failed:', e instanceof Error ? e.message : e);
		}
	})();

	return () => {
		cancelled = true;
		stops.forEach((stop) => stop());
	};
}
