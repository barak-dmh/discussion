<!--
  Desktop layout (window 900px and wider): an icon rail, the chat or community
  list beside it, and the open conversation on the right, like a desktop
  messenger. Below 900px every wrapper here is `display: contents` and the side
  parts are hidden, so a phone sees exactly the page it always did.

  The page is rendered once, in the slot; CSS decides which column it sits in.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { t } from '$lib/i18n';
	import { DESKTOP_QUERY, isDesktopWindow, paneKindOf, railTabFor, type RailTab } from '$lib/desktopLayout';
	import { SCREEN } from '$lib/screens';
	import ChatList from '$lib/components/messenger/ChatList.svelte';
	import CommunityList from '$lib/components/messenger/CommunityList.svelte';
	import DesktopRail from '$lib/components/messenger/DesktopRail.svelte';
	import DesktopWelcome from '$lib/components/messenger/DesktopWelcome.svelte';

	let { children, data } = $props();

	const kind = $derived(paneKindOf(page.route.id));

	// On desktop the side list is the /chats and /communities screen, so the
	// page itself is not mounted at all (no second list, bell or tab bar).
	// Starts from the real window, so a wide reload never mounts it first.
	let wide = $state(isDesktopWindow());
	const showPage = $derived(!(kind === 'list' && wide));
	// A conversation does not say which list I came from: keep the last tab.
	let lastTab: RailTab = $state('chats');
	const routeTab = $derived(railTabFor(page.route.id));
	$effect(() => {
		if (routeTab) lastTab = routeTab;
	});
	const tab = $derived(routeTab ?? lastTab);

	const openGroup = $derived(kind === 'conversation' ? page.params.id : undefined);

	// A phone-sized window that grows wide had no side lists loaded: ask for them.
	onMount(() => {
		const media = matchMedia(DESKTOP_QUERY);
		wide = media.matches;
		const onChange = () => {
			wide = media.matches;
			if (media.matches && !data.side) void invalidate(SCREEN);
		};
		media.addEventListener('change', onChange);

		return () => media.removeEventListener('change', onChange);
	});
</script>

<!-- On desktop the list page that names the tab is not mounted: name it here. -->
<svelte:head>
	{#if kind && !showPage}<title>{tab === 'communities' ? $t('Communities') : $t('Chats')}</title>{/if}
</svelte:head>

{#if kind}
	<div class="panes" data-kind={kind}>
		<div class="panes__rail"><DesktopRail active={tab} /></div>
		<div class="panes__list">
			{#if data.side}
				{#if tab === 'communities'}
					<CommunityList communities={data.side.communities} desktop />
				{:else}
					<ChatList chats={data.side.chats} uid={data.side.uid} activeId={openGroup} desktop />
				{/if}
			{/if}
		</div>
		<div class="panes__slot">{#if showPage}{@render children()}{/if}</div>
		<div class="panes__welcome"><DesktopWelcome /></div>
	</div>
{:else}
	{@render children()}
{/if}

<style lang="scss">
	// Phone: the wrappers vanish and the page sits directly in the shell.
	.panes,
	.panes__slot {
		display: contents;
	}
	.panes__rail,
	.panes__list,
	.panes__welcome {
		display: none;
	}

	@media (min-width: 900px) {
		.panes {
			display: grid;
			grid-template-columns: 64px clamp(320px, 33%, 440px) minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr);
			flex: 1;
			min-height: 0;
		}
		.panes__rail {
			display: grid;
			grid-column: 1;
		}
		.panes__list,
		.panes__slot,
		.panes__welcome {
			// Each pane scrolls on its own, and a page that fills its pane (a
			// conversation) can use the full height.
			display: flex;
			flex-direction: column;
			min-width: 0;
			min-height: 0;
			overflow-y: auto;
		}
		.panes__list {
			grid-column: 2;
			border-inline-end: 1px solid var(--chat-divider);
		}
		.panes__slot {
			grid-column: 3;
		}
		.panes__welcome {
			grid-column: 3;
		}

		// /chats, /communities: the side list is the screen; the page only exists for phones.
		[data-kind='list'] > .panes__slot,
		[data-kind='conversation'] > .panes__welcome {
			display: none;
		}
		// A community opens in the left pane, in place of the list.
		[data-kind='community'] > .panes__list {
			display: none;
		}
		[data-kind='community'] > .panes__slot {
			grid-column: 2;
			border-inline-end: 1px solid var(--chat-divider);
		}
		[data-kind='list'] > .panes__welcome,
		[data-kind='community'] > .panes__welcome {
			display: flex;
		}
	}
</style>
