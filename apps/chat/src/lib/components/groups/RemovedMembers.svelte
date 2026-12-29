<!-- For admins: who was removed for good from this group or the whole community, and undoing it. -->
<script lang="ts">
	import { dayChip } from '$lib/groups/dates';
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import type { RemovedMember } from '$lib/groups/removals';
	import { lang, t } from '$lib/i18n';

	let { members, onundo }: { members: RemovedMember[]; onundo: (member: RemovedMember) => void } = $props();
</script>

<section class="removed" aria-labelledby="removed-title">
	<h3 id="removed-title">{$t('Removed members')}</h3>
	<ul>
		{#each members as member (`${member.uid}${member.wide}`)}
			<li>
				<div>
					<strong dir="auto">{member.name}</strong>
					<p>
						{$t(HIDE_REASONS[member.reason])} · {dayChip(member.at, $lang, $t)}{#if member.wide}&nbsp;· {$t('From the whole community')}{/if}
					</p>
					{#if !member.mayUndo}<p>{$t('Only a community admin can undo this.')}</p>{/if}
				</div>
				{#if member.mayUndo}
					<button aria-label={`${$t('Undo removal')}: ${member.name}`} onclick={() => onundo(member)}>{$t('Undo removal')}</button>
				{/if}
			</li>
		{/each}
	</ul>
</section>

<style lang="scss">
	.removed {
		padding: var(--space-md) 0;

		h3 {
			margin: 0;
			font-size: 0.85rem;
			font-weight: 600;
			color: var(--text-muted);
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
		}
		li {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-md);
			padding-top: var(--space-sm);
		}
		p {
			margin: 0;
			font-size: 0.85rem;
			color: var(--text-muted);
		}
		button {
			flex: none;
			min-height: 44px;
			padding: 0;
			border: none;
			background: none;
			font: inherit;
			font-size: 0.9rem;
			font-weight: 600;
			color: var(--chat-unread);
			cursor: pointer;
		}
	}
</style>
