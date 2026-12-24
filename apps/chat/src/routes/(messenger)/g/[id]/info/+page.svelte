<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import { t, tp } from '$lib/i18n';
	import Avatar from '$lib/components/Avatar.svelte';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import InviteLink from '$lib/components/groups/InviteLink.svelte';
	import JoinRequests from '$lib/components/groups/JoinRequests.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import ListRow from '$lib/components/messenger/ListRow.svelte';
	import RowButton from '$lib/components/messenger/RowButton.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();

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
	</section>

	{#if data.isAdmin && data.waiting.length > 0}
		<section class="info__card info__card--padded"><JoinRequests waiting={data.waiting} /></section>
	{/if}

	<section class="info__card">
		<h3 class="info__section">{memberCount}</h3>
		<ul class="info__members">
			{#each data.members as member (member.uid)}
				<li>
					<ListRow title={member.uid === data.uid ? $t('You') : member.displayName}>
						{#snippet leading()}<Avatar name={member.displayName} photoURL={member.photoURL} size={44} />{/snippet}
						{#snippet trailing()}
							{#if member.role === 'admin' || member.role === 'statement-creator'}
								<span class="info__admin">{$t('Group admin')}</span>
							{/if}
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</ul>
	</section>

	{#if isMember && !data.isAnnouncements}
		<section class="info__card">
			<form method="POST" action="?/leave">
				<RowButton icon="exit" label={$t('Exit group')} danger submit />
			</form>
		</section>
	{/if}
</main>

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
	.info__section {
		margin: 0;
		padding: var(--space-md) var(--space-md) var(--space-xs);
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--text-muted);
	}
	.info__members {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.info__admin {
		flex: none;
		padding: 2px 8px;
		border-radius: 6px;
		background: color-mix(in srgb, var(--chat-unread) 16%, transparent);
		color: var(--chat-unread);
		font-size: 0.72rem;
		font-weight: 600;
	}
	.info__error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		color: var(--critique);
		background: var(--chat-bar);
	}
</style>
