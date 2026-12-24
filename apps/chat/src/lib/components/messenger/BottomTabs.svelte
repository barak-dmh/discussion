<script lang="ts">
	import { unreadTotal } from '$lib/badge';
	import { t } from '$lib/i18n';
	import UnreadBadge from '$lib/components/groups/UnreadBadge.svelte';
	import Icon from './Icon.svelte';

	let { active }: { active: 'chats' | 'communities' } = $props();
</script>

<nav class="bottom-tabs" aria-label={$t('Chats and communities')}>
	<a class="bottom-tabs__tab" href="/chats" aria-current={active === 'chats' ? 'page' : undefined}>
		<span class="bottom-tabs__pill">
			<Icon name="chats" />
			<span class="bottom-tabs__count"><UnreadBadge count={$unreadTotal} /></span>
		</span>
		<span>{$t('Chats')}</span>
	</a>
	<a class="bottom-tabs__tab" href="/communities" aria-current={active === 'communities' ? 'page' : undefined}>
		<span class="bottom-tabs__pill"><Icon name="community" /></span>
		<span>{$t('Communities')}</span>
	</a>
</nav>

<style lang="scss">
	.bottom-tabs {
		position: sticky;
		bottom: 0;
		z-index: 20;
		display: grid;
		grid-template-columns: 1fr 1fr;
		padding: var(--space-xs) 0 calc(var(--space-xs) + env(safe-area-inset-bottom));
		background: var(--chat-bar);
		border-top: 1px solid var(--chat-divider);

		// The desktop layout has the icon rail instead.
		@media (min-width: 900px) {
			display: none;
		}
	}
	.bottom-tabs__tab {
		display: grid;
		justify-items: center;
		gap: 2px;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--text-muted);

		&:hover {
			text-decoration: none;
		}

		&[aria-current='page'] {
			color: var(--text-primary);

			.bottom-tabs__pill {
				background: color-mix(in srgb, var(--chat-unread) 20%, transparent);
				color: var(--chat-unread);
			}
		}
	}
	.bottom-tabs__count {
		position: absolute;
		top: -4px;
		inset-inline-start: 55%;
	}
	.bottom-tabs__pill {
		position: relative;
		display: grid;
		place-items: center;
		width: 56px;
		height: 30px;
		border-radius: var(--radius-pill);
		transition: background 0.2s ease;
	}
</style>
