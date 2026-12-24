<script lang="ts">
	import type { Snippet } from 'svelte';
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';

	let {
		title,
		subtitle,
		backHref,
		backOnDesktop = true,
		titleHref,
		leading,
		actions,
	}: {
		title: string;
		subtitle?: string | null;
		backHref?: string;
		/** False when the back button only returns to a list that the desktop layout keeps beside this screen. */
		backOnDesktop?: boolean;
		/** Tapping the title opens this (e.g. group info), like WhatsApp. */
		titleHref?: string;
		leading?: Snippet;
		actions?: Snippet;
	} = $props();
</script>

<header class="app-bar">
	{#if backHref}
		<a class="app-bar__icon-btn" class:app-bar__icon-btn--phone-only={!backOnDesktop} href={backHref} aria-label={$t('Back')}>
			<Icon name="back" flipInRtl />
		</a>
	{/if}
	{#if titleHref}
		<a class="app-bar__title app-bar__title--link" href={titleHref}>
			{@render leading?.()}
			<span class="app-bar__text">
				<span class="app-bar__name">{title}</span>
				{#if subtitle}<span class="app-bar__subtitle">{subtitle}</span>{/if}
			</span>
		</a>
	{:else}
		<div class="app-bar__title">
			{@render leading?.()}
			<span class="app-bar__text">
				<h1 class="app-bar__name">{title}</h1>
				{#if subtitle}<span class="app-bar__subtitle">{subtitle}</span>{/if}
			</span>
		</div>
	{/if}
	{#if actions}<div class="app-bar__actions">{@render actions()}</div>{/if}
</header>

<style lang="scss">
	.app-bar {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		min-height: 56px;
		padding: var(--space-xs) var(--space-sm);
		background: var(--chat-bar);
		border-bottom: 1px solid var(--chat-divider);
	}
	.app-bar__icon-btn {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		color: var(--text-body);

		&:hover {
			background: var(--chat-row-hover);
		}

		@media (min-width: 900px) {
			&--phone-only {
				display: none;
			}
		}
	}
	.app-bar__title {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding-inline-start: var(--space-xs);
		color: var(--text-primary);

		&--link:hover {
			text-decoration: none;
		}
	}
	.app-bar__text {
		min-width: 0;
		display: grid;
	}
	.app-bar__name {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.app-bar__subtitle {
		font-size: 0.8rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.app-bar__actions {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
	}
</style>
