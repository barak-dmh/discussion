<!--
  Makes moving between screens feel immediate: animates the change, refreshes a
  screen that opened from memory, and loads the likely next screens ahead.
  Mounted once by the root layout. Shows only a thin bar when a screen is slow.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, invalidate, invalidateAll, onNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { SCREEN, forgetScreens, loadAhead, setShownPath } from '$lib/screens';
	import { onSessionChange } from '$lib/session';
	import { motionBetween } from '$lib/screenMotion';

	let { signedIn }: { signedIn: boolean } = $props();

	const AHEAD_DELAY_MS = 400;
	const RETRY_MS = 5_000;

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

	// A screen from memory stays old until a refresh works: ask again now and then,
	// and as soon as the connection or the person is back. Never while something is
	// loading: that would cancel it.
	const isOld = $derived(Boolean(page.data.fromMemory));
	let refreshing = false;
	async function refreshIfOld() {
		if (!page.data.fromMemory || refreshing || navigating.to) return;
		refreshing = true;
		try {
			await invalidate(SCREEN);
		} finally {
			refreshing = false;
		}
	}
	$effect(() => {
		if (!isOld) return;
		const timer = setInterval(refreshIfOld, RETRY_MS);

		return () => clearInterval(timer);
	});

	// Somebody signed in or out, maybe in another tab: forget what the last person
	// saw, and load everything again for whoever is here now.
	let personChanged = false;
	function reloadForPerson() {
		personChanged = Boolean(navigating.to);
		if (!personChanged) void invalidateAll();
	}
	onMount(() =>
		onSessionChange(() => {
			forgetScreens();
			reloadForPerson();
		}),
	);

	let aheadTimer: ReturnType<typeof setTimeout> | undefined;
	afterNavigate(({ to }) => {
		setShownPath(to?.url.pathname ?? '');
		// Sent to sign in while the layout still knows a user: the login expired.
		if (personChanged || (signedIn && to?.url.pathname === '/signin')) {
			personChanged = false;
			void invalidateAll();
		} else if (page.data.fromMemory) {
			// Not `refreshIfOld`: `navigating` is still set here, and a refresh of the
			// last screen may still be running.
			void invalidate(SCREEN);
		}
		clearTimeout(aheadTimer);
		if (signedIn) aheadTimer = setTimeout(() => void loadAhead(), AHEAD_DELAY_MS);
	});
	onMount(() => () => clearTimeout(aheadTimer));
</script>

<svelte:window ononline={refreshIfOld} onfocus={refreshIfOld} />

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
