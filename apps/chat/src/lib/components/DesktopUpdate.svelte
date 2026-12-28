<!-- In the desktop app, which cannot update itself: says that a newer version can be downloaded. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { desktopVersion, isNewer, isPutOff, putOff } from '$lib/downloads';
	import { t } from '$lib/i18n';

	/** The app stays open for days, so asking once at the start is not enough. */
	const ASK_EVERY_MS = 6 * 60 * 60 * 1000;
	const STORED = 'wizcol-update-later';

	let newest = $state<string | null>(null);

	onMount(() => {
		const mine = desktopVersion(navigator.userAgent);
		if (!mine) return;

		async function ask() {
			try {
				const { version } = await (await fetch('/api/desktop-version')).json();
				newest = version && isNewer(version, mine!) && !isPutOff(localStorage.getItem(STORED), version, Date.now()) ? version : null;
			} catch {
				// Offline: the next time will do.
			}
		}
		void ask();
		const timer = setInterval(ask, ASK_EVERY_MS);

		return () => clearInterval(timer);
	});

	function later() {
		if (newest) localStorage.setItem(STORED, putOff(newest, Date.now()));
		newest = null;
	}
</script>

{#if newest && page.route.id !== '/download'}
	<div class="update" role="status">
		<span class="update__text">{$t('A new version of the app is available.')}</span>
		<a class="update__get" href="/download">{$t('Download')}</a>
		<button type="button" class="update__later" onclick={later}>{$t('Not now')}</button>
	</div>
{/if}

<style lang="scss">
	.update {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 4px var(--space-md);
		padding: 6px var(--space-md);
		border-bottom: 1px solid var(--chat-divider);
		background: var(--chat-chip);
		color: var(--text-body);
		font-size: 0.9rem;
	}
	.update__get,
	.update__later {
		min-height: 32px;
		padding: 4px 14px;
		border: none;
		border-radius: var(--radius-pill);
		font: inherit;
		font-weight: 600;
		cursor: pointer;

		&:focus-visible {
			outline: 2px solid var(--chat-unread);
			outline-offset: 2px;
		}
	}
	.update__get {
		background: var(--chat-unread);
		text-decoration: none;

		&,
		&:hover {
			color: var(--text-inverse);
		}
	}
	.update__later {
		background: none;
		color: var(--text-muted);
	}
</style>
