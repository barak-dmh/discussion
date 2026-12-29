<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';
	import { t, tp } from '$lib/i18n';
	import { isAdminRole } from '$lib/groups/model';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import InviteLink from '$lib/components/groups/InviteLink.svelte';
	import JoinRequests from '$lib/components/groups/JoinRequests.svelte';
	import MemberList from '$lib/components/groups/MemberList.svelte';
	import RenameContainer from '$lib/components/groups/RenameContainer.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import ListRow from '$lib/components/messenger/ListRow.svelte';
	import RemovedNote from '$lib/components/messenger/RemovedNote.svelte';
	import RowButton from '$lib/components/messenger/RowButton.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const isActive = (role: string | null) =>
		role === 'admin' || role === 'member' || role === 'statement-creator';

	const isMember = $derived(isActive(data.role));
	const isAdmin = $derived(isAdminRole(data.role));
	const memberCount = $derived(
		data.memberCount === 1 ? $t('1 member') : $tp('{{count}} members', { count: data.memberCount }),
	);
	const announcements = $derived(data.groups.find((g) => g.isAnnouncements));
	const mine = $derived(data.groups.filter((g) => !g.isAnnouncements && isActive(g.role)));
	const others = $derived(data.groups.filter((g) => !g.isAnnouncements && !isActive(g.role)));
</script>

<svelte:head>
	<title>{data.community.statement}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title={data.community.statement} subtitle={`${$t('Community')} · ${memberCount}`} backHref="/communities">
	{#snippet leading()}<GroupIcon name={data.community.statement} community size={40} />{/snippet}
</AppBar>

<main class="community">
	{#if form && 'error' in form && form.error}<p class="community__error" role="alert">{form.error}</p>{/if}

	{#if !isMember}
		<section class="community__hero">
			<GroupIcon name={data.community.statement} community size={112} />
			<h2>{data.community.statement}</h2>
			<p>{$t('Community')} · {memberCount}</p>
			{#if data.community.description}<p class="community__description" dir="auto">{data.community.description}</p>{/if}
			{#if data.removed}
				<RemovedNote removed={data.removed} />
			{:else if data.role === 'waiting'}
				<p class="community__waiting">{$t('Your request to join is waiting for an admin.')}</p>
			{:else}
				<form method="POST" action="?/join" use:enhance>
					<button class="community__primary">
						{data.policy === 'approval' ? $t('Ask to join') : $t('Join community')}
					</button>
				</form>
			{/if}
		</section>
	{:else}
		{#if data.community.description}
			<section class="community__card"><p class="community__about" dir="auto">{data.community.description}</p></section>
		{/if}

		{#if data.waiting.length > 0}
			<section class="community__card community__card--padded"><JoinRequests waiting={data.waiting} /></section>
		{/if}

		{#if announcements}
			<section class="community__card">
				<ListRow
					href={`/g/${announcements.group.statementId}`}
					title={$t('Announcements')}
					subtitle={announcements.group.lastSubStatements?.[0]?.statement ?? $t('Only admins can send messages')}
				>
					{#snippet leading()}<GroupIcon name="" announcements size={50} />{/snippet}
				</ListRow>
			</section>
		{/if}

		<section class="community__card">
			<h3 class="community__section">{$t("Groups you're in")}</h3>
			{#if data.canCreateGroup}
				<RowButton icon="plus" label={$t('New group')} href={`/c/${data.community.statementId}/new-group`} />
			{/if}
			<ul class="community__list">
				{#each mine as row (row.group.statementId)}
					<li>
						<ListRow
							href={`/g/${row.group.statementId}`}
							title={row.group.statement}
							subtitle={row.group.lastSubStatements?.[0]?.statement ?? row.group.description}
						>
							{#snippet leading()}<GroupIcon name={row.group.statement} size={50} />{/snippet}
						</ListRow>
					</li>
				{:else}
					<li class="community__none">{$t('You have not joined a group here yet.')}</li>
				{/each}
			</ul>
		</section>

		{#if others.length > 0}
			<section class="community__card">
				<h3 class="community__section">{$t('Groups you can join')}</h3>
				<ul class="community__list">
					{#each others as row (row.group.statementId)}
						<li>
							<ListRow title={row.group.statement} subtitle={row.role === 'banned' ? $t('An admin removed you from this group.') : row.group.description}>
								{#snippet leading()}<GroupIcon name={row.group.statement} size={50} />{/snippet}
								{#snippet trailing()}
									{#if row.role === 'waiting'}
										<span class="community__requested">{$t('Requested')}</span>
									{:else if row.role !== 'banned'}
										<form method="POST" action={`/g/${row.group.statementId}?/join`} use:enhance>
											<button class="community__join">
												{row.policy === 'approval' ? $t('Ask to join') : $t('Join')}
											</button>
										</form>
									{/if}
								{/snippet}
							</ListRow>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section class="community__card">
			<MemberList
				members={data.members}
				title={memberCount}
				uid={data.uid}
				creatorId={data.community.creatorId}
				canManage={isAdmin}
				community
			/>
		</section>

		<section class="community__card">
			<InviteLink statementId={data.community.statementId} name={data.community.statement} />
			{#if isAdmin}<RenameContainer name={data.community.statement} community />{/if}
			<form method="POST" action="?/leave">
				<RowButton icon="exit" label={$t('Exit community')} danger submit />
			</form>
		</section>
	{/if}
</main>

<style lang="scss">
	.community {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-sm);
		background: var(--chat-wallpaper);
		padding-bottom: var(--space-xl);
	}
	.community__card,
	.community__hero {
		background: var(--chat-bar);
	}
	.community__card--padded {
		padding: 0 var(--space-md);
	}
	.community__hero {
		display: grid;
		justify-items: center;
		gap: var(--space-xs);
		padding: var(--space-xl) var(--space-md);
		text-align: center;

		h2 {
			margin: var(--space-sm) 0 0;
			font-size: 1.4rem;
		}
		p {
			margin: 0;
			color: var(--text-muted);
		}
		form {
			margin-top: var(--space-md);
		}
	}
	.community__description {
		max-width: 40ch;
		white-space: pre-wrap;
	}
	.community__waiting {
		margin-top: var(--space-md);
	}
	.community__about {
		margin: 0;
		padding: var(--space-md);
		white-space: pre-wrap;
		color: var(--text-muted);
	}
	.community__primary {
		font: inherit;
		font-weight: 600;
		padding: var(--space-sm) var(--space-xl);
		border: none;
		border-radius: var(--radius-pill);
		background: var(--chat-unread);
		color: var(--text-inverse);
		cursor: pointer;
	}
	.community__section {
		margin: 0;
		padding: var(--space-md) var(--space-md) var(--space-xs);
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--text-muted);
	}
	.community__list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.community__none {
		padding: var(--space-sm) var(--space-md) var(--space-md);
		font-size: 0.9rem;
		color: var(--text-muted);
	}
	.community__join {
		flex: none;
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		padding: 6px var(--space-md);
		border: none;
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--chat-unread) 16%, transparent);
		color: var(--chat-unread);
		cursor: pointer;
	}
	.community__requested {
		flex: none;
		font-size: 0.8rem;
		color: var(--text-muted);
	}
	.community__error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		color: var(--critique);
		background: var(--chat-bar);
	}
</style>
