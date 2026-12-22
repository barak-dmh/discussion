<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { Statement } from '@freedi/shared-types';
	import type { ActionData, PageData } from './$types';
	import { lang, t, tp } from '$lib/i18n';
	import { refreshBadge } from '$lib/badge';
	import { updateScreen } from '$lib/screens';
	import { dayChip } from '$lib/groups/dates';
	import { countUnread, layoutConversation, ticksFor } from '$lib/groups/conversation';
	import { subscribeToGroupMessages } from '$lib/groups/realtimeGroup';
	import { watchGroups } from '$lib/groups/watchGroups';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import JoinGroup from '$lib/components/groups/JoinGroup.svelte';
	import JoinRequests from '$lib/components/groups/JoinRequests.svelte';
	import UnreadBadge from '$lib/components/groups/UnreadBadge.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import Composer from '$lib/components/messenger/Composer.svelte';
	import Icon from '$lib/components/messenger/Icon.svelte';
	import MessageBubble from '$lib/components/messenger/MessageBubble.svelte';
	import ReactionList from '$lib/components/messenger/ReactionList.svelte';
	import ReactionPicker from '$lib/components/messenger/ReactionPicker.svelte';
	import { reactionsOf, withReaction, type Reactions } from '$lib/groups/reactions';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const SEEN_DEBOUNCE_MS = 2000;
	const NEAR_BOTTOM_PX = 160;
	const HIGHLIGHT_MS = 1600;
	const MAX_NAMES_IN_SUBTITLE = 4;
	const READ_STATE_POLL_MS = 15_000;

	let live = $state<Statement[] | null>(null);
	// Fresher than `data.readByAllUpTo` once polled; reset when the page data changes.
	let polledReadUpTo = $state<number | null>(null);
	let pending = $state<Statement[]>([]);
	let replyTo = $state<Statement | null>(null);
	let text = $state('');
	let sending = $state(false);
	let scrollEl: HTMLDivElement | undefined = $state();
	let inputEl: HTMLTextAreaElement | undefined = $state();
	let atBottom = $state(true);
	// Scrolled up while messages arrive: the time of the last one before them.
	let belowSince = $state<number | null>(null);
	let highlighted = $state<string | null>(null);

	// My reactions that the server has not confirmed yet, by message (null = removed).
	let myPicks = $state<Record<string, string | null>>({});
	let reactingTo = $state<{ message: Statement; anchor: DOMRect } | null>(null);
	let reactionsShownId = $state<string | null>(null);
	let reactionError = $state('');
	let saving: Promise<void> = Promise.resolve();

	const groupName = $derived(data.isAnnouncements ? $t('Announcements') : data.group.statement);
	const isMember = $derived(
		data.role === 'admin' || data.role === 'member' || data.role === 'statement-creator',
	);
	const messages = $derived.by(() => {
		const confirmed = live ?? data.messages;
		const known = new Set(confirmed.map((m) => m.statementId));

		return [...confirmed, ...pending.filter((p) => !known.has(p.statementId))];
	});
	const newBelow = $derived.by(() => {
		const since = belowSince;
		if (since === null) return [];

		return messages.filter((m) => m.creatorId !== data.uid && m.createdAt > since);
	});
	const pendingIds = $derived(new Set(pending.map((p) => p.statementId)));
	// Newest message that was there when the page loaded: later ones arrive while I watch.
	const loadedUpTo = $derived(data.messages[data.messages.length - 1]?.createdAt ?? 0);
	// A remembered group knows only my visit before last: wait for the fresh one.
	const myLastRead = $derived(data.fromMemory ? 0 : data.myLastRead);
	const rows = $derived(layoutConversation(messages, data.uid, myLastRead, loadedUpTo));
	const unread = $derived(countUnread(messages, data.uid, myLastRead, loadedUpTo));
	const readUpTo = $derived(Math.max(data.readByAllUpTo ?? 0, polledReadUpTo ?? 0) || null);
	// My newest confirmed message that nobody has finished reading yet.
	const awaitingRead = $derived.by(() => {
		for (let i = messages.length - 1; i >= 0; i--) {
			const m = messages[i];
			if (m.creatorId === data.uid && !pendingIds.has(m.statementId)) return m.createdAt > (readUpTo ?? 0);
		}

		return false;
	});
	const authorOf = $derived(new Map(messages.map((m) => [m.statementId, m.creatorId])));
	const names = $derived(
		new Map([
			...messages.map((m) => [m.creatorId, m.creator?.displayName ?? ''] as const),
			...data.members.map((m) => [m.uid, m.displayName] as const),
		]),
	);
	const reactionsShown = $derived(messages.find((m) => m.statementId === reactionsShownId));
	const subtitle = $derived.by(() => {
		if (!data.canRead) return data.community.statement;
		const names = data.members
			.slice(0, MAX_NAMES_IN_SUBTITLE)
			.map((m) => (m.uid === data.uid ? $t('You') : m.displayName));
		const more = data.members.length > MAX_NAMES_IN_SUBTITLE ? '…' : '';

		return names.length ? `${names.join(', ')}${more}` : data.community.statement;
	});

	function isNearBottom(): boolean {
		if (!scrollEl) return true;

		return scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight < NEAR_BOTTOM_PX;
	}

	async function scrollToEnd(smooth = false) {
		await tick();
		scrollEl?.scrollTo({ top: scrollEl.scrollHeight, behavior: smooth ? 'smooth' : 'instant' });
	}

	async function scrollToFirstUnread() {
		await tick();
		const divider = scrollEl?.querySelector('.conversation__unread');
		if (divider) divider.scrollIntoView({ block: 'center' });
		else await scrollToEnd();
		following = isNearBottom();
	}

	// Whether new messages pull the view along. Only moving up stops that: while
	// many arrive at once, the smooth scroll is still on its way down.
	let following = true;
	let lastTop = 0;

	function onScroll() {
		atBottom = isNearBottom();
		const top = scrollEl?.scrollTop ?? 0;
		if (atBottom) {
			following = true;
			belowSince = null;
		} else if (top < lastTop) following = false;
		lastTop = top;
	}

	/** Down to the first message I missed while scrolled up; from there, to the end. */
	function goDown() {
		const missed = newBelow[0];
		belowSince = null;
		if (missed) jumpTo(missed.statementId);
		else scrollToEnd(true);
	}

	let seenWaiting = false;
	/** Something on this screen was not reported as seen yet. */
	let unreported = false;

	/**
	 * Tell the server I have seen the group up to now (clears the badge, moves my
	 * read time). Behind another window nothing is read yet: wait for the focus.
	 */
	function postSeen() {
		// The fresh data must come first: it says where I stopped reading, and
		// this moves that. The effect below calls again once it is here.
		if (!fresh) return;
		seenWaiting = !document.hasFocus();
		if (!seenWaiting) sendSeen(groupId);
	}

	function sendSeen(id: string) {
		unreported = false;
		updateScreen('chats', (list) => ({
			...list,
			chats: list.chats.map((row) => (row.group.statementId === id ? { ...row, unread: 0 } : row)),
		}));
		fetch(`/g/${id}?/seen`, {
			method: 'POST',
			body: new FormData(),
			headers: { 'x-sveltekit-action': 'true' },
		})
			.then(refreshBadge)
			.catch(() => {
				/* best effort: the next visit marks it seen anyway */
			});
	}

	function onFocus() {
		if (seenWaiting) postSeen();
	}

	let seenTimer: ReturnType<typeof setTimeout> | undefined;
	function reportSeen() {
		unreported = true;
		clearTimeout(seenTimer);
		seenTimer = setTimeout(postSeen, SEEN_DEBOUNCE_MS);
	}

	// Re-subscribe whenever the group or the right to read it changes: SvelteKit
	// reuses this component between /g/<id> pages, and joining flips canRead in place.
	const groupId = $derived(data.group.statementId);
	const accessScope = $derived(data.group.accessScope);
	const readable = $derived(data.canRead);
	const member = $derived(isMember);
	const fresh = $derived(!data.fromMemory);

	$effect(() => {
		live = null;
		belowSince = null;
		pending = [];
		replyTo = null;
		myPicks = {};
		reactingTo = null;
		reactionsShownId = null;
		scrollToFirstUnread();
		if (!readable) return;
		const id = groupId;
		const mayReport = member;
		unreported = mayReport;
		let first = true;
		const stop = subscribeToGroupMessages({ statementId: id, accessScope }, (next) => {
			const stick = first || following;
			if (!stick && belowSince === null) belowSince = (live ?? data.messages).at(-1)?.createdAt ?? 0;
			live = next;
			updateScreen(`g/${id}`, (group) => ({ ...group, messages: next }));
			forgetConfirmedPicks(next);
			if (stick && !first) scrollToEnd(true);
			if (!first) reportSeen();
			first = false;
		});

		// The server may count a message some time after it arrived. What was marked
		// seen before that is one short, so mark it again when the count changes.
		const stopCount = mayReport ? watchGroups([id], reportSeen) : undefined;

		return () => {
			stop();
			stopCount?.();
			seenWaiting = false;
			clearTimeout(seenTimer);
			// I left before the refresh or the timer: what was on screen is still seen.
			if (mayReport && unreported && document.hasFocus()) sendSeen(id);
		};
	});

	$effect(() => {
		void groupId;
		if (!readable || !member || !fresh) return;
		if (untrack(() => atBottom)) scrollToFirstUnread();
		untrack(postSeen);
	});

	// Others reading my message changes no message, so the live listener cannot
	// see it: ask the server now and then, only while a tick is still "Sent".
	$effect(() => {
		const id = groupId;
		polledReadUpTo = null;
		if (!readable) return;
		const timer = setInterval(async () => {
			if (!awaitingRead || document.visibilityState !== 'visible') return;
			try {
				const res = await fetch(`/g/${id}/read-state`);
				if (!res.ok) return;
				const body: { readByAllUpTo: number | null } = await res.json();
				if (id === groupId) polledReadUpTo = body.readByAllUpTo;
			} catch {
				// Offline or a hiccup: the next tick tries again.
			}
		}, READ_STATE_POLL_MS);

		return () => clearInterval(timer);
	});

	function currentReactions(message: Statement): Reactions {
		const pick = myPicks[message.statementId];
		const saved = reactionsOf(message);

		return pick === undefined ? saved : withReaction(saved, data.uid, pick);
	}

	function forgetConfirmedPicks(next: Statement[]) {
		const waiting = untrack(() => myPicks);
		const saved = new Map(next.map((m) => [m.statementId, reactionsOf(m)[data.uid] ?? null]));
		myPicks = Object.fromEntries(Object.entries(waiting).filter(([id, pick]) => saved.get(id) !== pick));
	}

	/** Shows my reaction at once and saves it. Picking the same emoji again removes it. */
	function react(message: Statement, emoji: string) {
		const id = message.statementId;
		const inGroup = groupId;
		const pick = currentReactions(message)[data.uid] === emoji ? null : emoji;
		myPicks = { ...myPicks, [id]: pick };
		reactingTo = null;
		reactionError = '';
		// One at a time, so a quick change of mind is saved in the right order.
		saving = saving.then(async () => {
			try {
				const res = await fetch(`/g/${inGroup}/react`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ messageId: id, emoji: pick }),
				});
				if (!res.ok) throw new Error(`status ${res.status}`);
			} catch (e) {
				console.error('[chat] reaction not saved:', e instanceof Error ? e.message : e);
				if (inGroup !== groupId || myPicks[id] !== pick) return;
				const { [id]: _failed, ...rest } = myPicks;
				myPicks = rest;
				reactionError = $t('Your reaction was not saved. Try again.');
			}
		});
	}

	function startReply(message: Statement) {
		replyTo = message;
		inputEl?.focus();
	}

	function jumpTo(statementId: string) {
		const el = document.getElementById(`m-${statementId}`);
		if (!el) return;
		el.scrollIntoView({ block: 'center', behavior: 'smooth' });
		highlighted = statementId;
		setTimeout(() => (highlighted = null), HIGHLIGHT_MS);
	}

	/** Show my message at once with a clock; the server copy replaces it. */
	function addPending(body: string, quoted: Statement | null): string {
		const now = Date.now();
		const id = `pending-${now}`;
		const optimistic = {
			...(messages[messages.length - 1] ?? data.group),
			statementId: id,
			statement: body,
			creatorId: data.uid,
			reactions: undefined,
			createdAt: now,
			lastUpdate: now,
			replyTo: quoted
				? {
						statementId: quoted.statementId,
						statement: quoted.statement,
						creatorDisplayName: quoted.creator?.displayName ?? '',
					}
				: undefined,
		} as Statement;
		pending = [...pending, optimistic];

		return id;
	}
