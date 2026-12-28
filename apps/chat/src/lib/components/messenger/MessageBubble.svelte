<script lang="ts">
	import type { Statement } from '@freedi/shared-types';
	import { isRTL, lang, t, tp } from '$lib/i18n';
	import { lastLineDirection } from '$lib/chat/direction';
	import { clockTime } from '$lib/groups/dates';
	import { goneText, isHidden } from '$lib/groups/hidden';
	import { fullText } from '$lib/groups/messageText';
	import { summarize, type Reactions } from '$lib/groups/reactions';
	import { senderColour, type Ticks } from '$lib/groups/conversation';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from './Icon.svelte';
	import LinkedText from './LinkedText.svelte';
	import Attachments from './Attachments.svelte';

	let {
		message,
		mine,
		firstInRun,
		ticks,
		showSender,
		quoted,
		reactions = {},
		onReact,
		onShowReactions,
		onReply,
		onEdit,
		onDelete,
		onModerate,
		onReport,
		onQuoteClick,
		branchHref,
	}: {
		message: Statement;
		mine: boolean;
		firstInRun: boolean;
		ticks?: Ticks;
		/** Group chats show the sender's name and avatar on others' messages. */
		showSender: boolean;
		/** The quoted message, when it is still on screen: for its colour, and why it is gone. */
		quoted?: Statement;
		reactions?: Reactions;
		/** Opens the reaction bar over the bubble. Missing when I may not react. */
		onReact?: (message: Statement, bubble: DOMRect) => void;
		onShowReactions?: (message: Statement) => void;
		onReply?: (message: Statement) => void;
		/** Puts my own message back in the box to change it. Missing on other people's. */
		onEdit?: (message: Statement) => void;
		/** Asks to delete my own message. Missing on other people's. */
		onDelete?: (message: Statement) => void;
		/** Asks to hide this message, or to bring it back. Missing when I may not. */
		onModerate?: (message: Statement) => void;
		/** Asks to report this message to the admins. Missing when I may not. */
		onReport?: (message: Statement) => void;
		onQuoteClick?: (statementId: string) => void;
		/** Opens the replies to this message. Missing when I may not reply there. */
		branchHref?: string;
	} = $props();

	const SWIPE_TRIGGER_PX = 56;
	const SWIPE_MAX_PX = 72;
	const LONG_PRESS_MS = 450;
	const LONG_PRESS_SLOP_PX = 8;

	let dx = $state(0);
	let startX = 0;
	let startY = 0;
	let tracking = false;
	let bubbleEl: HTMLDivElement;
	let pressTimer: ReturnType<typeof setTimeout> | undefined;

	const summary = $derived(summarize(reactions));

	const time = $derived(clockTime(message.createdAt, $lang));
	const edited = $derived(Boolean(message.editedAt));
	// Deleted or hidden: the bubble stays in place, but nothing can be done with it.
	const goneKey = $derived(goneText(message));
	const gone = $derived(goneKey !== null);
	const text = $derived(fullText(message));
	// Each line has its own direction. A last line that runs against the page has its free end on
	// the other side, so the time gets a line of its own instead of a reserved gap.
	const lastLine = $derived(lastLineDirection(text, message.mentions?.map((m) => m.name)));
	const against = $derived(lastLine !== null && (lastLine === 'rtl') !== isRTL($lang));
	const colour = $derived(senderColour(message.creatorId));
	const replyColour = $derived(senderColour(quoted?.creatorId ?? message.replyTo?.creatorDisplayName ?? ''));

	// Swipe toward the reading direction's end to reply (WhatsApp gesture).
	function dirSign(): number {
		return document.documentElement.dir === 'rtl' ? -1 : 1;
	}
	function react() {
		onReact?.(message, bubbleEl.getBoundingClientRect());
	}
	function onPointerDown(e: PointerEvent) {
		if (e.pointerType === 'mouse') return;
		clearTimeout(pressTimer);
		// Holding a finger on the bubble opens the reactions.
		if (!gone && onReact && bubbleEl.contains(e.target as Node)) {
			pressTimer = setTimeout(() => {
				tracking = false;
				dx = 0;
				react();
			}, LONG_PRESS_MS);
		}
		tracking = Boolean(onReply) && !gone;
		startX = e.clientX;
		startY = e.clientY;
	}
	function onPointerMove(e: PointerEvent) {
		if (Math.hypot(e.clientX - startX, e.clientY - startY) > LONG_PRESS_SLOP_PX) clearTimeout(pressTimer);
		if (!tracking) return;
		const moved = (e.clientX - startX) * dirSign();
		if (Math.abs(e.clientY - startY) > Math.abs(moved)) {
			tracking = false;
			dx = 0;

			return;
		}
		dx = Math.max(0, Math.min(SWIPE_MAX_PX, moved)) * dirSign();
	}
	function onPointerUp() {
		clearTimeout(pressTimer);
		if (tracking && Math.abs(dx) >= SWIPE_TRIGGER_PX) onReply?.(message);
		tracking = false;
		dx = 0;
	}
	/** Android opens its own menu on a long press, right over ours. */
	function onContextMenu(e: Event) {
		if (!gone && onReact && window.matchMedia('(hover: none)').matches) e.preventDefault();
	}

	$effect(() => () => clearTimeout(pressTimer));
