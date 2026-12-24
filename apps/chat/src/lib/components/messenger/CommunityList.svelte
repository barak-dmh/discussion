<!-- The communities I am in, with their bar. A full page on a phone, the left pane on desktop. -->
<script lang="ts">
	import type { CommunityRow } from '$lib/server/groups';
	import { t } from '$lib/i18n';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import AppBar from './AppBar.svelte';
	import Icon from './Icon.svelte';
	import ListRow from './ListRow.svelte';
	import RowButton from './RowButton.svelte';

	let { communities, desktop = false }: { communities: CommunityRow[]; desktop?: boolean } = $props();
</script>

<AppBar title={$t('Communities')}>
	{#snippet actions()}
		<a class="icon-btn" href="/settings" aria-label={$t('Settings')}><Icon name="settings" /></a>
	{/snippet}
</AppBar>

<!-- Only one <main> per page: in the desktop side pane the open screen owns it. -->
<svelte:element this={desktop ? 'div' : 'main'} class="communities">
	<section class="communities__card">
		<RowButton icon="plus" label={$t('New community')} href="/new/community" />
	</section>

	{#each communities as row (row.community.statementId)}
		<section class="communities__card">
			<ListRow
				href={`/c/${row.community.statementId}`}
				title={row.community.statement}
				subtitle={row.community.description}
			>
				{#snippet leading()}<GroupIcon name={row.community.statement} community size={50} />{/snippet}
				{#snippet trailing()}
					<span class="communities__chevron"><Icon name="chevron" size={18} flipInRtl /></span>
				{/snippet}
			</ListRow>
			<ListRow
				href={`/g/${row.community.statementId}--announcements`}
				title={$t('Announcements')}
				subtitle={$t('Updates from the community admins')}
			>
				{#snippet leading()}<GroupIcon name="" announcements size={44} />{/snippet}
			</ListRow>
		</section>
	{:else}
		<p class="communities__empty">{$t('You are not in any community yet. Open an invite link, or create one.')}</p>
	{/each}
</svelte:element>

<style lang="scss">
	.communities {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-sm);
		background: var(--chat-wallpaper);
		padding-bottom: var(--space-xl);
	}
	.communities__card {
		background: var(--chat-bar);
	}
	.communities__chevron {
		color: var(--text-muted);
	}
	.communities__empty {
		margin: 0;
		padding: calc(var(--space-xl) * 2) var(--space-md);
		text-align: center;
		color: var(--text-muted);
	}
</style>
