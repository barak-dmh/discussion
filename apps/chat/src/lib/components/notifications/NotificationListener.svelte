<!--
  Owns the live notification listener, the foreground-push handler, the toast for
  each new group message and the live unread counters (chat list, Chats tab, app
  icon) for the signed-in user. Renders nothing. Mounted once by the root layout so it keeps
  running on every screen, whichever header that screen shows.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { t, tp } from '$lib/i18n';
	import { isMentionNotice } from '$lib/groups/mentions';
	import { afterNavigate, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { readingGroup, refreshBadge } from '$lib/badge';
	import { isAnnouncements } from '$lib/groups/model';
	import { messageNews } from '$lib/groups/newMessages';
	import { watchGroups } from '$lib/groups/watchGroups';
	import { noticesReadAt } from '$lib/bell';
	import { playMessageSound, prepareSound } from '$lib/messageSound';
	import { listenForPush, markNotificationsRead, subscribeToNotifications } from '$lib/notifications';
	import { forgetPopUpRules, mayPopUp, popUpRules } from '$lib/popUpRules';
	import { getPermission, isStandalone, registerQuietly } from '$lib/push';
	import { dismissToastsFor, notifications, pushToast } from '$lib/stores/notifications';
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

	/** Messages that had their toast: one that tags me arrives as a message and as a notice. */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nothing on screen shows it
	const announced = new Set<string>();

	/** A toast for a new message, unless its conversation is on screen or quieted. */
	async function announce(group: Statement, message: SimpleStatement) {
		const targetPath = `/g/${group.statementId}`;
		const reading = () => page.url.pathname === targetPath && document.hasFocus();
		if (reading() || announced.has(message.statementId) || !(await mayPopUp(group.statementId))) return;
		// Signed out, or opened the group, while waiting for the answer.
		if (gone || reading()) return;
		announced.add(message.statementId);
		void playMessageSound();
		// Open behind another window: the message is there already, only the sound calls me back.
		if (page.url.pathname === targetPath) return;
		const sender = message.creator?.displayName;
		pushToast({
			title: isAnnouncements(group) ? $t('Announcements') : group.statement,
			body: sender ? `${sender}: ${message.statement}` : message.statement,
			targetPath,
		});
	}

	/** A toast for a new notice, e.g. an answer to a question I follow. */
	async function announceNotice(notice: NotificationType) {
		const { parentId, creatorName, text } = notice;
		// The shared projects also write a notice for every group message: that one has its toast.
		const onScreen = () => page.url.pathname.endsWith(`/${parentId}`);
		const tagsMe = isMentionNotice(notice);
		const seen = () =>
			gone ||
			announced.has(notice.statementId) ||
			(!tagsMe && watched.split(',').includes(parentId)) ||
			(onScreen() && document.hasFocus());
		// Followed for a daily or weekly summary, or muted: it waits in the notification center.
		// Being tagged is told also in a quieted group: the server already asked the group's own choice.
		const wanted = async () => (tagsMe ? (await popUpRules()).inApp : mayPopUp(parentId));
		if (seen() || !(await wanted()) || seen()) return;
		announced.add(notice.statementId);
		void playMessageSound();
		if (onScreen()) return;
		pushToast({
			title: tagsMe ? $tp('{{name}} mentioned you', { name: creatorName }) : (notice.parentStatement ?? $t('New activity')),
			body: creatorName && !tagsMe ? `${creatorName}: ${text}` : text,
			targetPath: notice.targetPath ?? `/q/${parentId}`,
		});
	}

	/** Whoever has the conversation open, in the window with the focus, has read its notices. */
	let focused = $state(false);
	$effect(() => {
		if (!focused) return;
		const ids = noticesReadAt(page.url.pathname, $notifications);
		if (ids.length > 0) untrack(() => void markNotificationsRead(ids));
	});

	function onNotice(notice: NotificationType) {
		announcing = announcing.then(() => announceNotice(notice));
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

	afterNavigate(({ from, to }) => {
		if (to) dismissToastsFor(to.url.pathname);
		// Pop-up choices are made on these screens: ask for them again.
		if (from && /^\/settings|\/info$/.test(from.url.pathname)) forgetPopUpRules();
		void refresh();
		if (!listIsOld || to?.url.pathname !== '/chats') return;
		listIsOld = false;
		void invalidate('chat:unread');
	});

	function onVisible() {
		if (document.visibilityState !== 'visible') return;
		// Choices may have changed on another device meanwhile.
		forgetPopUpRules();
		void refresh();
	}

	onMount(() => {
		focused = document.hasFocus();
		const stopSound = prepareSound();
		const stopList = subscribeToNotifications(uid, seed, onNotice);

		// If push was already granted in a previous session, refresh the
		// counters on every push even before the user opens the center.
		let stopFg: (() => void) | undefined;
		if (getPermission() === 'granted') {
			void listenForPush().then((fn) => (stopFg = fn));
			void registerQuietly();
		}

		// Safety net for the installed app, in case the live connection drops.
		const poll = isStandalone() ? setInterval(() => void refresh(), BADGE_POLL_MS) : undefined;

		return () => {
			gone = true;
			stopSound();
			clearInterval(poll);
			clearTimeout(changeTimer);
			stopWatching?.();
			stopList();
			stopFg?.();
		};
	});
</script>

<svelte:window onfocus={() => (focused = true)} onblur={() => (focused = false)} />
<svelte:document onvisibilitychange={onVisible} />
