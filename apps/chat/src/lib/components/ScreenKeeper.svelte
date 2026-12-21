<!--
  Makes moving between screens feel immediate: animates the change, refreshes a
  screen that opened from memory, and loads the likely next screens ahead.
  Mounted once by the root layout. Shows only a thin bar when a screen is slow.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, invalidate, onNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { SCREEN, loadAhead, setShownPath } from '$lib/screens';
	import { motionBetween } from '$lib/screenMotion';

	let { signedIn }: { signedIn: boolean } = $props();

	const AHEAD_DELAY_MS = 400;

	// Swiping back on an iPhone already animates: do not do it twice.
	let browserAnimated = false;
	onMount(() => {
		const onPop = (e: PopStateEvent) => (browserAnimated = e.hasUAVisualTransition ?? false);
		window.addEventListener('popstate', onPop, { capture: true });

		return () => window.removeEventListener('popstate', onPop, { capture: true });
	});

	onNavigate((navigation) => {
		const skip = browserAnimated && navigation.type === 'popstate';
		browserAnimated = false;
		const from = navigation.from?.url.pathname;
		const to = navigation.to?.url.pathname;
		if (skip || !from || !to || from === to || !document.startViewTransition) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		return new Promise((resolve) => {
			const root = document.documentElement;
			root.dataset.motion = motionBetween(from, to, navigation.delta);
			const transition = document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
			// Skipped, e.g. because the next one already started: nothing to do.
			transition.ready.catch(() => {});
			transition.finished.catch(() => {});
		});
	});

	let aheadTimer: ReturnType<typeof setTimeout> | undefined;
	afterNavigate(({ to }) => {
		setShownPath(to?.url.pathname ?? '');
		if (page.data.fromMemory) void invalidate(SCREEN);
		clearTimeout(aheadTimer);
		if (signedIn) aheadTimer = setTimeout(() => void loadAhead(), AHEAD_DELAY_MS);
	});
	onMount(() => () => clearTimeout(aheadTimer));
</script>

{#if navigating.to}<div class="slow" role="progressbar" aria-hidden="true"></div>{/if}

<style lang="scss">
	.slow {
		position: fixed;
		z-index: 100;
		inset: 0 0 auto;
		height: 3px;
		background: var(--chat-unread);
		opacity: 0;
		// Most screens open before this: then nobody sees it.
		animation: slow 1.2s 0.15s ease-in-out infinite alternate;
	}
	@keyframes slow {
		from {
			opacity: 0.25;
		}
		to {
			opacity: 1;
		}
	}
</style>
