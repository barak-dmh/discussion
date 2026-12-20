<script lang="ts">
	import { get } from 'svelte/store';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { auth } from '$lib/firebaseClient';
	import { safeRedirectPath } from '$lib/safeRedirect';
	import { t } from '$lib/i18n';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import Icon from '$lib/components/messenger/Icon.svelte';
	import WelcomeCard from '$lib/components/messenger/WelcomeCard.svelte';

	// Lazy Google sign-in (§6.4). Never gates reading; draft-preserving — returns
	// to the page the user was on (and the parent they were replying to).
	let busy = $state(false);
	let errorMsg = $state('');

	const redirectTo = $derived(safeRedirectPath(page.url.searchParams.get('redirectTo'), '/'));
	// Chats and communities need an account, so going "back" there would only return here.
	const skipTo = $derived(/^\/(q|u|questions)(\/|$)/.test(redirectTo) ? redirectTo : '/questions');

	async function signIn() {
		busy = true;
		errorMsg = '';
		try {
			const a = await auth();
			const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
			const cred = await signInWithPopup(a, new GoogleAuthProvider());
			const idToken = await cred.user.getIdToken();

			const res = await fetch('/api/session', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ idToken }),
			});
			if (!res.ok) throw new Error(get(t)('Session creation failed'));

			await goto(redirectTo, { invalidateAll: true });
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : get(t)('Sign-in failed');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>{$t('Sign in')} — WizCol-Chat</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title="WizCol-Chat">
	{#snippet actions()}
		<a class="icon-btn" href="/settings" aria-label={$t('Settings')}><Icon name="settings" /></a>
	{/snippet}
</AppBar>

<WelcomeCard
	title={$t('Sign in')}
	text={$t('Sign in to chat with your groups and communities.')}
	action={busy ? $t('Signing in…') : $t('Continue with Google')}
	{busy}
	error={errorMsg}
	onclick={signIn}
>
	<a href={skipTo}>{$t('Read public questions without signing in')}</a>
</WelcomeCard>
