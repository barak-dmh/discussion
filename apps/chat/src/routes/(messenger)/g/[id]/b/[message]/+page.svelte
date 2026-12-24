<!-- A branch: one message of the group on top, and the replies to it. The group's own chat stays short. -->
<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import type { Statement } from '@freedi/shared-types';
	import type { ActionData, PageData } from './$types';
	import { lang, t, tp } from '$lib/i18n';
	import { updateScreen } from '$lib/screens';
	import { layoutConversation } from '$lib/groups/conversation';
	import { dayChip } from '$lib/groups/dates';
	import { MessageReactions } from '$lib/groups/messageReactions.svelte';
	import { pendingMessage } from '$lib/groups/pending';
	import { subscribeToGroupMessages } from '$lib/groups/realtimeGroup';
	import { watchGroups } from '$lib/groups/watchGroups';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import DeleteMessage from '$lib/components/messenger/DeleteMessage.svelte';
	import Composer from '$lib/components/messenger/Composer.svelte';
	import MessageBubble from '$lib/components/messenger/MessageBubble.svelte';
	import ReactionLayer from '$lib/components/messenger/ReactionLayer.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const NEAR_BOTTOM_PX = 160;

	let live = $state<Statement[] | null>(null);
	let liveRoot = $state<Statement | null>(null);
	let pending = $state<Statement[]>([]);
	let replyTo = $state<Statement | null>(null);
	// My message whose text is in the box, being changed.
	let editing = $state<Statement | null>(null);
	// My message I was asked to delete: the confirm dialog is open while it is set.
	let deleting = $state<Statement | null>(null);
	let text = $state('');
	let sending = $state(false);
	let scrollEl: HTMLDivElement | undefined = $state();
	let inputEl: HTMLTextAreaElement | undefined = $state();

	const groupId = $derived(data.group.statementId);
	const rootId = $derived(data.root.statementId);
	const accessScope = $derived(data.group.accessScope);
	const root = $derived(liveRoot ?? data.root);
	const replies = $derived.by(() => {
		const confirmed = live ?? data.replies;
		const known = new Set(confirmed.map((m) => m.statementId));

		return [...confirmed, ...pending.filter((p) => !known.has(p.statementId))];
	});
	const pendingIds = $derived(new Set(pending.map((p) => p.statementId)));
	const rows = $derived(layoutConversation(replies, data.uid));
	const authorOf = $derived(new Map(replies.map((m) => [m.statementId, m.creatorId])));
	const names = $derived(
		new Map([
			...[root, ...replies].map((m) => [m.creatorId, m.creator?.displayName ?? ''] as const),
			...data.members.map((m) => [m.uid, m.displayName] as const),
		]),
	);
	const reactions = new MessageReactions(
		() => groupId,
		() => data.uid,
	);

	async function scrollToEnd() {
		await tick();
		scrollEl?.scrollTo({ top: scrollEl.scrollHeight });
	}

	// As in the group: moving up stops new replies from pulling the view along.
	let following = true;
	let lastTop = 0;
	function onScroll() {
		if (!scrollEl) return;
		const { scrollTop, scrollHeight, clientHeight } = scrollEl;
		if (scrollHeight - scrollTop - clientHeight < NEAR_BOTTOM_PX) following = true;
		else if (scrollTop < lastTop) following = false;
		lastTop = scrollTop;
	}

	$effect(() => {
		const id = rootId;
		live = null;
		liveRoot = null;
		pending = [];
		replyTo = null;
		editing = null;
		reactions.reset();
		following = true;
		scrollToEnd();
		const stopReplies = subscribeToGroupMessages({ statementId: id, accessScope }, (next) => {
			live = next;
			updateScreen(`b/${id}`, (branch) => ({ ...branch, replies: next }));
			reactions.forgetConfirmed(liveRoot ? [liveRoot, ...next] : next);
			if (following) scrollToEnd();
		});
		const stopRoot = watchGroups([id], (_, message) => {
			if (!message) return;
			liveRoot = message;
			reactions.forgetConfirmed([message, ...(live ?? [])]);
		});

		return () => {
			stopReplies();
			stopRoot();
		};
	});

	function askDelete(message: Statement) {
		deleting = message;
	}

	function startEdit(message: Statement) {
		replyTo = null;
		editing = message;
		text = message.statement;
		inputEl?.focus();
	}

	function startReply(message: Statement) {
		if (editing) {
			editing = null;
			text = '';
		}
		replyTo = message;
		inputEl?.focus();
	}

	function jumpTo(statementId: string) {
		document.getElementById(`m-${statementId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	}
</script>

<svelte:head>
	<title>{$t('Replies to the message')}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet bubble(message: Statement, firstInRun: boolean, onReply?: (message: Statement) => void)}
	{@const waiting = pendingIds.has(message.statementId)}
	<MessageBubble
		{message}
		mine={message.creatorId === data.uid}
		{firstInRun}
		showSender
		ticks={waiting ? 'pending' : 'sent'}
		quotedSenderId={message.replyTo ? authorOf.get(message.replyTo.statementId) : undefined}
		reactions={reactions.of(message)}
		onReact={data.canReact && !waiting ? (target, anchor) => (reactions.target = { message: target, anchor }) : undefined}
		onShowReactions={(target) => (reactions.shownId = target.statementId)}
		onReply={waiting ? undefined : onReply}
		onEdit={data.canPost && !waiting && message.creatorId === data.uid ? startEdit : undefined}
		onDelete={data.canPost && !waiting && message.creatorId === data.uid ? askDelete : undefined}
		onQuoteClick={jumpTo}
	/>
{/snippet}

<AppBar title={$t('Replies to the message')} subtitle={root.deletedAt ? $t('This message was deleted') : root.statement} backHref={`/g/${groupId}`} />

<div class="thread" bind:this={scrollEl} onscroll={onScroll}>
	{#if form && 'error' in form && form.error}
		<p class="thread__error" role="alert">{form.error}</p>
	{/if}
	<div class="thread__root">{@render bubble(root, true)}</div>
	<p class="thread__chip">
		<span>
			{#if replies.length === 0}{$t('No replies yet. Write the first one.')}
			{:else if replies.length === 1}{$t('1 reply')}
			{:else}{$tp('{{count}} replies', { count: replies.length })}{/if}
		</span>
	</p>
	<ol class="thread__list" aria-live="polite">
		{#each rows as row, i (row.message.statementId)}
			{#if row.newDay && i > 0}
				<li class="thread__chip"><span>{dayChip(row.message.createdAt, $lang, $t)}</span></li>
			{/if}
			<li>{@render bubble(row.message, row.firstInRun, data.canPost ? startReply : undefined)}</li>
		{/each}
	</ol>
</div>

<DeleteMessage bind:message={deleting} />

<ReactionLayer {reactions} messages={[root, ...replies]} uid={data.uid} {names} canReact={data.canReact} onEdit={data.canPost ? startEdit : undefined} onDelete={data.canPost ? askDelete : undefined} />

<footer class="thread__footer">
	{#if data.canPost}
		<form
			method="POST"
			action={editing ? '?/edit' : '?/send'}
			use:enhance={({ formData }) => {
				if (editing) {
					sending = true;

					return async ({ result, update }) => {
					sending = false;
					if (result.type === 'success') {
						editing = null;
						text = '';
					}
					await update({ reset: false });
					};
				}
				const mine = pendingMessage(root, String(formData.get('text') ?? '').trim(), data.uid, replyTo);
				pending = [...pending, mine];
				text = '';
				replyTo = null;
				sending = true;
				scrollToEnd();
				inputEl?.focus();

				return async ({ result, update }) => {
					sending = false;
					if (result.type === 'success') live = null;
					else text = String(formData.get('text') ?? '');
					await update({ reset: false });
					pending = pending.filter((p) => p.statementId !== mine.statementId);
					scrollToEnd();
				};
			}}
		>
			<Composer bind:text bind:replyTo bind:editing bind:inputEl disabled={sending} />
		</form>
	{:else if data.isAnnouncements}
		<p class="thread__note">{$t('Only admins can send messages')}</p>
	{/if}
</footer>

<style lang="scss">
	.thread {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding-bottom: var(--space-md);
		background-color: var(--chat-wallpaper);
		background-image: radial-gradient(var(--chat-wallpaper-dot) 1.5px, transparent 1.5px);
		background-size: 22px 22px;
	}
	.thread__root {
		padding-block: var(--space-sm);
		background: color-mix(in srgb, var(--chat-chip) 55%, transparent);
	}
	.thread__list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.thread__chip {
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
	.thread__error {
		margin: var(--space-sm) var(--space-md);
		color: var(--critique);
	}
	.thread__footer {
		background-color: var(--chat-wallpaper);
	}
	.thread__note {
		margin: 0;
		padding: var(--space-md);
		text-align: center;
		font-size: 0.9rem;
		color: var(--text-muted);
		background: var(--chat-bar);
	}
</style>
