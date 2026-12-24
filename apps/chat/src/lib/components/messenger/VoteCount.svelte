<!-- Under a message: how many agree and disagree with it. Numbers only, never who. -->
<script lang="ts">
	import { AGREE, DISAGREE, type Vote, type VoteCounts } from '$lib/groups/votes';
	import { t, tp } from '$lib/i18n';
	import Icon from './Icon.svelte';

	let { counts, vote, mine }: { counts: VoteCounts; vote: Vote; mine: boolean } = $props();
</script>

{#snippet side(label: string, chosen: boolean)}
	<span class="votes__side" class:votes__side--chosen={chosen}>
		{#if chosen}<Icon name="check" size={14} /><span class="votes__sr">{$t('Your vote')}</span>{/if}
		{label}
	</span>
{/snippet}

{#if counts.agree + counts.disagree > 0}
	<p class="votes" class:votes--mine={mine}>
		{@render side($tp('Agree: {{count}}', { count: counts.agree }), vote === AGREE)}
		<span aria-hidden="true">·</span>
		{@render side($tp('Disagree: {{count}}', { count: counts.disagree }), vote === DISAGREE)}
	</p>
{/if}

<style lang="scss">
	.votes {
		position: relative;
		display: flex;
		align-items: center;
		gap: 6px;
		width: fit-content;
		// In line with the bubble above it: past the avatar on the others' side.
		margin-block: 3px 6px;
		margin-inline: calc(var(--space-md) + 36px) auto;
		padding: 4px 12px;
		border-radius: var(--radius-pill);
		background: var(--chat-chip);
		box-shadow: var(--bubble-shadow);
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.votes--mine {
		margin-inline: auto var(--space-md);
	}
	.votes__side {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.votes__side--chosen {
		color: var(--chat-unread);
		font-weight: 600;
	}
	.votes__sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
