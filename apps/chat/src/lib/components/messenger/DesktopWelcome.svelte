<!-- What the right pane shows on desktop while no conversation is open. -->
<script lang="ts">
	import { t } from '$lib/i18n';
</script>

<div class="empty">
	<img class="empty__logo" src="/icons/wizcol-chat.svg" alt="" width="88" height="88" />
	<h2 class="empty__name">WizCol Chat</h2>
	<p class="empty__hint">{$t('Pick a chat to start')}</p>
</div>

<style lang="scss">
	.empty {
		flex: 1;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-sm);
		padding: var(--space-lg);
		text-align: center;
		background: var(--chat-wallpaper);
		color: var(--text-muted);
	}
	.empty__name {
		margin: 0;
		font-size: 1.4rem;
		font-weight: 600;
		color: var(--text-primary);
	}
	.empty__hint {
		margin: 0;
	}
</style>
