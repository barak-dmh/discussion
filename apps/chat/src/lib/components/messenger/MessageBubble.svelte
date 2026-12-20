<script lang="ts">
	import type { Statement } from '@freedi/shared-types';
	import { isRTL, lang, t } from '$lib/i18n';
	import { dirFor, textDirection } from '$lib/chat/direction';
	import { clockTime } from '$lib/groups/dates';
	import { senderColour, type Ticks } from '$lib/groups/conversation';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from './Icon.svelte';

	let {
		message,
		mine,
		firstInRun,
		ticks,
		showSender,
		quotedSenderId,
		onReply,
		onQuoteClick,
	}: {
		message: Statement;
		mine: boolean;
		firstInRun: boolean;
		ticks?: Ticks;
		/** Group chats show the sender's name and avatar on others' messages. */
		showSender: boolean;
		/** Author of the quoted message, when it is still on screen (for its colour). */
		quotedSenderId?: string;
		onReply?: (message: Statement) => void;
		onQuoteClick?: (statementId: string) => void;
	} = $props();

	const SWIPE_TRIGGER_PX = 56;
	const SWIPE_MAX_PX = 72;

	let dx = $state(0);
	let startX = 0;
	let startY = 0;
	let tracking = false;

	const time = $derived(clockTime(message.createdAt, $lang));
	// `dir="auto"` text that runs against the page puts its last line's free end on
	// the other side, so the time gets a line of its own instead of a reserved gap.
	const against = $derived.by(() => {
		const direction = textDirection(message.statement);

		return direction !== null && (direction === 'rtl') !== isRTL($lang);
	});
	const colour = $derived(senderColour(message.creatorId));
	const replyColour = $derived(senderColour(quotedSenderId ?? message.replyTo?.creatorDisplayName ?? ''));

	// Swipe toward the reading direction's end to reply (WhatsApp gesture).
	function dirSign(): number {
		return document.documentElement.dir === 'rtl' ? -1 : 1;
	}
	function onPointerDown(e: PointerEvent) {
		if (!onReply || e.pointerType === 'mouse') return;
		tracking = true;
		startX = e.clientX;
		startY = e.clientY;
	}
	function onPointerMove(e: PointerEvent) {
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
		if (tracking && Math.abs(dx) >= SWIPE_TRIGGER_PX) onReply?.(message);
		tracking = false;
		dx = 0;
	}
</script>

<div
	role="group"
	class="msg"
	class:msg--mine={mine}
	class:msg--first={firstInRun}
	class:msg--against={against}
	id={`m-${message.statementId}`}
	style:--swipe={`${dx}px`}
	style:--time-chars={time.length}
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

	<div class="msg__bubble">
		{#if showSender && !mine && firstInRun}
			<span class="msg__sender">{message.creator?.displayName}</span>
		{/if}

		{#if message.replyTo}
			<button type="button" class="msg__quote" onclick={() => onQuoteClick?.(message.replyTo!.statementId)}>
				<span class="msg__quote-name">{message.replyTo.creatorDisplayName}</span>
				<span class="msg__quote-text">{message.replyTo.statement}</span>
			</button>
		{/if}

		<span class="msg__text" dir={dirFor(message.statement)}>{message.statement}<span class="msg__spacer" aria-hidden="true"></span></span>

		<span class="msg__meta">
			<time datetime={new Date(message.createdAt).toISOString()}>{time}</time>
			{#if mine && ticks}
				<span class="msg__ticks msg__ticks--{ticks}" aria-label={ticks === 'read' ? $t('Read') : ticks === 'sent' ? $t('Sent') : $t('Sending')}>
					<Icon name={ticks === 'read' ? 'checks' : ticks === 'sent' ? 'check' : 'clock'} size={16} />
				</span>
			{/if}
		</span>
	</div>

	{#if onReply}
		<button type="button" class="msg__reply" onclick={() => onReply(message)} aria-label={$t('Reply')} title={$t('Reply')}>
			<Icon name="reply" size={18} flipInRtl />
		</button>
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
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.msg__text {
		white-space: pre-wrap;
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
	.msg--against .msg__text {
		display: block;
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
