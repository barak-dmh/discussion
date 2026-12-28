<!--
  An admin hides a message of somebody else and says why, or brings a hidden one
  back after reading what it said. Through the page's `?/hide` and `?/restore`.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Statement } from '@freedi/shared-types';
	import { HIDE_REASONS, isHidden } from '$lib/groups/hidden';
	import { t, tp } from '$lib/i18n';
	import type { HiddenView } from '$lib/server/messageHide';

	let {
		message = $bindable(null),
		groupId,
		ondone,
	}: {
		message?: Pick<Statement, 'statementId' | 'deletedAt'> | null;
		groupId: string;
		/** It was hidden, or brought back. */
		ondone?: () => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let busy = $state(false);
	let error = $state('');
	let view = $state<HiddenView | null>(null);
	/** As it was when the dialog opened: the message itself changes under it. */
	let restoring = $state(false);

	$effect(() => {
		if (message && dialog && !dialog.open) {
			error = '';
			view = null;
			restoring = isHidden(message);
			dialog.showModal();
			if (restoring) void load(message.statementId);
		} else if (!message && dialog?.open) dialog.close();
	});

	async function load(messageId: string) {
		try {
			const res = await fetch(`/g/${groupId}/hidden?${new URLSearchParams({ message: messageId })}`);
			if (messageId !== message?.statementId) return;
			if (res.ok) view = await res.json();
			else error = res.status === 404 ? $t('The text is not kept any more.') : failed(res.status);
		} catch {
			error = failed();
		}
	}

	const failed = (status?: number) =>
		status === 403 ? $t('Only a community admin can do this to an admin’s message.') : $t('The change was not saved. Try again.');
</script>

<dialog bind:this={dialog} class="dialog" aria-labelledby="moderate-title" onclose={() => (message = null)}>
	{#if message}
		<form
			method="POST"
			action={restoring ? '?/restore' : '?/hide'}
			use:enhance={() => {
				busy = true;
				error = '';

				return async ({ result }) => {
					busy = false;
					if (result.type === 'success') {
						message = null;
						ondone?.();
					} else error = failed(result.status);
				};
			}}
		>
			<input type="hidden" name="messageId" value={message.statementId} />
			{#if restoring}
				<h2 id="moderate-title">{$t('Bring this message back?')}</h2>
				{#if view}
					<blockquote>{view.text}</blockquote>
					<p class="dialog__note">{$tp('Hidden by {{name}}', { name: view.byName })} · {$t(HIDE_REASONS[view.reason])}</p>
				{/if}
			{:else}
				<h2 id="moderate-title">{$t('Hide this message from everyone?')}</h2>
				<fieldset>
					<legend>{$t('The writer will see the reason.')}</legend>
					{#each Object.entries(HIDE_REASONS) as [value, words] (value)}
						<label><input type="radio" name="reason" {value} required /> {$t(words)}</label>
					{/each}
				</fieldset>
			{/if}
			{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
			<div class="dialog__buttons">
				<button type="button" onclick={() => (message = null)}>{$t('Cancel')}</button>
				<button class:dialog__danger={!restoring} disabled={busy || (restoring && !view)}>
					{restoring ? $t('Bring back') : $t('Hide')}
				</button>
			</div>
		</form>
	{/if}
</dialog>

<style lang="scss">
	@use '../../../styles/mixins' as *;

	.dialog {
		@include small-dialog;
	}
	.dialog .dialog__buttons .dialog__danger {
		color: var(--critique);
	}
	fieldset {
		margin: 0 0 var(--space-md);
		padding: 0;
		border: none;
	}
	legend,
	.dialog__note {
		margin: 0 0 var(--space-sm);
		padding: 0;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	label {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 40px;
		cursor: pointer;
	}
	blockquote {
		max-height: 40vh;
		margin: 0 0 var(--space-sm);
		padding: var(--space-sm);
		overflow-y: auto;
		border-radius: 8px;
		background: color-mix(in srgb, var(--text-body) 6%, transparent);
		white-space: pre-wrap;
		unicode-bidi: plaintext;
		overflow-wrap: anywhere;
	}
</style>
