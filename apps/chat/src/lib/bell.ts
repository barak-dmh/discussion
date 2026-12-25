/**
 * The number on the bell: everything that waits for me. My unread group
 * messages (the server counts them, see `badge.ts`), and unread notices such as
 * a reply in a branch I follow. Each is counted once: the shared projects also
 * write a notice for every group message, and the group's own count has it.
 */
import { derived } from 'svelte/store';
import type { NotificationType } from '@freedi/shared-types';
import { myGroupIds, unreadTotal } from './badge';
import { isMentionNotice } from './groups/mentions';
import { notifications } from './stores/notifications';

/**
 * The notices the bell lists. My groups have their own rows there, so of their
 * messages only those that tag me. A reply that tags me has two notices: one is enough.
 */
export const bellNotices = derived([notifications, myGroupIds], ([$notifications, $ids]) => {
	const tagging = new Set($notifications.filter(isMentionNotice).map((n) => n.statementId));

	return $notifications.filter(
		(n) => isMentionNotice(n) || (!$ids?.has(n.parentId) && !tagging.has(n.statementId)),
	);
});

/** Until my groups are known, notices wait: some of them may be group messages. */
export const bellCount = derived(
	[unreadTotal, bellNotices, myGroupIds],
	([$unread, $notices, $ids]) => $unread + ($ids ? $notices.filter((n) => !n.read && !$ids.has(n.parentId)).length : 0),
);

/** The conversation at this address: a group, a community, a question or a reply branch. */
export function conversationAt(pathname: string): string | undefined {
	const match = /^\/(?:g\/[^/]+\/b|[gcq])\/([^/]+)\/?$/.exec(pathname);

	return match?.[1];
}

/** Unread notices about the conversation at this address: whoever looks at it has read them. */
export function noticesReadAt(pathname: string, notices: NotificationType[]): string[] {
	const id = conversationAt(pathname);
	if (!id) return [];

	return notices
		.filter((n) => !n.read && (n.parentId === id || n.targetPath === pathname))
		.map((n) => n.notificationId);
}
