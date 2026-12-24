<!-- The invite row, and the dialog it opens: a QR code to scan and a link to send. -->
<script lang="ts">
	import { page } from '$app/state';
	import { t } from '$lib/i18n';
	import Icon from '$lib/components/messenger/Icon.svelte';
	import RowButton from '$lib/components/messenger/RowButton.svelte';
	import type { InviteLink } from '$lib/server/invites';

	/** The community or group people are invited to. */
	let { statementId, name }: { statementId: string; name: string } = $props();

	const COPIED_MS = 2000;

	let dialog: HTMLDialogElement | undefined = $state();
	let invite = $state<InviteLink | null>(null);
	let qr = $state('');
	let busy = $state(false);
	let error = $state('');
	let copied = $state(false);
	let confirmingReset = $state(false);

	const link = $derived(invite ? `${page.url.origin}${invite.path}` : '');

	function open() {
		confirmingReset = false;
		copied = false;
		dialog?.showModal();
		void load();
	}

	async function load(reset = false) {
		busy = true;
		error = '';
		// Never show the last group's code, or one that has just been reset.
		invite = null;
		qr = '';
		const asked = statementId;
		try {
			const [res, { renderSVG }] = await Promise.all([
				fetch('/api/invite', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ statementId: asked, reset }),
				}),
				import('uqr'),
			]);
			if (!res.ok) throw new Error(`invite: ${res.status}`);
			const answer = (await res.json()) as InviteLink;
			if (asked !== statementId) return;
			qr = renderSVG(`${page.url.origin}${answer.path}`, { border: 2 });
			invite = answer;
			confirmingReset = false;
		} catch (e) {
			console.error('[chat] invite link not loaded:', e);
			error = $t('Could not get the invite link. Try again.');
		} finally {
			busy = false;
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(link);
			copied = true;
			setTimeout(() => (copied = false), COPIED_MS);
		} catch (e) {
			// Clipboard blocked: the link is on screen and can be selected.
			console.info('[chat] invite link not copied:', e instanceof Error ? e.message : e);
		}
	}

	async function share() {
		if (!navigator.share) return copy();
		try {
			await navigator.share({ title: name, url: link });
		} catch (e) {
			console.info('[chat] invite link not shared:', e instanceof Error ? e.message : e);
		}
	}
</script>

<RowButton icon="qr" label={$t('Invite with a link or QR code')} onclick={open} />

<dialog bind:this={dialog} class="invite" aria-labelledby="invite-title">
	<header class="invite__head">
		<h2 id="invite-title">{$t('Invite to')} <span dir="auto">{name}</span></h2>
		<button type="button" class="invite__close" aria-label={$t('Close')} onclick={() => dialog?.close()}>
			<Icon name="close" size={20} />
		</button>
	</header>

	{#if error}
		<p class="invite__error" role="alert">{error}</p>
		<button type="button" class="invite__secondary" onclick={() => load()}>{$t('Try again')}</button>
	{:else}
		<div class="invite__qr" role="img" aria-label={$t('QR code of the invite link')} aria-busy={busy}>
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG drawn here by `uqr` from our own link -->
			{@html qr}
		</div>
		{#if invite}
			<p class="invite__note">
				{invite.direct
					? $t('Anyone with this link or code joins at once, without approval.')
					: $t('People with this link ask to join, and an admin approves.')}
			</p>
			<p class="invite__link" dir="ltr">{link}</p>
			<div class="invite__buttons">
				<button type="button" class="invite__primary" onclick={share}>{$t('Share')}</button>
				<button type="button" class="invite__secondary" onclick={copy}>
					{copied ? $t('Link copied') : $t('Copy link')}
				</button>
			</div>
			{#if invite.canReset}
				{#if confirmingReset}
					<p class="invite__note">{$t('The current link and QR code will stop working.')}</p>
					<div class="invite__buttons">
						<button type="button" class="invite__secondary" onclick={() => (confirmingReset = false)}>
							{$t('Cancel')}
						</button>
						<button type="button" class="invite__secondary invite__danger" onclick={() => load(true)}>
							{$t('Reset link')}
						</button>
					</div>
				{:else}
					<button type="button" class="invite__secondary invite__danger" onclick={() => (confirmingReset = true)}>
						{$t('Reset link')}
					</button>
				{/if}
			{/if}
		{/if}
	{/if}
</dialog>

<style lang="scss">
	.invite {
		width: min(22rem, calc(100vw - 32px));
		padding: var(--space-md);
		border: none;
		border-radius: 12px;
		background: var(--chat-bar);
		color: var(--text-body);
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);
		text-align: center;

		&::backdrop {
			background: rgba(0, 0, 0, 0.4);
		}
		p {
			margin: 0 0 var(--space-sm);
		}
	}
	.invite__head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm);
		margin-bottom: var(--space-sm);
		text-align: start;

		h2 {
			margin: 0;
			font-size: 1.05rem;
			overflow-wrap: anywhere;
		}
	}
	.invite__close {
		flex: none;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		margin: -8px;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	// Always dark on white, also in the dark theme: scanners need it.
	.invite__qr {
		width: min(100%, 15rem);
		aspect-ratio: 1;
		margin: 0 auto var(--space-sm);
		border-radius: 8px;
		background: #fff;
		overflow: hidden;

		:global(svg) {
			display: block;
			width: 100%;
			height: 100%;
		}
	}
	.invite__note {
		font-size: 0.9rem;
		color: var(--text-muted);
	}
	.invite__link {
		padding: var(--space-xs) var(--space-sm);
		border-radius: 8px;
		background: var(--chat-wallpaper);
		font-size: 0.8rem;
		overflow-wrap: anywhere;
		user-select: all;
	}
	.invite__error {
		color: var(--critique);
	}
	.invite__buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-xs);
	}
	.invite__primary,
	.invite__secondary {
		min-height: 40px;
		padding: 8px 20px;
		border: none;
		border-radius: 20px;
		background: none;
		font: inherit;
		font-weight: 600;
		color: var(--chat-unread);
		cursor: pointer;
	}
	.invite__primary {
		background: var(--chat-unread);
		color: var(--text-inverse);
	}
	.invite__danger {
		color: var(--critique);
	}
</style>
