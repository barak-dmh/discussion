<script lang="ts">
	import type { PageData } from './$types';
	import { t } from '$lib/i18n';
	import BottomTabs from '$lib/components/messenger/BottomTabs.svelte';
	import ChatList from '$lib/components/messenger/ChatList.svelte';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>{$t('Chats')}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- On desktop the layout shows this list as the side pane instead. -->
<ChatList chats={data.chats} uid={data.uid} />
<BottomTabs active="chats" />
