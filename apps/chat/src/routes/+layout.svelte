<script lang="ts">
	import { onMount } from 'svelte';
	import '../styles/global.scss';
	import { initLang } from '$lib/i18n';
	import { initTheme } from '$lib/theme';
	import NotificationListener from '$lib/components/notifications/NotificationListener.svelte';
	import ToastOverlay from '$lib/components/notifications/ToastOverlay.svelte';
	import { initInstallCapture } from '$lib/installPrompt';
	import ScreenKeeper from '$lib/components/ScreenKeeper.svelte';
	import { finishForgetting } from '$lib/push';

	let { children, data } = $props();

	onMount(() => {
		initLang(data.lang);
		initTheme();
		if (!data.user) void finishForgetting();

		// Capture the Android/desktop install prompt so we can offer it at an
		// intent moment (iOS has no programmatic prompt — handled separately).
		return initInstallCapture();
	});
</script>

<ScreenKeeper signedIn={Boolean(data.user)} />
{#if data.user}
	{#key data.user.uid}<NotificationListener uid={data.user.uid} />{/key}
{/if}

<!-- Every screen sits in this shell and brings its own AppBar. -->
<div class="messenger">
	{@render children()}
</div>

{#if data.user}
	<ToastOverlay />
{/if}

<style lang="scss">
	.messenger {
		max-width: 760px;
		margin: 0 auto;
		// The shell owns the scroll: bars stick to it, and a conversation scrolls inside it.
		height: 100dvh;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		background: var(--chat-bar);
		border-inline: 1px solid var(--chat-divider);
	}
</style>