</script>

<svelte:window onfocus={onFocus} />

<svelte:head>
	<title>{groupName}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar
	title={groupName}
	{subtitle}
	backHref="/chats"
	titleHref={data.canRead ? `/g/${data.group.statementId}/info` : undefined}
>
	{#snippet leading()}
		<GroupIcon name={data.group.statement} announcements={data.isAnnouncements} size={40} />
	{/snippet}
</AppBar>

<div class="conversation" bind:this={scrollEl} onscroll={onScroll}>
	{#if form && 'error' in form && form.error}
		<p class="conversation__error" role="alert">{form.error}</p>
	{/if}

	{#if data.isAdmin && data.waiting.length > 0}
		<div class="conversation__requests"><JoinRequests waiting={data.waiting} /></div>
	{/if}

	{#if !data.canRead}
		<section class="conversation__gate">
			<GroupIcon name={data.group.statement} size={72} />
			<h2>{groupName}</h2>
			{#if data.role === 'waiting'}
				<p>{$t('Your request to join is waiting for an admin.')}</p>
			{:else}
				<p>{$t('Only members can read this group.')}</p>
				<JoinGroup
					policy={data.policy}
					communityName={data.community.statement}
					communityPolicy={data.communityPolicy}
					communityRole={data.communityRole}
				/>
			{/if}
		</section>
	{:else}
		<ol class="conversation__list" aria-live="polite">
			{#each rows as row (row.message.statementId)}
				{@const mine = row.message.creatorId === data.uid}
				{#if row.newDay}
					<li class="conversation__day"><span>{dayChip(row.message.createdAt, $lang, $t)}</span></li>
				{/if}
				{#if row.firstUnread}
					<li class="conversation__unread">
						<span>{unread === 1 ? $t('1 unread message') : $tp('{{count}} unread messages', { count: unread })}</span>
					</li>
				{/if}
				<li class:conversation__item--highlight={highlighted === row.message.statementId}>
					<MessageBubble
						message={row.message}
						{mine}
						firstInRun={row.firstInRun}
						showSender
						ticks={pendingIds.has(row.message.statementId)
							? 'pending'
							: ticksFor(row.message, readUpTo)}
						quotedSenderId={row.message.replyTo ? authorOf.get(row.message.replyTo.statementId) : undefined}
						reactions={currentReactions(row.message)}
						onReact={data.canReact && !pendingIds.has(row.message.statementId)
							? (message, anchor) => (reactingTo = { message, anchor })
							: undefined}
						onShowReactions={(message) => (reactionsShownId = message.statementId)}
						onReply={data.canPost && !pendingIds.has(row.message.statementId) ? startReply : undefined}
						onQuoteClick={jumpTo}
					/>
				</li>
			{:else}
				<li class="conversation__day"><span>{$t('No messages yet. Say hello.')}</span></li>
			{/each}
		</ol>
	{/if}

	{#if !atBottom}
		<button
			class="conversation__to-end"
			onclick={goDown}
			aria-label={newBelow.length === 0
				? $t('Go to latest messages')
				: newBelow.length === 1
					? $t('1 unread message')
					: $tp('{{count}} unread messages', { count: newBelow.length })}
		>
			<span class="conversation__to-end-count"><UnreadBadge count={newBelow.length} /></span>
			<span class="conversation__to-end-icon"><Icon name="chevron" size={20} /></span>
		</button>
	{/if}
</div>

{#if reactingTo}
	{@const target = reactingTo}
	<ReactionPicker
		anchor={target.anchor}
		mine={currentReactions(target.message)[data.uid]}
		text={target.message.statement}
		onpick={(emoji) => react(target.message, emoji)}
		onclose={() => (reactingTo = null)}
	/>
{/if}

{#if reactionsShown && Object.keys(currentReactions(reactionsShown)).length > 0}
	{@const shown = reactionsShown}
	{@const reactions = currentReactions(shown)}
	<ReactionList
		{reactions}
		uid={data.uid}
		nameOf={(id) => names.get(id) || $t('Anonymous')}
		canReact={data.canReact}
		onremove={() => {
			react(shown, reactions[data.uid]);
			reactionsShownId = null;
		}}
		onclose={() => (reactionsShownId = null)}
	/>
{/if}

{#if reactionError}
	<p class="conversation__reaction-error" role="alert">{reactionError}</p>
{/if}

{#if data.canRead}
	<footer class="conversation__footer">
		{#if data.canPost}
			<form
				method="POST"
				action="?/send"
				use:enhance={({ formData }) => {
					const id = addPending(String(formData.get('text') ?? '').trim(), replyTo);
					text = '';
					replyTo = null;
					sending = true;
					scrollToEnd(true);
					inputEl?.focus();

					return async ({ result, update }) => {
						sending = false;
						if (result.type === 'success') live = null;
						else text = String(formData.get('text') ?? '');
						await update({ reset: false });
						pending = pending.filter((p) => p.statementId !== id);
						scrollToEnd();
					};
				}}
			>
				<Composer bind:text bind:replyTo bind:inputEl disabled={sending} />
			</form>
		{:else if data.isAnnouncements}
			<p class="conversation__note">{$t('Only admins can send messages')}</p>
		{:else if !isMember}
			<div class="conversation__note">
				<JoinGroup
					policy={data.policy}
					communityName={data.community.statement}
					communityPolicy={data.communityPolicy}
					communityRole={data.communityRole}
				/>
			</div>
		{/if}
	</footer>
{/if}

<style lang="scss">
	.conversation {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		background-color: var(--chat-wallpaper);
		background-image: radial-gradient(var(--chat-wallpaper-dot) 1.5px, transparent 1.5px);
		background-size: 22px 22px;
	}
	.conversation__list {
		list-style: none;
		margin: 0;
		padding: var(--space-sm) 0 var(--space-md);
	}
	.conversation__day,
	.conversation__unread {
		display: flex;
		justify-content: center;
		margin: var(--space-sm) 0;

		span {
			padding: 4px 12px;
			border-radius: 8px;
			background: var(--chat-chip);
			box-shadow: var(--bubble-shadow);
			font-size: 0.78rem;
			color: var(--text-muted);
		}
	}
	.conversation__unread {
		background: color-mix(in srgb, var(--chat-chip) 55%, transparent);
		padding: 4px 0;

		span {
			border-radius: var(--radius-pill);
			box-shadow: none;
		}
	}
	.conversation__item--highlight {
		background: color-mix(in srgb, var(--chat-unread) 18%, transparent);
		transition: background 0.4s ease;
	}
	.conversation__error {
		margin: var(--space-sm) var(--space-md);
		color: var(--critique);
	}
	.conversation__reaction-error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		text-align: center;
		background: var(--chat-bar);
		color: var(--critique);
	}
	.conversation__requests {
		padding: 0 var(--space-md);
	}
	.conversation__gate {
		display: grid;
		justify-items: center;
		gap: var(--space-sm);
		padding: calc(var(--space-xl) * 2) var(--space-md);
		text-align: center;
		color: var(--text-muted);

		h2 {
			margin: var(--space-sm) 0 0;
			color: var(--text-primary);
		}
	}
	.conversation__to-end {
		position: sticky;
		bottom: var(--space-md);
		margin-inline-start: auto;
		margin-inline-end: var(--space-md);
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: none;
		border-radius: 50%;
		background: var(--chat-chip);
		color: var(--text-muted);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
		cursor: pointer;
	}
	.conversation__to-end-count {
		position: absolute;
		top: -0.7rem;
	}
	.conversation__to-end-icon {
		display: grid;
		transform: rotate(90deg);
	}
	.conversation__footer {
		background-color: var(--chat-wallpaper);
	}
	.conversation__note {
		margin: 0;
		padding: var(--space-md);
		text-align: center;
		font-size: 0.9rem;
		color: var(--text-muted);
		background: var(--chat-bar);
	}
</style>
