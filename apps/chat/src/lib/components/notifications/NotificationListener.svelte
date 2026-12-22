<!--
  Owns the live notification listener, the foreground-push handler, the toast for
  each new group message and the live unread counters (chat list, Chats tab, app
  icon) for the signed-in user. Renders nothing. Mounted once by the root layout so it keeps
  running on every screen, whichever header that screen shows.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { t } from '$lib/i18n';
	import { afterNavigate, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { readingGroup, refreshBadge } from '$lib/badge';
	import { isAnnouncements } from '$lib/groups/model';
	import { messageNews } from '$lib/groups/newMessages';
	import { watchGroups } from '$lib/groups/watchGroups';
	import { inAppAllowed, listenForPush, subscribeToNotifications } from '$lib/notifications';
	import { getPermission, isStandalone, registerQuietly } from '$lib/push';
	import { dismissToastsFor, pushToast } from '$lib/stores/notifications';
	import type { NotificationType, SimpleStatement, Statement } from '@freedi/shared-types';

	let { uid, seed = [] }: { uid: string; seed?: NotificationType[] } = $props();

	const BADGE_POLL_MS = 60_000;

	const CHANGE_DEBOUNCE_MS = 300;

	let watched = '';
	let stopWatching: (() => void) | undefined;
	let changeTimer: ReturnType<typeof setTimeout> | undefined;
	let gone = false;
	let listIsOld = false;
	const newsIn = messageNews(untrack(() => uid));
	let announcing: Promise<void> = Promise.resolve();

	/** Refresh the total, and follow any group I joined or left since last time. */
	async function refresh() {
		const groupIds = await refreshBadge();
		if (gone || !groupIds || groupIds.join() === watched) return;
		watched = groupIds.join();
		stopWatching?.();
		stopWatching = watchGroups(groupIds, onGroupChange);
	}

	/** A toast for a new message, unless its conversation is on screen. */
	async function announce(group: Statement, message: SimpleStatement) {
		const targetPath = `/g/${group.statementId}`;
		if (page.url.pathname === targetPath || !(await inAppAllowed())) return;
		// Signed out, or opened the group, while waiting for the answer.
		if (gone || page.url.pathname === targetPath) return;
		const sender = message.creator?.displayName;
		pushToast({
			title: isAnnouncements(group) ? $t('Announcements') : group.statement,
			body: sender ? `${sender}: ${message.statement}` : message.statement,
			targetPath,
		});
	}

	function onGroupChange(groupId: string, group: Statement | undefined) {
		listIsOld = true;
		const message = group && newsIn(group);
		// One after the other, so that the newest message is the one that stays.
		if (message) announcing = announcing.then(() => announce(group, message));
		// I am reading it right now: the page watches this group too, marks it seen and refreshes.
		if (readingGroup() === groupId) return;
		clearTimeout(changeTimer);
		changeTimer = setTimeout(() => {
			void refresh();
			reloadChatList();
		}, CHANGE_DEBOUNCE_MS);
	}

	/**
	 * New counters for the chat list, only while it is on screen. Reloading
	 * during a navigation would cancel it, and the tap that started it is lost,
	 * so then it waits. On another page it waits too: the browser may already
	 * have loaded the list ahead, when the pointer rested on a link to it.
	 */
	function reloadChatList() {
		if (navigating.to || page.url.pathname !== '/chats') return;
		listIsOld = false;
		void invalidate('chat:unread');
	}

	afterNavigate(({ to }) => {
		if (to) dismissToastsFor(to.url.pathname);
		void refresh();
		if (!listIsOld || to?.url.pathname !== '/chats') return;
		listIsOld = false;
		void invalidate('chat:unread');
	});

	function onVisible() {
		if (document.visibilityState === 'visible') void refresh();
	}

	onMount(() => {
		const stopList = subscribeToNotifications(uid, seed);

		// If push was already granted in a previous session, surface foreground
		// messages as toasts even before the user opens the center.
		let stopFg: (() => void) | undefined;
		if (getPermission() === 'granted') {
			void listenForPush($t('New activity')).then((fn) => (stopFg = fn));
			void registerQuietly();
		}

		// Safety net for the installed app, in case the live connection drops.
		const poll = isStandalone() ? setInterval(() => void refresh(), BADGE_POLL_MS) : undefined;

		return () => {
			gone = true;
			clearInterval(poll);
			clearTimeout(changeTimer);
			stopWatching?.();
			stopList();
			stopFg?.();
		};
	});
</script>

<svelte:document onvisibilitychange={onVisible} />
