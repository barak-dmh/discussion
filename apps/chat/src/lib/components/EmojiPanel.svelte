<script lang="ts">
	/** A grid of emojis. Picking one puts it at the cursor of `inputEl`, or calls `onpick`. */
	import { onMount } from 'svelte';
	import { EMOJI_GROUPS, insertAtCursor, loadRecent, saveRecent, withRecent } from '$lib/chat/emoji';
	import { t } from '$lib/i18n';

	let {
		id,
		inputEl,
		onpick,
		onclose,
	}: {
		id: string;
		inputEl?: HTMLTextAreaElement;
		onpick?: (emoji: string) => void;
		onclose: () => void;
	} = $props();

	const RECENT = 'Recently used';

	let recent = $state<string[]>([]);
	// What the "Recently used" tab shows. Fixed while open, so nothing moves under the finger.
	let shownRecent = $state<string[]>([]);
	let current = $state(EMOJI_GROUPS[0].label);

	const groups = $derived(
		shownRecent.length ? [{ label: RECENT, icon: '🕘', emojis: shownRecent }, ...EMOJI_GROUPS] : EMOJI_GROUPS,
	);
	const emojis = $derived(groups.find((g) => g.label === current)?.emojis ?? []);

	onMount(() => {
		recent = loadRecent();
		shownRecent = recent;
		if (recent.length) current = RECENT;
	});

	function pick(emoji: string) {
		if (!onpick && !(inputEl && insertAtCursor(inputEl, emoji))) return;
		recent = withRecent(recent, emoji);
		saveRecent(recent);
		if (onpick) return onpick(emoji);
		// On a phone, focusing would open the keyboard over the emojis.
		if (!window.matchMedia('(hover: none)').matches) inputEl?.focus();
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		onclose();
		inputEl?.focus();
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div {id} class="emoji" role="group" aria-label={$t('Emojis')}>
	<div class="emoji__tabs">
		{#each groups as g (g.label)}
			<button
				type="button"
				class="emoji__tab"
				aria-pressed={current === g.label}
				aria-label={$t(g.label)}
				title={$t(g.label)}
				onclick={() => (current = g.label)}>{g.icon}</button
			>
		{/each}
	</div>
	{#key current}
		<div class="emoji__grid">
			{#each emojis as emoji (emoji)}
				<button type="button" class="emoji__item" onclick={() => pick(emoji)}>{emoji}</button>
			{/each}
		</div>
	{/key}
</div>

<style lang="scss">
	.emoji {
		border-radius: 16px;
		background: var(--chat-bar);
		box-shadow: var(--bubble-shadow);
		overflow: hidden;

		button {
			border: none;
			background: none;
			font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
			line-height: 1;
			cursor: pointer;

			&:focus-visible {
				outline: 2px solid var(--chat-unread);
				outline-offset: -2px;
			}
		}
	}
	.emoji__tabs {
		display: flex;
		border-bottom: 1px solid color-mix(in srgb, var(--text-body) 12%, transparent);
	}
	.emoji__tab {
		flex: 1;
		min-width: 0;
		height: 44px;
		padding: 0;
		font-size: 1.2rem;
		border-bottom: 3px solid transparent !important;

		&[aria-pressed='true'] {
			border-bottom-color: var(--chat-unread) !important;
		}
	}
	.emoji__grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		align-content: start;
		height: 13rem;
		padding: var(--space-xs);
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.emoji__item {
		height: 44px;
		padding: 0;
		font-size: 1.6rem;
		border-radius: 8px;

		&:hover {
			background: color-mix(in srgb, var(--text-body) 10%, transparent);
		}
	}
</style>
