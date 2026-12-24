<script lang="ts">
	import Icon, { type IconName } from './Icon.svelte';

	let {
		href,
		label,
		icon = 'plus',
		flush = false,
	}: {
		href: string;
		label: string;
		icon?: IconName;
		/** No bottom tab bar under it (the desktop side pane). */
		flush?: boolean;
	} = $props();
</script>

<!-- Zero-height anchor: the button floats above the bottom tabs without taking a row. -->
<div class="fab-anchor" class:fab-anchor--flush={flush}>
	<a class="fab" {href} aria-label={label} title={label}><Icon name={icon} /></a>
</div>

<style lang="scss">
	.fab-anchor {
		position: sticky;
		bottom: calc(64px + env(safe-area-inset-bottom));
		height: 0;
		display: flex;
		justify-content: flex-end;
		align-items: flex-end;
		padding-inline-end: var(--space-md);
		z-index: 15;

		&--flush {
			bottom: 0;
		}
	}
	.fab {
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		margin-bottom: var(--space-md);
		border-radius: 16px;
		background: var(--chat-unread);
		color: var(--text-inverse);
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);

		&:hover {
			filter: brightness(1.08);
		}
	}
</style>
