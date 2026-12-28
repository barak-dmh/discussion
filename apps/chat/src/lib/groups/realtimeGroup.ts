/**
 * Live messages of one group, after hydration only. Queries the same shape
 * Freedi's rules accept (`accessScope in readScopesOf(group)`), newest page
 * first, using the existing (parentId, accessScope, createdAt desc) index. The
 * later lines of the messages come from a second listener, on the index
 * (parents, accessScope, statementType, createdAt desc).
 */
import { Collections, StatementType, readScopesOf } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { firestoreAuthed } from '$lib/firebaseClient';
import { linesFrom } from './messageText';
import { isMessage } from './model';

const PAGE = 100;
const PARAGRAPHS = 500;

/** `withLines` gives a message its later lines: the messages have them already, the root of a branch has not. */
export function subscribeToGroupMessages(
	group: Pick<Statement, 'statementId' | 'accessScope'>,
	onMessages: (messages: Statement[], withLines: ReturnType<typeof linesFrom>) => void,
): () => void {
	let stops: (() => void)[] = [];
	let cancelled = false;
	let messages: Statement[] | null = null;
	let paragraphs: Statement[] | null = null;

	function tell() {
		// Without the paragraphs a long message would show cut short for a moment.
		if (!messages || !paragraphs) return;
		const withLines = linesFrom(paragraphs);
		onMessages(messages.map(withLines), withLines);
	}

	(async () => {
		try {
			const { db, auth } = await firestoreAuthed();
			// Wait for the persisted sign-in; a listener opened before it is refused by the rules.
			await auth.authStateReady();
			if (cancelled) return;
			const { collection, query, where, orderBy, limit, onSnapshot } = await import('firebase/firestore');
			if (cancelled) return;
			const statements = collection(db, Collections.statements);
			const mayRead = where('accessScope', 'in', readScopesOf(group));
			const newestFirst = orderBy('createdAt', 'desc');
			stops = [
				onSnapshot(
					query(statements, where('parentId', '==', group.statementId), mayRead, newestFirst, limit(PAGE)),
					(snap) => {
						// Offline, Firestore answers from an empty cache: that says nothing.
						if (snap.empty && snap.metadata.fromCache) return;
						messages = snap.docs
							.map((d) => d.data() as Statement)
							.filter(isMessage)
							.reverse();
						tell();
					},
					(e) => console.error('[chat] group listener failed:', e.message),
				),
				onSnapshot(
					query(
						statements,
						where('parents', 'array-contains', group.statementId),
						mayRead,
						where('statementType', '==', StatementType.paragraph),
						newestFirst,
						limit(PARAGRAPHS),
					),
					(snap) => {
						if (snap.empty && snap.metadata.fromCache) return;
						paragraphs = snap.docs.map((d) => d.data() as Statement);
						tell();
					},
					(e) => {
						console.error('[chat] lines listener failed:', e.message);
						// The messages still show, with what `description` has.
						paragraphs = [];
						tell();
					},
				),
			];
		} catch (e) {
			console.error('[chat] group subscribe failed:', e instanceof Error ? e.message : e);
		}
	})();

	return () => {
		cancelled = true;
		stops.forEach((stop) => stop());
	};
}
