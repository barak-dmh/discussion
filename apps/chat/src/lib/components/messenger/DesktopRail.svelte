<!--
  The thin icon rail of the desktop layout: switches the left pane between
  Chats and Communities, with Settings at the bottom. Replaces the bottom tab
  bar, which is hidden from 900px.
-->
<script lang="ts">
	import { unreadTotal } from '$lib/badge';
	import { t } from '$lib/i18n';
	import type { RailTab } from '$lib/desktopLayout';
	import UnreadBadge from '$lib/components/groups/UnreadBadge.svelte';
	import Icon from './Icon.svelte';

	let { active }: { active: RailTab } = $props();
</script>

<nav class="rail" aria-label={$t('Chats and communities')}>
	<div class="rail__group">
		<a
			class="rail__btn"
			href="/chats"
			aria-label={$t('Chats')}
			title={$t('Chats')}
			aria-current={active === 'chats' ? 'page' : undefined}
		>
			<Icon name="chats" />
			<span class="rail__count"><UnreadBadge count={$unreadTotal} /></span>
		</a>
		<a
			class="rail__btn"
			href="/communities"
			aria-label={$t('Communities')}
			title={$t('Communities')}
			aria-current={active === 'communities' ? 'page' : undefined}
		>
			<Icon name="community" />
		</a>
	</div>
	<a class="rail__btn" href="/settings" aria-label={$t('Settings')} title={$t('Settings')}>
		<Icon name="settings" />
	</a>
</nav>

<style lang="scss">
	.rail {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		align-items: center;
		padding: var(--space-sm) 0;
		background: var(--chat-bar);
		border-inline-end: 1px solid var(--chat-divider);
	}
	.rail__group {
		display: grid;
		gap: var(--space-xs);
	}
	.rail__btn {
		position: relative;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		color: var(--text-muted);

		&:hover {
			text-decoration: none;
			background: var(--chat-row-hover);
			color: var(--text-primary);
		}

		&:focus-visible {
			outline: 2px solid var(--chat-unread);
			outline-offset: 2px;
		}

		&[aria-current='page'] {
			background: color-mix(in srgb, var(--chat-unread) 20%, transparent);
			color: var(--chat-unread);
		}
	}
	.rail__count {
		position: absolute;
		top: -4px;
		inset-inline-end: -4px;
	}
</style>
