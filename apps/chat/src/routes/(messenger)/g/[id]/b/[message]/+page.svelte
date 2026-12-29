<!-- A branch: one message of the group on top, and the replies to it. The group's own chat stays short. -->
<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Role, type Statement } from '@freedi/shared-types';
	import type { ActionData, PageData } from './$types';
	import { lang, t, tp } from '$lib/i18n';
	import { updateScreen } from '$lib/screens';
	import { layoutConversation } from '$lib/groups/conversation';
	import { dayChip } from '$lib/groups/dates';
	import { goneText, mayHide } from '$lib/groups/hidden';
	import ModerateMessage from '$lib/components/messenger/ModerateMessage.svelte';
	import ReportDialog from '$lib/components/messenger/ReportDialog.svelte';
	import SuspendedNote from '$lib/components/messenger/SuspendedNote.svelte';
	import { slowModeOf, waitsInSlowMode, type WithSlowMode } from '$lib/groups/slowMode';
	import { SlowModeWait } from '$lib/groups/slowModeWait.svelte';
	import SlowModeNote from '$lib/components/messenger/SlowModeNote.svelte';
	import type { ReportTarget } from '$lib/groups/reports';
	import { MessageReactions } from '$lib/groups/messageReactions.svelte';
	import { MessageVotes } from '$lib/groups/messageVotes.svelte';
	import VoteCount from '$lib/components/messenger/VoteCount.svelte';
	import { parseMentions } from '$lib/groups/mentions';
	import { pendingMessage, putBack } from '$lib/groups/pending';
	import { linesFrom } from '$lib/groups/messageText';
	import { subscribeToGroupMessages } from '$lib/groups/realtimeGroup';
	import { watchGroups } from '$lib/groups/watchGroups';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import BranchFollowBell from '$lib/components/messenger/BranchFollowBell.svelte';
	import { OwnMessageActions } from '$lib/groups/ownMessageActions.svelte';
	import DeleteMessage from '$lib/components/messenger/DeleteMessage.svelte';
	import Composer from '$lib/components/messenger/Composer.svelte';
	import MessageBubble from '$lib/components/messenger/MessageBubble.svelte';
	import ReactionLayer from '$lib/components/messenger/ReactionLayer.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const NEAR_BOTTOM_PX = 160;

	let live = $state<Statement[] | null>(null);
	let liveRoot = $state<Statement | null>(null);
	/** The group's own document, for its slow mode. */
	let liveGroup = $state<Statement | null>(null);
	/** Puts the later lines in the message on top, which arrives without them. */
	let withLines = $state.raw(linesFrom([]));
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

	const groupId = $derived(data.group.statementId);
	const rootId = $derived(data.root.statementId);
	const accessScope = $derived(data.group.accessScope);
	const slowSeconds = $derived(slowModeOf(liveGroup?.statementId === groupId ? liveGroup : data.group));
	const slowExempt = $derived(!waitsInSlowMode(data.role, data.communityRole));
	const myWait = $derived(slowExempt ? 0 : slowSeconds);
	const slow = new SlowModeWait(() => myWait);
	$effect.pre(() => slow.open(rootId, data.fromMemory ? undefined : data.lastMessage));

	const root = $derived(liveRoot ? withLines(liveRoot) : data.root);
	const rootGone = $derived(goneText(root));
	const replies = $derived.by(() => {
		const confirmed = live ?? data.replies;
		const known = new Set(confirmed.map((m) => m.statementId));

		return [...confirmed, ...pending.filter((p) => !known.has(p.statementId))];
	});
	const pendingIds = $derived(new Set(pending.map((p) => p.statementId)));
	const rows = $derived(layoutConversation(replies, data.uid));
	const people = $derived(data.members.filter((m) => m.uid !== data.uid));
	const byId = $derived(new Map(replies.map((m) => [m.statementId, m])));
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
			...[root, ...replies].map((m) => [m.creatorId, m.creator?.displayName ?? ''] as const),
			...data.members.map((m) => [m.uid, m.displayName] as const),
		]),
	);
	const reactions = new MessageReactions(
		() => groupId,
		() => data.uid,
	);
	const votes = new MessageVotes(
		() => groupId,
		() => data.myVotes,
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
		const inGroup = groupId;
		live = null;
		liveRoot = null;
		liveGroup = null;
		withLines = linesFrom([]);
		pending = [];
		replyTo = null;
		own.reset();
		moderating = null;
		reporting = null;
		reactions.reset();
		votes.reset();
		following = true;
		scrollToEnd();
		const stopReplies = subscribeToGroupMessages({ statementId: id, accessScope }, (next, lines) => {
			live = next;
			withLines = lines;
			updateScreen(`b/${id}`, (branch) => ({ ...branch, replies: next }));
			reactions.forgetConfirmed(liveRoot ? [liveRoot, ...next] : next);
			votes.forgetCounted(next);
			if (following) scrollToEnd();
		});
		const stopDocs = watchGroups([id, inGroup], (changedId, message) => {
			if (!message) return;
			if (changedId === inGroup) {
				liveGroup = message;
				const { chatSlowMode } = message as WithSlowMode;
				updateScreen(`b/${id}`, (branch) => ({ ...branch, group: { ...branch.group, chatSlowMode } }));

				return;
			}
			liveRoot = message;
			reactions.forgetConfirmed([message, ...(live ?? [])]);
			votes.forgetCounted([message]);
		});

		return () => {
			stopReplies();
			stopDocs();
		};
	});

	/** The reply that a search result opens. After the effect above, which goes to the end. */
	const target = $derived(page.url.searchParams.get('m'));
	$effect(() => {
		const id = target;
		void rootId;
		if (!id) return;
		following = false;
		void tick().then(() => jumpTo(id, 'instant'));
	});

	function startReply(message: Statement) {
		own.cancelEdit();
		replyTo = message;
		inputEl?.focus();
	}

	function jumpTo(statementId: string, behavior: 'smooth' | 'instant' = 'smooth') {
		document.getElementById(`m-${statementId}`)?.scrollIntoView({ block: 'center', behavior });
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
		quoted={message.replyTo ? byId.get(message.replyTo.statementId) : undefined}
		reactions={reactions.of(message)}
		onReact={(data.canReact || (data.suspended && message.creatorId === data.uid)) && !waiting ? (target, anchor) => (reactions.target = { message: target, anchor }) : undefined}
		onShowReactions={(target) => (reactions.shownId = target.statementId)}
		onReply={waiting ? undefined : onReply}
		onEdit={data.canPost && !waiting && message.creatorId === data.uid ? own.startEdit : undefined}
		onDelete={(data.canPost || data.suspended) && !waiting && message.creatorId === data.uid ? own.askDelete : undefined}
		onModerate={mayModerate(message) ? (target) => (moderating = target) : undefined}
		onReport={mayReport(message) ? askReport : undefined}
		onQuoteClick={jumpTo}
	/>
	{#if !goneText(message)}
		<VoteCount counts={votes.counts(message)} vote={votes.mine(message)} mine={message.creatorId === data.uid} />
	{/if}
{/snippet}

<AppBar title={$t('Replies to the message')} subtitle={rootGone ? $t(rootGone) : root.statement} backHref={`/g/${groupId}`}>
	{#snippet actions()}<BranchFollowBell {groupId} messageId={rootId} />{/snippet}
</AppBar>

<div class="thread" bind:this={scrollEl} onscroll={onScroll}>
	{#if form && 'error' in form && form.error && !('lastMessage' in form)}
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

<DeleteMessage bind:message={own.deleting} />
<ModerateMessage bind:message={moderating} {groupId} />
<ReportDialog bind:target={reporting} />

<ReactionLayer {reactions} {votes} messages={[root, ...replies]} uid={data.uid} {names} canReact={data.canReact} onEdit={data.canPost ? own.startEdit : undefined} onDelete={data.canPost || data.suspended ? own.askDelete : undefined} onHide={(message) => (moderating = message)} mayHide={mayModerate} onReport={askReport} {mayReport} />

<footer class="thread__footer">
	<SuspendedNote suspended={data.suspended} placeIds={[groupId, data.group.parentId]} />
	{#if data.canPost}
		<form
			method="POST"
			action={own.editing ? '?/edit' : '?/send'}
			use:enhance={({ formData }) => {
				const saveEdit = own.saveEdit();
				if (saveEdit) return saveEdit;
				const mine = pendingMessage(root.statementId, String(formData.get('text') ?? '').trim(), data.uid, replyTo, parseMentions(formData.get('mentions')));
				formData.set('newId', mine.statementId);
				pending = [...pending, mine];
				text = '';
				const quoted = replyTo;
				replyTo = null;
				sending = true;
				scrollToEnd();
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
					pending = pending.filter((p) => p.statementId !== mine.statementId);
					scrollToEnd();
				};
			}}
		>
			<SlowModeNote seconds={slowSeconds} exempt={slowExempt} wait={slow} />
			<Composer {people} bind:text bind:replyTo bind:editing={own.editing} bind:inputEl disabled={sending || own.saving} waiting={slow.left > 0 || (sending && myWait > 0)} />
		</form>
	{:else if data.isAnnouncements && !data.suspended}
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
