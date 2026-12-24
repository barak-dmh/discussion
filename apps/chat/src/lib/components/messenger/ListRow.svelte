<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		href,
		onclick,
		title,
		subtitle,
		danger = false,
		leading,
		trailing,
	}: {
		href?: string;
		/** Makes the row a button. */
		onclick?: () => void;
		title: string;
		subtitle?: string | null;
		danger?: boolean;
		leading?: Snippet;
		trailing?: Snippet;
	} = $props();
</script>

{#snippet body()}
	{@render leading?.()}
	<span class="list-row__body">
		<span class="list-row__text">
			<span class="list-row__title">{title}</span>
			{#if subtitle}<span class="list-row__subtitle">{subtitle}</span>{/if}
		</span>
		{@render trailing?.()}
	</span>
{/snippet}

{#if href}
	<a class="list-row list-row--link" class:list-row--danger={danger} {href}>{@render body()}</a>
{:else if onclick}
	<button type="button" class="list-row list-row--link list-row--button" class:list-row--danger={danger} {onclick}>{@render body()}</button>
{:else}
	<div class="list-row" class:list-row--danger={danger}>{@render body()}</div>
{/if}

<style lang="scss">
	.list-row {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		padding: 0 var(--space-md);
		color: var(--text-body);

		&--link:hover {
			text-decoration: none;
			background: var(--chat-row-hover);
		}
		&--button {
			width: 100%;
			border: none;
			background: none;
			font: inherit;
			text-align: start;
			cursor: pointer;
		}
		&--danger {
			color: var(--critique);
		}
	}
	.list-row__body {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 64px;
		padding: var(--space-sm) 0;
		border-bottom: 1px solid var(--chat-divider);
	}
	.list-row__text {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 2px;
	}
	.list-row__title {
		font-weight: 600;
		color: inherit;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;

		.list-row:not(.list-row--danger) & {
			color: var(--text-primary);
		}
	}
	.list-row__subtitle {
		font-size: 0.85rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
