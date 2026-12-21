<!--
  Owns the live notification listener, the foreground-push handler and the live
  unread counters (chat list, Chats tab, app icon) for the signed-in user. Renders nothing. Mounted once by the root layout so it keeps
  running on every screen, whichever header that screen shows.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '$lib/i18n';
	import { afterNavigate, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { readingGroup, refreshBadge } from '$lib/badge';
	import { watchGroups } from '$lib/groups/watchGroups';
	import { listenForPush, subscribeToNotifications } from '$lib/notifications';
	import { getPermission, isStandalone, registerQuietly } from '$lib/push';
	import type { NotificationType } from '@freedi/shared-types';

	let { uid, seed = [] }: { uid: string; seed?: NotificationType[] } = $props();

	const BADGE_POLL_MS = 60_000;

	const CHANGE_DEBOUNCE_MS = 300;

	let watched = '';
	let stopWatching: (() => void) | undefined;
	let changeTimer: ReturnType<typeof setTimeout> | undefined;
	let gone = false;
	let listIsOld = false;

	/** Refresh the total, and follow any group I joined or left since last time. */
	async function refresh() {
		const groupIds = await refreshBadge();
		if (gone || !groupIds || groupIds.join() === watched) return;
		watched = groupIds.join();
		stopWatching?.();
		stopWatching = watchGroups(groupIds, onGroupChange);
	}

	function onGroupChange(groupId: string) {
		listIsOld = true;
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
