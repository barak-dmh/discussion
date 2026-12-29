<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import { Role, type Statement } from '@freedi/shared-types';
	import type { ActionData, PageData } from './$types';
	import { lang, t, tp } from '$lib/i18n';
	import { markGroupsSeen } from '$lib/groups/markSeen';
	import { updateScreen } from '$lib/screens';
	import { dayChip } from '$lib/groups/dates';
	import { eventText, eventsOf, timeline } from '$lib/groups/events';
	import { countUnread, layoutConversation, ticksFor } from '$lib/groups/conversation';
	import type { Votes } from '$lib/groups/votes';
	import { subscribeToGroupMessages } from '$lib/groups/realtimeGroup';
	import { watchGroups } from '$lib/groups/watchGroups';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import JoinGroup from '$lib/components/groups/JoinGroup.svelte';
	import JoinRequests from '$lib/components/groups/JoinRequests.svelte';
	import UnreadBadge from '$lib/components/groups/UnreadBadge.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import { OwnMessageActions } from '$lib/groups/ownMessageActions.svelte';
	import DeleteMessage from '$lib/components/messenger/DeleteMessage.svelte';
	import Composer from '$lib/components/messenger/Composer.svelte';
	import Icon from '$lib/components/messenger/Icon.svelte';
	import MessageBubble from '$lib/components/messenger/MessageBubble.svelte';
	import BranchLink from '$lib/components/messenger/BranchLink.svelte';
	import ReactionLayer from '$lib/components/messenger/ReactionLayer.svelte';
	import { MessageReactions } from '$lib/groups/messageReactions.svelte';
	import { MessageVotes } from '$lib/groups/messageVotes.svelte';
	import VoteCount from '$lib/components/messenger/VoteCount.svelte';
	import { branchPath } from '$lib/groups/model';
	import { goneText, mayHide } from '$lib/groups/hidden';
	import ModerateMessage from '$lib/components/messenger/ModerateMessage.svelte';
	import ReportDialog from '$lib/components/messenger/ReportDialog.svelte';
	import SuspendedNote from '$lib/components/messenger/SuspendedNote.svelte';
	import { howLong, slowModeOf, waitsInSlowMode, type WithSlowMode } from '$lib/groups/slowMode';
	import { SlowModeWait } from '$lib/groups/slowModeWait.svelte';
	import SlowModeNote from '$lib/components/messenger/SlowModeNote.svelte';
	import type { ReportTarget } from '$lib/groups/reports';
	import { parseMentions, type Mention } from '$lib/groups/mentions';
	import { pendingMessage, putBack } from '$lib/groups/pending';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const SEEN_DEBOUNCE_MS = 2000;
	const NEAR_BOTTOM_PX = 160;
	const HIGHLIGHT_MS = 1600;
	const MAX_NAMES_IN_SUBTITLE = 4;
	const READ_STATE_POLL_MS = 15_000;

	let live = $state<Statement[] | null>(null);
	// The group's own document, for its name and grey lines.
	let liveGroup = $state<Statement | null>(null);
	/** From before a message that a search opened, when it is older than the messages the page loads. */
	let older = $state<{ messages: Statement[]; myVotes: Votes } | null>(null);
	// Fresher than `data.readByAllUpTo` once polled; reset when the page data changes.
	let polledReadUpTo = $state<number | null>(null);
	let pending = $state<Statement[]>([]);
	let replyTo = $state<Statement | null>(null);
	let text = $state('');
	let sending = $state(false);
	let scrollEl: HTMLDivElement | undefined = $state();
	let inputEl: HTMLTextAreaElement | undefined = $state();
	const own = new OwnMessageActions({
		setText: (value) => (text = value),
		clearReply: () => (replyTo = null),
		focus: () => inputEl?.focus(),
	});
	let atBottom = $state(true);
	// Scrolled up while messages arrive: the time of the last one before them.
	let belowSince = $state<number | null>(null);
	let highlighted = $state<string | null>(null);
	const reactions = new MessageReactions(
		() => groupId,
		() => data.uid,
	);
	const votes = new MessageVotes(
		() => groupId,
		() => ({ ...older?.myVotes, ...data.myVotes }),
	);

	const group = $derived(liveGroup?.statementId === data.group.statementId ? liveGroup : data.group);
	const slowSeconds = $derived(slowModeOf(group));
	const slowExempt = $derived(!waitsInSlowMode(data.role, data.communityRole));
	const myWait = $derived(slowExempt ? 0 : slowSeconds);
	const slow = new SlowModeWait(() => myWait);
	$effect.pre(() => slow.open(data.group.statementId, data.fromMemory ? undefined : data.lastMessage));

	const groupName = $derived(data.isAnnouncements ? $t('Announcements') : group.statement);
	const isMember = $derived(
		data.role === 'admin' || data.role === 'member' || data.role === 'statement-creator',
	);
	const messages = $derived.by(() => {
		const confirmed = live ?? data.messages;
		const known = new Set(confirmed.map((m) => m.statementId));
		const first = confirmed[0]?.createdAt ?? 0;
		const earlier = older?.messages.filter((m) => m.createdAt <= first && !known.has(m.statementId)) ?? [];

		return [...earlier, ...confirmed, ...pending.filter((p) => !known.has(p.statementId))];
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
	const items = $derived(timeline(rows, eventsOf(group)));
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
	const people = $derived(data.members.filter((m) => m.uid !== data.uid));
	const byId = $derived(new Map(messages.map((m) => [m.statementId, m])));
	/** The message an admin was asked to hide or to bring back. */
	let moderating = $state<Statement | null>(null);
	const roleOf = $derived(new Map(data.members.map((m) => [m.uid, m.role])));
	const communityAdmins = $derived(new Set(data.communityAdmins));
	const mayModerate = (message: Statement) =>
		message.creatorId !== data.uid &&
		!pendingIds.has(message.statementId) &&
		mayHide({ group: data.role, community: data.communityRole }, {
			group: roleOf.get(message.creatorId),
			community: communityAdmins.has(message.creatorId) ? Role.admin : null,
		});
	/** Who may hide it has no need to report it. */
	const mayReport = (message: Statement) =>
		(data.canReact || data.suspended !== null) && message.creatorId !== data.uid && !pendingIds.has(message.statementId) && !mayModerate(message);
	let reporting = $state<ReportTarget | null>(null);
	const askReport = (message: Statement) => (reporting = { kind: 'message', id: message.statementId });
	const names = $derived(
		new Map([
			...messages.map((m) => [m.creatorId, m.creator?.displayName ?? ''] as const),
			...data.members.map((m) => [m.uid, m.displayName] as const),
		]),
	);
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

	/** The message whose branch I come back from: the conversation opens there. */
	let cameFrom: string | undefined;
	afterNavigate(({ from }) => {
		cameFrom = from?.params?.id === groupId ? from.params.message : undefined;
		if (cameFrom) scrollToStart();
	});

	/** The message that a search result opens. */
	const target = $derived(page.url.searchParams.get('m'));

	/** Where I start reading: the message I looked for or came back to, else the first unread, else the end. */
	async function scrollToStart() {
		await tick();
		const goal = target ?? cameFrom;
		const back = goal && document.getElementById(`m-${goal}`);
		const divider = back || scrollEl?.querySelector('.conversation__unread');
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
		void markGroupsSeen([id]);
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

	/** Its message count, name, grey lines or slow mode changed. */
	function onGroupChange(id: string, next: Statement | undefined) {
		if (member) reportSeen();
		if (!next) return;
		const stick = following && eventsOf(next).at(-1)?.id !== eventsOf(group).at(-1)?.id;
		liveGroup = next;
		const { statement } = next;
		const chatEvents = eventsOf(next);
		const { chatSlowMode } = next as WithSlowMode;
		const changed = { statement, chatEvents, chatSlowMode };
		updateScreen(`g/${id}`, (screen) => ({ ...screen, group: { ...screen.group, ...changed } }));
		if (stick) scrollToEnd(true);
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
		older = null;
		liveGroup = null;
		belowSince = null;
		pending = [];
		replyTo = null;
		own.reset();
		moderating = null;
		reporting = null;
		reactions.reset();
		votes.reset();
		scrollToStart();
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
			reactions.forgetConfirmed(next);
			votes.forgetCounted(next);
			if (stick && !first) scrollToEnd(true);
			if (!first) reportSeen();
			first = false;
		});

		// The server may count a message some time after it arrived. What was marked
		// seen before that is one short, so mark it again when the count changes.
		// Admins of the community may read here without being members: they see its grey lines too.
		const stopCount = watchGroups([id], onGroupChange);

		return () => {
			stop();
			stopCount();
			seenWaiting = false;
			clearTimeout(seenTimer);
			// I left before the refresh or the timer: what was on screen is still seen.
			if (mayReport && unreported && document.hasFocus()) sendSeen(id);
		};
	});

	$effect(() => {
		void groupId;
		if (!readable || !member || !fresh) return;
		if (untrack(() => atBottom)) scrollToStart();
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

	function startReply(message: Statement) {
		own.cancelEdit();
		replyTo = message;
		inputEl?.focus();
	}

	$effect(() => {
		const id = target;
		const inGroup = groupId;
		if (id && readable) untrack(() => void openAt(inGroup, id));
	});

	async function openAt(inGroup: string, id: string) {
		if (!messages.some((m) => m.statementId === id)) {
			try {
				const res = await fetch(`/api/messages-from?${new URLSearchParams({ group: inGroup, message: id })}`);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const loaded = await res.json();
				// Another result, or another group, was opened meanwhile.
				if (inGroup !== groupId || id !== target) return;
				older = loaded;
			} catch (e) {
				console.error('[chat] message not found:', e instanceof Error ? e.message : e);

				return;
			}
		}
		await tick();
		following = false;
		jumpTo(id, 'instant');
	}

	function jumpTo(statementId: string, behavior: 'smooth' | 'instant' = 'smooth') {
		const el = document.getElementById(`m-${statementId}`);
		if (!el) return;
		el.scrollIntoView({ block: 'center', behavior });
		highlighted = statementId;
		setTimeout(() => (highlighted = null), HIGHLIGHT_MS);
	}

	/** Show my message at once with a clock; the server copy replaces it. */
	function addPending(body: string, quoted: Statement | null, mentions: Mention[]): string {
		const message = pendingMessage(data.group.statementId, body, data.uid, quoted, mentions);
		pending = [...pending, message];

		return message.statementId;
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
	backOnDesktop={false}
	titleHref={data.canRead ? `/g/${data.group.statementId}/info` : undefined}
>
	{#snippet leading()}
		<GroupIcon name={group.statement} announcements={data.isAnnouncements} size={40} />
	{/snippet}
	{#snippet actions()}
		{#if data.canRead}
			<a class="icon-btn" href={`/g/${groupId}/search`} aria-label={$t('Search messages')}><Icon name="search" /></a>
		{/if}
	{/snippet}
</AppBar>

<div class="conversation" bind:this={scrollEl} onscroll={onScroll}>
	{#if form && 'error' in form && form.error && !('lastMessage' in form)}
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
			{#each items as item (item.id)}
				{#if item.newDay}
					<li class="conversation__day"><span>{dayChip(item.at, $lang, $t)}</span></li>
				{/if}
				{#if item.kind === 'event'}
					{@const line = eventText(item.event, data.uid, (seconds) => howLong(seconds, $lang, $t))}
					<li class="conversation__day conversation__event"><span>{$tp(line.key, line.params)}</span></li>
				{:else}
					{@const row = item.row}
					{@const mine = row.message.creatorId === data.uid}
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
							quoted={row.message.replyTo ? byId.get(row.message.replyTo.statementId) : undefined}
							reactions={reactions.of(row.message)}
							onReact={(data.canReact || (data.suspended && mine)) && !pendingIds.has(row.message.statementId)
								? (message, anchor) => (reactions.target = { message, anchor })
								: undefined}
							onShowReactions={(message) => (reactions.shownId = message.statementId)}
							onReply={data.canPost && !pendingIds.has(row.message.statementId) ? startReply : undefined}
							onEdit={mine && data.canPost && !pendingIds.has(row.message.statementId) ? own.startEdit : undefined}
							onDelete={mine && !pendingIds.has(row.message.statementId) ? own.askDelete : undefined}
							onModerate={mayModerate(row.message) ? (message) => (moderating = message) : undefined}
							onReport={mayReport(row.message) ? askReport : undefined}
							onQuoteClick={jumpTo}
							branchHref={data.canPost && !pendingIds.has(row.message.statementId)
								? branchPath(groupId, row.message.statementId)
								: undefined}
						/>
						{#if !goneText(row.message)}<VoteCount counts={votes.counts(row.message)} vote={votes.mine(row.message)} {mine} />{/if}
						<BranchLink message={row.message} {mine} href={branchPath(groupId, row.message.statementId)} />
					</li>
				{/if}
			{/each}
			{#if messages.length === 0}
				<li class="conversation__day"><span>{$t('No messages yet. Say hello.')}</span></li>
			{/if}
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

<DeleteMessage bind:message={own.deleting} />
<ModerateMessage bind:message={moderating} {groupId} />
<ReportDialog bind:target={reporting} />

<ReactionLayer
	{reactions}
	{votes}
	{messages}
	uid={data.uid}
	{names}
	canReact={data.canReact}
	onEdit={data.canPost ? own.startEdit : undefined}
	onDelete={data.canPost || data.suspended ? own.askDelete : undefined}
	onHide={(message) => (moderating = message)}
	mayHide={mayModerate}
	onReport={askReport}
	{mayReport}
	branchHrefOf={(message) => (data.canPost ? branchPath(groupId, message.statementId) : undefined)}
/>

{#if data.canRead}
	<footer class="conversation__footer">
		<SuspendedNote suspended={data.suspended} placeIds={[groupId, data.community.statementId]} />
		{#if data.canPost}
			<form
				method="POST"
				action={own.editing ? '?/edit' : '?/send'}
				use:enhance={({ formData }) => {
					const saveEdit = own.saveEdit();
					if (saveEdit) return saveEdit;
					const id = addPending(String(formData.get('text') ?? '').trim(), replyTo, parseMentions(formData.get('mentions')));
					formData.set('newId', id);
					text = '';
					const quoted = replyTo;
					replyTo = null;
					sending = true;
					scrollToEnd(true);
					inputEl?.focus();

					return async ({ result, update }) => {
						slow.answered(result);
						sending = false;
						if (result.type === 'success') live = null;
						else {
							own.cancelEdit();
							text = putBack(String(formData.get('text') ?? ''), text);
							replyTo ??= quoted;
						}
						await update({ reset: false });
						pending = pending.filter((p) => p.statementId !== id);
						scrollToEnd();
					};
				}}
			>
				<SlowModeNote seconds={slowSeconds} exempt={slowExempt} wait={slow} />
				<Composer {people} bind:text bind:replyTo bind:editing={own.editing} bind:inputEl disabled={sending || own.saving} waiting={slow.left > 0 || (sending && myWait > 0)} />
			</form>
		{:else if data.suspended}<!-- Said above. -->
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
	.conversation__event span {
		max-width: 85%;
		text-align: center;
		overflow-wrap: anywhere;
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
