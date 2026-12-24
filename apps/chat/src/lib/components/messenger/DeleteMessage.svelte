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

<dialog bind:this={dialog} class="dialog" aria-labelledby="delete-title" onclose={() => (message = null)}>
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
			{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
			<div class="dialog__buttons">
				<button type="button" onclick={() => (message = null)}>{$t('Cancel')}</button>
				<button class="dialog__danger" disabled={busy}>{$t('Delete')}</button>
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
</style>
