<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import { t, tp } from '$lib/i18n';
	import GroupLevelChoice from '$lib/components/groups/GroupLevelChoice.svelte';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import InviteLink from '$lib/components/groups/InviteLink.svelte';
	import JoinRequests from '$lib/components/groups/JoinRequests.svelte';
	import MemberList from '$lib/components/groups/MemberList.svelte';
	import RenameContainer from '$lib/components/groups/RenameContainer.svelte';
	import Reports from '$lib/components/groups/Reports.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import ListRow from '$lib/components/messenger/ListRow.svelte';
	import ReportDialog from '$lib/components/messenger/ReportDialog.svelte';
	import RowButton from '$lib/components/messenger/RowButton.svelte';
	import type { ReportTarget } from '$lib/groups/reports';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let reporting = $state<ReportTarget | null>(null);
	let sent = $state(0);

	const groupName = $derived(data.isAnnouncements ? $t('Announcements') : data.group.statement);
	const isMember = $derived(
		data.role === 'admin' || data.role === 'member' || data.role === 'statement-creator',
	);
	const memberCount = $derived(
		data.members.length === 1
			? $t('1 member')
			: $tp('{{count}} members', { count: data.members.length }),
	);
</script>

<svelte:head>
	<title>{groupName}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title={$t('Group info')} backHref={`/g/${data.group.statementId}`} />

<main class="info">
	<header class="info__hero">
		<GroupIcon name={data.group.statement} announcements={data.isAnnouncements} size={112} />
		<h2>{groupName}</h2>
		<p>{$t('Group')} · {memberCount}</p>
	</header>

	{#if form && 'error' in form && form.error}<p class="info__error" role="alert">{form.error}</p>{/if}

	{#if data.group.description}
		<section class="info__card"><p class="info__description" dir="auto">{data.group.description}</p></section>
	{/if}

	<section class="info__card">
		<ListRow href={`/c/${data.community.statementId}`} title={data.community.statement} subtitle={$t('Community')}>
			{#snippet leading()}<GroupIcon name={data.community.statement} community size={44} />{/snippet}
		</ListRow>
		{#if (isMember || data.isAdmin) && !data.isAnnouncements}<InviteLink statementId={data.group.statementId} name={data.group.statement} />{/if}
		{#if data.isAdmin && !data.isAnnouncements}<RenameContainer name={data.group.statement} />{/if}
	</section>

	{#if isMember}
		<section class="info__card"><GroupLevelChoice groupId={data.group.statementId} /></section>
	{/if}

	{#if data.isAdmin && data.waiting.length > 0}
		<section class="info__card info__card--padded"><JoinRequests waiting={data.waiting} /></section>
	{/if}

	{#if data.isAdmin}
		{#key data.group.statementId}
			<section class="info__card info__card--padded"><Reports groupId={data.group.statementId} {sent} /></section>
		{/key}
	{/if}

	<section class="info__card">
		<MemberList
			members={data.members}
			title={memberCount}
			uid={data.uid}
			creatorId={data.group.creatorId}
			canManage={data.isAdmin && !data.isAnnouncements}
			community={data.isAnnouncements}
			onreport={data.canReact ? (member) => (reporting = { kind: 'member', id: member.uid, name: member.displayName }) : undefined}
		/>
	</section>

	{#if isMember && !data.isAnnouncements}
		<section class="info__card">
			<form method="POST" action="?/leave">
				<RowButton icon="exit" label={$t('Exit group')} danger submit />
			</form>
		</section>
	{/if}
</main>

<ReportDialog bind:target={reporting} onsent={() => sent++} />

<style lang="scss">
	.info {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-sm);
		background: var(--chat-wallpaper);
		padding-bottom: var(--space-xl);
	}
	.info__hero,
	.info__card {
		background: var(--chat-bar);
	}
	.info__hero {
		display: grid;
		justify-items: center;
		gap: var(--space-xs);
		padding: var(--space-lg) var(--space-md);
		text-align: center;

		h2 {
			margin: var(--space-sm) 0 0;
			font-size: 1.4rem;
		}
		p {
			margin: 0;
			color: var(--text-muted);
		}
	}
	.info__card--padded {
		padding: 0 var(--space-md);
	}
	.info__description {
		margin: 0;
		padding: var(--space-md);
		white-space: pre-wrap;
	}
	.info__error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		color: var(--critique);
		background: var(--chat-bar);
	}
</style>
