<!-- Asks "Delete this message?" in the app (not window.confirm), then deletes it through the page's `?/delete` action. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Statement } from '@freedi/shared-types';
	import { t } from '$lib/i18n';

	let { message = $bindable(null) }: { message?: Statement | null } = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let busy = $state(false);
	let error = $state('');

	// Open and close the native dialog with the message: it brings focus handling and Esc.
	$effect(() => {
		if (message && dialog && !dialog.open) {
			error = '';
			dialog.showModal();
		} else if (!message && dialog?.open) dialog.close();
	});
</script>

<dialog bind:this={dialog} class="confirm" aria-labelledby="delete-title" onclose={() => (message = null)}>
	{#if message}
		<form
			method="POST"
			action="?/delete"
			use:enhance={() => {
				busy = true;
				error = '';

				return async ({ result }) => {
					busy = false;
					if (result.type === 'success') message = null;
					else error = $t('The message was not deleted. Try again.');
				};
			}}
		>
			<input type="hidden" name="messageId" value={message.statementId} />
			<h2 id="delete-title">{$t('Delete this message?')}</h2>
			{#if error}<p class="confirm__error" role="alert">{error}</p>{/if}
			<div class="confirm__buttons">
				<button type="button" onclick={() => (message = null)}>{$t('Cancel')}</button>
				<button class="confirm__danger" disabled={busy}>{$t('Delete')}</button>
			</div>
		</form>
	{/if}
</dialog>

<style lang="scss">
	.confirm {
		width: min(20rem, calc(100vw - 32px));
		padding: var(--space-md);
		border: none;
		border-radius: 12px;
		background: var(--chat-bar);
		color: var(--text-body);
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);

		&::backdrop {
			background: rgba(0, 0, 0, 0.4);
		}
		h2 {
			margin: 0 0 var(--space-md);
			font-size: 1.05rem;
		}
	}
	.confirm__error {
		margin: 0 0 var(--space-sm);
		color: var(--critique);
	}
	.confirm__buttons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-sm);

		button {
			padding: 8px 16px;
			border: none;
			border-radius: 18px;
			background: none;
			font: inherit;
			font-weight: 600;
			color: var(--chat-unread);
			cursor: pointer;

			&:focus-visible {
				outline: 2px solid var(--chat-unread);
			}
			&:disabled {
				opacity: 0.5;
			}
		}
	}
	.confirm__buttons .confirm__danger {
		color: var(--critique);
	}
</style>
