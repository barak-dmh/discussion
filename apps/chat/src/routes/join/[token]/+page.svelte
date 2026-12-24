<script lang="ts">
	import { get } from 'svelte/store';
	import { applyAction, deserialize } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';
	import { signInWithGoogle } from '$lib/firebaseClient';
	import { forgetScreens } from '$lib/screens';
	import { t, tp } from '$lib/i18n';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import WelcomeCard from '$lib/components/messenger/WelcomeCard.svelte';

	let { data }: { data: PageData } = $props();

	let busy = $state(false);
	let errorMsg = $state('');

	const invite = $derived(data.invite);
	const memberCount = $derived(
		invite?.memberCount === 1 ? $t('1 member') : $tp('{{count}} members', { count: invite?.memberCount ?? 0 }),
	);
	const action = $derived.by(() => {
		if (busy) return $t('Joining…');
		if (!data.user) return $t('Join with Google');

		return invite?.kind === 'group' ? $t('Join group') : $t('Join community');
	});

	/** One press does it all: signs in when needed, then joins. */
	async function join() {
		busy = true;
		errorMsg = '';
		try {
			if (!data.user) await signInWithGoogle();
			const res = await fetch(location.pathname, {
				method: 'POST',
				headers: { 'x-sveltekit-action': 'true' },
				body: new FormData(),
			});
			const result = deserialize(await res.text());
			if (result.type === 'redirect') {
				// The lists in memory don't have the new community and group yet.
				forgetScreens();
				await goto(result.location, { invalidateAll: true, replaceState: true });
			} else if (result.type === 'failure') {
				errorMsg = get(t)(String(result.data?.error ?? 'Failed to join'));
				// They may have just signed in: the page must know, and see if the link still works.
				await invalidateAll();
			} else {
				await applyAction(result);
			}
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : get(t)('Sign-in failed');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>{$t("You've been invited")} — WizCol-Chat</title>
	<meta name="robots" content="noindex" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<AppBar title="WizCol-Chat" />

{#if invite}
	<WelcomeCard
		title={invite.name}
		text={`${invite.kind === 'group' ? $t('Group') : $t('Community')} · ${memberCount}`}
		{action}
		{busy}
		error={errorMsg}
		onclick={join}
	>
		{#if invite.description}<p class="muted" dir="auto">{invite.description}</p>{/if}
		{#if invite.communityName}
			<p class="muted">
				{$t('You will also join the community')} <strong dir="auto">{invite.communityName}</strong>
			</p>
		{/if}
	</WelcomeCard>
{:else}
	<WelcomeCard
		title={$t('This invite link does not work any more')}
		text={$t('Ask the person who invited you for a new one.')}
		action={$t('Go to my chats')}
		onclick={() => goto('/chats')}
	/>
{/if}
