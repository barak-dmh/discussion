<script lang="ts">
	import type { PageData } from './$types';
	import { t } from '$lib/i18n';
	import BottomTabs from '$lib/components/messenger/BottomTabs.svelte';
	import CommunityList from '$lib/components/messenger/CommunityList.svelte';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>{$t('Communities')}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- On desktop the layout shows this list as the side pane instead. -->
<CommunityList communities={data.communities} />
<BottomTabs active="communities" />
