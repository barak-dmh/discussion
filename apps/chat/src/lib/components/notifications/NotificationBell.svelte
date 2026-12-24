<!--
  Notification bell. Shows the unread badge and toggles the notification center.
  The live listeners live in NotificationListener, mounted once by the root
  layout, so the bell can sit in any header (or none) without stopping them. This is the single
  unified bell — push opt-in lives inside the center, not as a separate control.
-->
<script lang="ts">
	import { t } from '$lib/i18n';
	import { unreadCount } from '$lib/stores/notifications';
	import Icon from '$lib/components/messenger/Icon.svelte';
	import NotificationCenter from './NotificationCenter.svelte';

	let open = $state(false);
	let root = $state<HTMLElement>();

	function toggle() {
		open = !open;
	}
	function close() {
		open = false;
	}

	function onWindowClick(event: MouseEvent) {
		if (open && root && !root.contains(event.target as Node)) close();
	}
	function onKey(event: KeyboardEvent) {
		if (event.key === 'Escape') close();
	}

	const badge = $derived($unreadCount > 99 ? '99+' : String($unreadCount));
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKey} />

<div class="bell" bind:this={root}>
	<button
		class="icon-btn bell__btn"
		class:bell__btn--active={open}
		onclick={toggle}
		aria-label={$unreadCount > 0
			? `${$t('Notifications')} (${$unreadCount})`
			: $t('Notifications')}
		aria-haspopup="dialog"
		aria-expanded={open}
		title={$t('Notifications')}
	>
		<Icon name="bell" />
		{#if $unreadCount > 0}
			<span class="bell__badge">{badge}</span>
		{/if}
	</button>

	{#if open}
		<div class="bell__panel">
			<NotificationCenter onClose={close} />
		</div>
	{/if}
</div>

<style lang="scss">
	// Not positioned: the panel hangs from the app bar, so it fits a narrow side pane too.
	.bell {
		display: inline-flex;

		&__btn {
			position: relative;

			&--active {
				background: var(--chat-row-hover);
			}
		}
		&__badge {
			position: absolute;
			top: 2px;
			inset-inline-end: 2px;
			min-width: 16px;
			height: 16px;
			padding: 0 4px;
			border-radius: var(--radius-pill);
			background: var(--critique);
			color: #fff;
			font-size: 0.62rem;
			font-weight: 700;
			line-height: 16px;
			text-align: center;
			pointer-events: none;
		}

		&__panel {
			position: absolute;
			top: calc(100% + 4px);
			inset-inline-end: var(--space-xs);
			z-index: 60;
			width: min(360px, calc(100% - 2 * var(--space-xs)));

			// Phones: span the screen instead of hanging off the bell's edge.
			@media (max-width: 480px) {
				position: fixed;
				top: 56px;
				inset-inline: var(--space-xs);
				width: auto;
				display: grid;
			}
		}
	}
</style>
