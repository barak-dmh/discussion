<script lang="ts">
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';

	let {
		value = $bindable(''),
		inputEl = $bindable(),
		label,
	}: { value?: string; inputEl?: HTMLInputElement; label: string } = $props();
</script>

<div class="search">
	<Icon name="search" size={18} />
	<input bind:this={inputEl} bind:value type="search" maxlength="100" placeholder={$t('Search')} aria-label={label} />
</div>

<style lang="scss">
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin: var(--space-sm) var(--space-md) 0;
		padding: var(--space-xs) var(--space-md);
		border-radius: var(--radius-pill);
		background: var(--bg-muted);
		color: var(--text-muted);

		input {
			flex: 1;
			border: none;
			background: none;
			font: inherit;
			color: var(--text-body);
			padding: var(--space-xs) 0;
			outline: none;
		}
	}
</style>
