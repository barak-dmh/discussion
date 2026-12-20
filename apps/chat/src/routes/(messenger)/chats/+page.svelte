<script lang="ts">
	import type { PageData } from './$types';
	import { lang, t } from '$lib/i18n';
	import { listTime } from '$lib/groups/dates';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import UnreadBadge from '$lib/components/groups/UnreadBadge.svelte';
	import NotificationBell from '$lib/components/notifications/NotificationBell.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import BottomTabs from '$lib/components/messenger/BottomTabs.svelte';
	import Fab from '$lib/components/messenger/Fab.svelte';
	import Icon from '$lib/components/messenger/Icon.svelte';

	let { data }: { data: PageData } = $props();

	let searching = $state(false);
	let query = $state('');
	let searchEl: HTMLInputElement | undefined = $state();

	const nameOf = (row: PageData['chats'][number]) =>
		row.isAnnouncements ? $t('Announcements') : row.group.statement;

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return data.chats;

		return data.chats.filter(
			(row) =>
				nameOf(row).toLowerCase().includes(q) || (row.communityName ?? '').toLowerCase().includes(q),
		);
	});

	async function toggleSearch() {
		searching = !searching;
		query = '';
		if (searching) {
			await Promise.resolve();
			searchEl?.focus();
		}
	}
</script>

<svelte:head>
	<title>{$t('Chats')}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title={$t('Chats')}>
	{#snippet actions()}
		<NotificationBell />
		<button class="icon-btn" onclick={toggleSearch} aria-label={$t('Search')} aria-expanded={searching}>
			<Icon name={searching ? 'close' : 'search'} />
		</button>
		<a class="icon-btn" href="/settings" aria-label={$t('Settings')}><Icon name="settings" /></a>
	{/snippet}
</AppBar>

{#if searching}
	<div class="search">
		<Icon name="search" size={18} />
		<input bind:this={searchEl} bind:value={query} type="search" placeholder={$t('Search')} aria-label={$t('Search chats')} />
	</div>
{/if}

<main class="chats">
	{#if data.chats.length === 0}
		<section class="chats__empty">
			<p>{$t('You are not in any group yet.')}</p>
			<a href="/communities">{$t('Find or create a community')}</a>
		</section>
	{:else if visible.length === 0}
		<p class="chats__empty">{$t('No chats match your search.')}</p>
	{:else}
		<ul class="chats__list">
			{#each visible as row (row.group.statementId)}
				{@const last = row.group.lastSubStatements?.[0]}
				{@const mine = last?.creatorId === data.uid}
				<li>
					<a class="chat-row" href={`/g/${row.group.statementId}`}>
						<GroupIcon name={row.group.statement} announcements={row.isAnnouncements} size={50} />
						<span class="chat-row__body">
							<span class="chat-row__top">
								<span class="chat-row__name">{nameOf(row)}</span>
								<span class="chat-row__time" class:chat-row__time--unread={row.unread > 0}>
									{listTime(row.lastActivity, $lang, $t)}
								</span>
							</span>
							<span class="chat-row__bottom">
								<span class="chat-row__preview">
									{#if last}
										{#if mine}
											<span class="chat-row__tick"><Icon name="check" size={16} /></span>{$t('You')}:
										{:else}
											{last.creator?.displayName}:
										{/if}
										{last.statement}
									{:else if row.communityName}
										{row.communityName}
									{/if}
								</span>
								<UnreadBadge count={row.unread} />
							</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</main>

<Fab href="/new/community" label={$t('New community')} />
<BottomTabs active="chats" />

<style lang="scss">
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin: var(--space-sm) var(--space-md) 0;
		padding: var(--space-xs) var(--space-md);
		border-radius: var(--radius-pill);
		background: var(--bg-muted);
		color: var(--text-muted);

		input {
			flex: 1;
			border: none;
			background: none;
			font: inherit;
			color: var(--text-body);
			padding: var(--space-xs) 0;
			outline: none;
		}
	}
	.chats {
		flex: 1;
	}
	.chats__list {
		list-style: none;
		margin: 0;
		padding: var(--space-xs) 0;
	}
	.chat-row {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		padding: 0 var(--space-md);
		color: var(--text-body);

		&:hover {
			text-decoration: none;
			background: var(--chat-row-hover);
		}
	}
	.chat-row__body {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
		padding: var(--space-sm) 0;
		border-bottom: 1px solid var(--chat-divider);

		li:last-child & {
			border-bottom: none;
		}
	}
	.chat-row__top,
	.chat-row__bottom {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}
	.chat-row__name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		font-size: 1rem;
		color: var(--text-primary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chat-row__time {
		font-size: 0.75rem;
		color: var(--text-muted);

		&--unread {
			color: var(--chat-unread);
			font-weight: 600;
		}
	}
	.chat-row__preview {
		flex: 1;
		min-width: 0;
		font-size: 0.875rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chat-row__tick {
		display: inline-block;
		vertical-align: -3px;
		margin-inline-end: 2px;
		color: var(--tick-sent);
	}
	.chats__empty {
		text-align: center;
		padding: calc(var(--space-xl) * 2) var(--space-md);
		color: var(--text-muted);

		a {
			display: inline-block;
			margin-top: var(--space-md);
			font-weight: 600;
		}
	}
</style>