</script>

<div
	role="group"
	class="msg"
	class:msg--mine={mine}
	class:msg--first={firstInRun}
	class:msg--against={against}
	class:msg--wordless={lastLine === null}
	class:msg--reacted={summary.total > 0 && !gone}
	class:msg--can-react={Boolean(onReact) && !gone}
	class:msg--gone={gone}
	id={`m-${message.statementId}`}
	style:--swipe={`${dx}px`}
	style:--time-chars={time.length + (edited ? $t('edited').length + 1 : 0)}
	style:--sender={`var(--sender-${colour})`}
	style:--quoted={`var(--sender-${replyColour})`}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
>
	{#if showSender && !mine}
		<span class="msg__avatar">
			{#if firstInRun}
				<Avatar name={message.creator?.displayName} photoURL={message.creator?.photoURL ?? null} size={30} />
			{/if}
		</span>
	{/if}

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="msg__bubble" bind:this={bubbleEl} oncontextmenu={onContextMenu}>
		{#if showSender && !mine && firstInRun}
			<span class="msg__sender">{message.creator?.displayName}</span>
		{/if}

		{#if message.replyTo && !gone}
			<button type="button" class="msg__quote" onclick={() => onQuoteClick?.(message.replyTo!.statementId)}>
				<span class="msg__quote-name">{message.replyTo.creatorDisplayName}</span>
				<span class="msg__quote-text">{message.replyTo.statement || $t((quoted && goneText(quoted)) ?? 'This message was deleted')}</span>
			</button>
		{/if}

		{#if !gone}
			<Attachments {text} />
		{/if}

		<span class="msg__text">{#if goneKey}{$t(goneKey)}{:else}<LinkedText {text} mentions={message.mentions} />{/if}<span class="msg__spacer" aria-hidden="true"></span></span>

		{#if onModerate && isHidden(message) && !message.deletedAt}
			<button type="button" class="msg__restore" onclick={() => onModerate(message)}>{$t('Bring back')}</button>
		{/if}

		<span class="msg__meta">
			{#if edited && !gone}<span class="msg__edited">{$t('edited')}</span>{/if}
			<time datetime={new Date(message.createdAt).toISOString()}>{time}</time>
			{#if mine && ticks}
				<span class="msg__ticks msg__ticks--{ticks}" aria-label={ticks === 'read' ? $t('Read') : ticks === 'sent' ? $t('Sent') : $t('Sending')}>
					<Icon name={ticks === 'read' ? 'checks' : ticks === 'sent' ? 'check' : 'clock'} size={16} />
				</span>
			{/if}
		</span>

		{#if summary.total > 0 && !gone}
			<button
				type="button"
				class="msg__reactions"
				aria-label={`${$tp('Reactions: {{count}}', { count: summary.total })} ${summary.emojis.join(' ')}`}
				onclick={() => onShowReactions?.(message)}
			>
				{summary.emojis.join('')}{#if summary.total > 1}<span>{summary.total}</span>{/if}
			</button>
		{/if}
	</div>

	{#if !gone && onReact}
		<button type="button" class="msg__reply" onclick={react} aria-label={$t('React')} title={$t('React')} aria-haspopup="dialog">
			<Icon name="smile" size={18} />
		</button>
	{/if}
	{#if !gone && onReply}
		<button type="button" class="msg__reply" onclick={() => onReply(message)} aria-label={$t('Reply')} title={$t('Reply')}>
			<Icon name="reply" size={18} flipInRtl />
		</button>
	{/if}
	{#if !gone && onEdit}
		<button type="button" class="msg__reply" onclick={() => onEdit(message)} aria-label={$t('Edit')} title={$t('Edit')}>
			<Icon name="edit" size={18} />
		</button>
	{/if}
	{#if !gone && onDelete}
		<button type="button" class="msg__reply" onclick={() => onDelete(message)} aria-label={$t('Delete')} title={$t('Delete')}>
			<Icon name="trash" size={18} />
		</button>
	{/if}
	{#if !gone && onModerate}
		<button type="button" class="msg__reply" onclick={() => onModerate(message)} aria-label={$t('Hide')} title={$t('Hide')}>
			<Icon name="eyeOff" size={18} />
		</button>
	{/if}
	{#if !gone && onReport}
		<button type="button" class="msg__reply" onclick={() => onReport(message)} aria-label={$t('Report')} title={$t('Report')}>
			<Icon name="flag" size={18} />
		</button>
	{/if}
	{#if !gone && branchHref}
		<a class="msg__reply" href={branchHref} aria-label={$t('Reply in branch')} title={$t('Reply in branch')}>
			<Icon name="branch" size={18} flipInRtl />
		</a>
	{/if}
</div>

<style lang="scss">
	.msg {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		padding: 1px var(--space-md);
		transform: translateX(var(--swipe, 0));
		transition: transform 0.15s ease;
		touch-action: pan-y;

		&--first {
			margin-top: 6px;
		}
		&--mine {
			flex-direction: row-reverse;
		}
	}
	.msg__avatar {
		flex: none;
		width: 30px;
	}
	.msg__bubble {
		position: relative;
		max-width: min(78%, 560px);
		padding: 6px 9px 8px;
		border-radius: 8px;
		background: var(--msg-other);
		color: var(--text-body);
		box-shadow: var(--bubble-shadow);
		overflow-wrap: anywhere;

		.msg--mine & {
			background: var(--msg-me);
		}

		// Tail on the first bubble of a run, at the top corner nearest the sender.
		.msg--first &::before {
			content: '';
			position: absolute;
			top: 0;
			inset-inline-start: -7px;
			width: 8px;
			height: 13px;
			background: inherit;
			clip-path: polygon(0 0, 100% 0, 100% 100%);
		}
		:global([dir='rtl']) .msg--first &::before {
			clip-path: polygon(0 0, 100% 0, 0 100%);
		}
		// The tail would break the outline that high contrast draws round a bubble.
		:global([data-contrast='high']) .msg--first &::before {
			display: none;
		}
		.msg--first & {
			border-start-start-radius: 0;
		}
		.msg--mine.msg--first &::before {
			inset-inline-start: auto;
			inset-inline-end: -7px;
			clip-path: polygon(0 0, 100% 0, 0 100%);
		}
		:global([dir='rtl']) .msg--mine.msg--first &::before {
			clip-path: polygon(0 0, 100% 0, 100% 100%);
		}
		.msg--mine.msg--first & {
			border-start-start-radius: 8px;
			border-start-end-radius: 0;
		}
	}
	.msg--reacted {
		padding-bottom: 20px;
	}
	// Holding a finger down reacts instead of selecting text. The bar has Copy.
	@media (hover: none) {
		.msg--can-react .msg__bubble {
			user-select: none;
			-webkit-user-select: none;
			-webkit-touch-callout: none;
		}
	}
	.msg__reactions {
		position: absolute;
		inset-inline-start: 6px;
		top: calc(100% - 6px);
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: 24px;
		padding: 0 7px;
		border: 1px solid color-mix(in srgb, var(--text-body) 14%, transparent);
		border-radius: 12px;
		background: var(--chat-bar);
		color: var(--text-muted);
		font-size: 0.85rem;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;

		// A bigger target than the pill looks, for fingers.
		&::after {
			content: '';
			position: absolute;
			inset: -8px;
		}
		span {
			font-size: 0.75rem;
		}
		&:focus-visible {
			outline: 2px solid var(--chat-unread);
		}
	}
	.msg__sender {
		display: block;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--sender);
		margin-bottom: 2px;
	}
	.msg__quote {
		display: grid;
		width: 100%;
		margin-bottom: 4px;
		padding: 4px 8px;
		border: none;
		border-inline-start: 4px solid var(--quoted);
		border-radius: 6px;
		background: color-mix(in srgb, var(--text-body) 6%, transparent);
		text-align: start;
		font: inherit;
		cursor: pointer;
	}
	.msg__quote-name {
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--quoted);
	}
	.msg__quote-text {
		font-size: 0.85rem;
		color: var(--text-muted);
		unicode-bidi: plaintext;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.msg--gone .msg__text {
		font-style: italic;
		color: var(--text-muted);
	}
	.msg__restore {
		display: block;
		min-height: 32px;
		padding: 0;
		border: none;
		background: none;
		color: var(--chat-unread);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		cursor: pointer;
	}
	.msg__text {
		display: block;
		white-space: pre-wrap;
		// Every line by its own first letter, on its own side, as in the box where it was written.
		unicode-bidi: plaintext;
		text-align: start;
		font-size: 0.95rem;
		line-height: 1.35;
	}
	// Reserves room on the last line so the time never covers text.
	.msg__spacer {
		display: inline-block;
		width: calc(var(--time-chars, 5) * 0.42rem + 1.6rem);
		.msg--mine & {
			width: calc(var(--time-chars, 5) * 0.42rem + 2.8rem);
		}
		.msg--against & {
			display: none;
		}
	}
	// Only emojis or digits, or the note that a message is gone: these follow the page.
	.msg--wordless .msg__text {
		unicode-bidi: normal;
	}
	.msg--against .msg__text {
		padding-bottom: 0.9rem;
		min-width: calc(var(--time-chars, 5) * 0.42rem + 2.4rem);
	}
	.msg__meta {
		position: absolute;
		inset-inline-end: 8px;
		bottom: 4px;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 0.68rem;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.msg__ticks {
		color: var(--tick-sent);

		&--read {
			color: var(--tick-read);
		}
	}
	.msg__reply {
		align-self: center;
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border: none;
		border-radius: 50%;
		background: var(--chat-chip);
		color: var(--text-muted);
		cursor: pointer;
		opacity: 0;
		transition: opacity 0.15s ease;

		.msg:hover &,
		&:focus-visible {
			opacity: 1;
		}
		// Touch: swipe replaces the button, but it stays reachable for screen readers.
		@media (hover: none) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.msg {
			transition: none;
		}
	}
</style>
