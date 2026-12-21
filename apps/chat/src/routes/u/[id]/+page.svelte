<script lang="ts">
	import type { PageData } from './$types';
	import { t, tp } from '$lib/i18n';
	import Avatar from '$lib/components/Avatar.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import ListRow from '$lib/components/messenger/ListRow.svelte';

	let { data }: { data: PageData } = $props();

	const jsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'ProfilePage',
			mainEntity: { '@type': 'Person', name: data.displayName, identifier: data.userId },
		}).replace(/</g, '\\u003c'),
	);
</script>

<svelte:head>
	<title>{data.displayName} — WizCol-Chat</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags, no-useless-escape -->
	{@html `<script type="application/ld+json">${jsonLd}<\/script>`}
</svelte:head>

<AppBar title={$t('Profile')} backHref={data.user?.uid === data.userId ? '/settings' : '/questions'} />

<main class="profile">
	<section class="profile__card profile__person">
		<Avatar name={data.displayName} size={88} />
		<h2>{data.displayName}</h2>
	</section>

	<section class="profile__card">
		<h3 class="profile__heading">{$t('Questions')}</h3>
		{#each data.questions as q (q.id)}
			<ListRow
				href={`/q/${q.id}`}
				title={q.title}
				subtitle={$tp(q.optionCount === 1 ? '{{count}} option' : '{{count}} options', {
					count: q.optionCount,
				})}
			/>
		{:else}
			<p class="profile__empty muted">{$t('No public questions.')}</p>
		{/each}
	</section>

	<section class="profile__card">
		<h3 class="profile__heading">{$t('Proposed options')}</h3>
		{#each data.options as o (o.id)}
			<ListRow title={o.title} subtitle={`C ${Math.round(o.c * 100)}%`} />
		{:else}
			<p class="profile__empty muted">{$t('No public options.')}</p>
		{/each}
	</section>
</main>

<style lang="scss">
	.profile {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-sm);
		padding-bottom: var(--space-xl);
		background: var(--chat-wallpaper);
	}
	.profile__card {
		background: var(--chat-bar);
	}
	.profile__person {
		display: grid;
		justify-items: center;
		gap: var(--space-sm);
		padding: var(--space-lg) var(--space-md);

		h2 {
			margin: 0;
		}
	}
	.profile__heading {
		margin: 0;
		padding: var(--space-md) var(--space-md) var(--space-xs);
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.profile__empty {
		margin: 0;
		padding: var(--space-sm) var(--space-md) var(--space-md);
	}
</style>
