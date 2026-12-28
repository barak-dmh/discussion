<!-- The apps for computers and phones. Open to everyone, so the link can be sent to a friend. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { desktop } from '$lib/desktop';
	import { INSTALLERS, platformOf, platformsFor, type Platform } from '$lib/downloads';
	import { t } from '$lib/i18n';
	import { canPromptInstall, promptNativeInstall } from '$lib/installPrompt';
	import AppBar from '$lib/components/messenger/AppBar.svelte';

	const COPIED_MS = 2000;

	const NAMES: Record<Platform, string> = { mac: 'Mac', windows: 'Windows', android: 'Android', ios: 'iPhone, iPad' };

	let mine = $state<Platform | null>(null);
	let qr = $state('');
	let copied = $state(false);
	/** Opened in the desktop app: a Mac does not replace an app that is running. */
	let updating = $state(false);
	const link = $derived(`${page.url.origin}/download`);

	const steps: Record<Platform, string[]> = $derived({
		mac: [
			updating
				? $t('Open the file you downloaded. Quit WizCol-Chat (⌘Q), drag the new one to the Applications folder, and choose Replace.')
				: $t('Open the file you downloaded, and drag WizCol-Chat to the Applications folder.'),
			$t('Open WizCol-Chat. The first time, macOS says it cannot check the app: click Done.'),
			$t('In System Settings, open Privacy & Security, scroll down, and click Open Anyway.'),
		],
		windows: [
			$t('Open the file you downloaded.'),
			$t('If Windows shows a blue warning, click More info, and then Run anyway.'),
		],
		android: [$t('Open this page in Chrome, and tap the ⋮ menu.'), $t('Choose “Install app” or “Add to Home screen”.')],
		ios: [$t('Open this page in Safari.'), $t('Tap the Share button in Safari’s toolbar.'), $t('Choose “Add to Home Screen”.')],
	});

	onMount(async () => {
		updating = desktop() !== undefined;
		mine = platformOf(navigator.userAgent, navigator.maxTouchPoints);
		if (mine === 'android' || mine === 'ios') return;
		const { renderSVG } = await import('uqr');
		qr = renderSVG(link, { border: 2 });
	});

	async function share() {
		try {
			if (navigator.share) return await navigator.share({ title: 'WizCol-Chat', url: link });
			await navigator.clipboard.writeText(link);
			copied = true;
			setTimeout(() => (copied = false), COPIED_MS);
		} catch {
			// Closed without sharing, or the clipboard is blocked: the link is on screen.
		}
	}
</script>

<svelte:head>
	<title>{$t('Get the app')} — WizCol-Chat</title>
</svelte:head>

<AppBar title={$t('Get the app')} backHref="/" />

<main class="download">
	{#each platformsFor(mine) as platform (platform)}
		<section class="download__card" class:download__card--mine={platform === mine}>
			<h2>{NAMES[platform]}</h2>
			{#if platform === 'mac' || platform === 'windows'}
				<a class="primary-btn download__btn" href={INSTALLERS[platform]}>{$t('Download')}</a>
			{:else if platform === 'android' && mine === 'android' && $canPromptInstall}
				<button class="primary-btn download__btn" onclick={() => void promptNativeInstall()}>{$t('Install the app')}</button>
			{/if}
			<ol>
				{#each steps[platform] as step (step)}<li>{step}</li>{/each}
			</ol>
		</section>
	{/each}

	<section class="download__card download__card--share">
		<h2>{$t('Send it to someone')}</h2>
		{#if qr}
			<p class="muted">{$t('Scan with a phone to open this page there.')}</p>
			<div class="download__qr" role="img" aria-label={$t('QR code of this page')}>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG drawn here by `uqr` from our own link -->
				{@html qr}
			</div>
		{/if}
		<p class="download__link" dir="ltr">{link}</p>
		<button class="primary-btn" onclick={share}>{copied ? $t('Link copied') : $t('Share')}</button>
	</section>
</main>

<style lang="scss">
	.download {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-md);
		padding: var(--space-md);
		background: var(--chat-wallpaper);
	}
	.download__card {
		padding: var(--space-md) var(--space-lg);
		border-radius: var(--radius-md);
		background: var(--chat-bar);
		box-shadow: var(--bubble-shadow);

		&--mine {
			outline: 2px solid var(--chat-unread);
		}
		&--share {
			display: grid;
			justify-items: center;
			gap: var(--space-sm);
			text-align: center;
		}
		h2 {
			margin: 0 0 var(--space-sm);
			font-size: 1.1rem;
		}
		p {
			margin: 0;
		}
		ol {
			margin: 0;
			padding-inline-start: 1.4em;
		}
		li + li {
			margin-top: var(--space-xs);
		}
	}
	.download__btn {
		display: inline-block;
		margin-bottom: var(--space-md);
		text-decoration: none;

		// Links get another colour on hover, which cannot be read on the button.
		&:hover {
			color: var(--text-inverse);
		}
	}
	// Always dark on white, also in the dark theme: scanners need it.
	.download__qr {
		width: 11rem;
		aspect-ratio: 1;
		border-radius: 8px;
		background: #fff;
		overflow: hidden;

		:global(svg) {
			display: block;
			width: 100%;
			height: 100%;
		}
	}
	.download__link {
		font-size: 0.85rem;
		overflow-wrap: anywhere;
		user-select: all;
	}
</style>
