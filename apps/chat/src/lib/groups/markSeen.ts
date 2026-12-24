/** Tell the server I have seen a group up to now, and show it as read in the chat list at once. */
import { refreshBadge } from '$lib/badge';
import { updateScreen } from '$lib/screens';

export async function markGroupsSeen(ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	updateScreen('chats', (list) => ({
		...list,
		chats: list.chats.map((row) => (ids.includes(row.group.statementId) ? { ...row, unread: 0 } : row)),
	}));
	try {
		await Promise.all(
			ids.map((id) =>
				fetch(`/g/${id}?/seen`, {
					method: 'POST',
					body: new FormData(),
					headers: { 'x-sveltekit-action': 'true' },
				}),
			),
		);
		await refreshBadge();
	} catch {
		// Best effort: the next visit marks it seen anyway.
	}
}
