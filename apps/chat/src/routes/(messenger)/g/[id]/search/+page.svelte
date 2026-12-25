<!-- `/g/[id]/search` — messages of one group, by their words. -->
<script lang="ts">
	import type { PageData, Snapshot } from './$types';
	import { t } from '$lib/i18n';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import MessageResults from '$lib/components/messenger/MessageResults.svelte';
	import SearchField from '$lib/components/messenger/SearchField.svelte';

	let { data }: { data: PageData } = $props();

	let query = $state('');
	let inputEl: HTMLInputElement | undefined = $state();

	/** Coming back from a result shows the same search again. */
	export const snapshot: Snapshot<string> = {
		capture: () => query,
		restore: (value) => (query = value),
	};

	$effect(() => inputEl?.focus());

	const groupName = $derived(data.isAnnouncements ? $t('Announcements') : data.group.statement);
</script>

<svelte:head>
	<title>{$t('Search messages')}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title={$t('Search messages')} subtitle={groupName} backHref={`/g/${data.group.statementId}`} />

<main class="search-page">
	<SearchField bind:value={query} bind:inputEl label={$t('Search messages')} />
	<MessageResults {query} groupId={data.group.statementId} />
</main>

<style>
	.search-page {
		flex: 1;
		overflow-y: auto;
	}
</style>
