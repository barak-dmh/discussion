<script lang="ts">
	import { get } from 'svelte/store';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { auth, functionsClient } from '$lib/firebaseClient';
	import { t } from '$lib/i18n';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import WelcomeCard from '$lib/components/messenger/WelcomeCard.svelte';

	// Private invite redeem (§2). Lazy Google sign-in → mint session cookie →
	// call the `redeemInvite` callable → land in the private conversation.
	let busy = $state(false);
	let errorMsg = $state('');
	const token = $derived(page.params.token ?? '');

	async function redeem() {
		busy = true;
		errorMsg = '';
		try {
			const a = await auth();
			const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
			const cred = await signInWithPopup(a, new GoogleAuthProvider());
			const idToken = await cred.user.getIdToken();
			await fetch('/api/session', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ idToken }),
			});

			const [fns, { httpsCallable }] = await Promise.all([
				functionsClient(),
				import('firebase/functions'),
			]);
			const call = httpsCallable<{ token: string }, { topParentId: string }>(fns, 'redeemInvite');
			const res = await call({ token });

			await goto(`/q/${res.data.topParentId}`, { invalidateAll: true });
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : get(t)('Could not redeem invite');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>{$t("You've been invited")} — WizCol-Chat</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title="WizCol-Chat" />

<WelcomeCard
	title={$t("You've been invited")}
	text={$t('Sign in with Google to join this private conversation.')}
	action={busy ? $t('Joining…') : $t('Accept invite')}
	{busy}
	error={errorMsg}
	onclick={redeem}
/>
