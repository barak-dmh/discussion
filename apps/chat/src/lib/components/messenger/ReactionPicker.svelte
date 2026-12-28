<script lang="ts">
	/** The bar that opens over a message: agree or disagree, and emojis. The + opens all of them. */
	import { onMount } from 'svelte';
	import EmojiPanel from '$lib/components/EmojiPanel.svelte';
	import { QUICK_REACTIONS } from '$lib/groups/reactions';
	import { AGREE, DISAGREE, type Vote } from '$lib/groups/votes';
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';

	let {
		anchor,
		canReact,
		mine,
		vote = 0,
		onvote,
		text,
		branchHref,
		onedit,
		ondelete,
		onhide,
		onreport,
		onpick,
		onclose,
	}: {
		/** Where the message is on the screen. */
		anchor: DOMRect;
		/** False while I am suspended: then only what is left to me shows. */
		canReact: boolean;
		/** My reaction now, if any. */
		mine?: string;
		/** My vote now. */
		vote?: Vote;
		/** Agree or disagree. Missing when I may not vote on this message. */
		onvote?: (vote: Vote) => void;
		/** The message's words, for Copy. */
		text: string;
		/** Opens the replies to this message. Missing when I may not reply there. */
		branchHref?: string;
		/** Edit this message. Given only for my own. */
		onedit?: () => void;
		/** Delete this message. Given only for my own. */
		ondelete?: () => void;
		/** Hide this message. Given only to an admin, for somebody else's. */
		onhide?: () => void;
		/** Report this message to the admins. */
		onreport?: () => void;
		onpick: (emoji: string) => void;
		onclose: () => void;
	} = $props();

	const EDGE_PX = 8;

	let dialog: HTMLDialogElement;
	let all = $state(false);
	// Lifting the finger that opened the bar also counts as a click here. Only a
	// press that started on the open bar's surroundings may close it.
	let pressedOutside = false;
	let width = $state(0);
	let height = $state(0);
	let screenWidth = $state(0);
	let screenHeight = $state(0);

	const fit = (value: number, size: number, screen: number) =>
		Math.max(EDGE_PX, Math.min(value, screen - size - EDGE_PX));
	const left = $derived(fit(anchor.left + anchor.width / 2 - width / 2, width, screenWidth));
	// Above the message when there is room, otherwise below it.
	const above = $derived(anchor.top - height - EDGE_PX);
	const top = $derived(fit(above >= EDGE_PX ? above : anchor.bottom + EDGE_PX, height, screenHeight));

	onMount(() => dialog.showModal());

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
		} catch (e) {
			console.info('[chat] message not copied:', e instanceof Error ? e.message : e);
		}
		onclose();
	}
</script>

<svelte:window bind:innerWidth={screenWidth} bind:innerHeight={screenHeight} />

<dialog
	bind:this={dialog}
	bind:offsetWidth={width}
	bind:offsetHeight={height}
	class="picker"
	class:picker--all={all}
	style:left={`${left}px`}
	style:top={`${top}px`}
	aria-label={$t('React')}
	{onclose}
	onpointerdown={(e) => (pressedOutside = e.target === dialog)}
	onclick={(e) => e.target === dialog && pressedOutside && onclose()}
>
	{#if all}
		<EmojiPanel id="all-reactions" {onpick} {onclose} />
	{:else}
		{#if onvote}
			<div class="picker__votes">
				<button type="button" aria-pressed={vote === AGREE} onclick={() => onvote(AGREE)}>
					<Icon name="check" size={18} />{$t('I agree')}
				</button>
				<button type="button" aria-pressed={vote === DISAGREE} onclick={() => onvote(DISAGREE)}>
					<Icon name="close" size={18} />{$t('I disagree')}
				</button>
			</div>
		{/if}
		<div class="picker__bar">
			{#if canReact}
			{#each QUICK_REACTIONS as emoji (emoji)}
				<button
					type="button"
					class="picker__emoji"
					aria-pressed={mine === emoji}
					onclick={() => onpick(emoji)}>{emoji}</button
				>
			{/each}
			<button type="button" class="picker__more" aria-label={$t('More emojis')} title={$t('More emojis')} onclick={() => (all = true)}>
				<Icon name="plus" size={20} />
			</button>
			{/if}
			<button type="button" class="picker__more" aria-label={$t('Copy')} title={$t('Copy')} onclick={copy}>
				<Icon name="copy" size={20} />
			</button>
			{#if onedit}
				<button type="button" class="picker__more" aria-label={$t('Edit')} title={$t('Edit')} onclick={onedit}>
					<Icon name="edit" size={20} />
				</button>
			{/if}
			{#if ondelete}
				<button type="button" class="picker__more" aria-label={$t('Delete')} title={$t('Delete')} onclick={ondelete}>
					<Icon name="trash" size={20} />
				</button>
			{/if}
			{#if onhide}
				<button type="button" class="picker__more" aria-label={$t('Hide')} title={$t('Hide')} onclick={onhide}>
					<Icon name="eyeOff" size={20} />
				</button>
			{/if}
			{#if onreport}
				<button type="button" class="picker__more" aria-label={$t('Report')} title={$t('Report')} onclick={onreport}>
					<Icon name="flag" size={20} />
				</button>
			{/if}
			{#if branchHref}
				<a class="picker__more" href={branchHref} aria-label={$t('Reply in branch')} title={$t('Reply in branch')}>
					<Icon name="branch" size={20} flipInRtl />
				</a>
			{/if}
		</div>
	{/if}
</dialog>

<style lang="scss">
	.picker {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 0;
		border: none;
		border-radius: 28px;
		background: var(--chat-bar);
		color: var(--text-body);
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);
		overflow: hidden;

		&::backdrop {
			background: transparent;
		}
	}
	.picker--all {
		width: min(24rem, calc(100vw - 16px));
		border-radius: 16px;
	}
	.picker__votes {
		display: flex;
		gap: 6px;
		padding: 8px 10px 2px;

		button {
			flex: 1;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			min-height: 44px;
			padding: 0 12px;
			border: 1px solid color-mix(in srgb, var(--text-body) 18%, transparent);
			border-radius: var(--radius-pill);
			background: none;
			color: var(--text-body);
			font: inherit;
			font-size: 0.9rem;
			cursor: pointer;

			&:hover {
				background: color-mix(in srgb, var(--text-body) 8%, transparent);
			}
			&[aria-pressed='true'] {
				border-color: var(--chat-unread);
				color: var(--chat-unread);
				font-weight: 600;
			}
			&:focus-visible {
				outline: 2px solid var(--chat-unread);
				outline-offset: -2px;
			}
		}
	}
	.picker__bar {
		display: flex;
		align-items: center;
		padding: 4px 6px;

		button,
		a {
			display: grid;
			place-items: center;
			// Nine of them must fit the narrowest phones.
			width: min(44px, (100vw - 28px) / 9);
			height: 44px;
			padding: 0;
			border: none;
			border-radius: 50%;
			background: none;
			color: var(--text-muted);
			cursor: pointer;

			&:hover {
				background: color-mix(in srgb, var(--text-body) 14%, transparent);
			}
			&:focus-visible {
				outline: 2px solid var(--chat-unread);
				outline-offset: -2px;
			}
		}
		.picker__emoji {
			&[aria-pressed='true'] {
				background: color-mix(in srgb, var(--text-body) 14%, transparent);
			}
			font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
			font-size: 1.6rem;
			line-height: 1;
		}
	}
</style>
