<!-- For admins: the "change name" row, and the dialog it opens. Posts to the page's `?/rename`. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { t } from '$lib/i18n';
	import RowButton from '$lib/components/messenger/RowButton.svelte';

	let { name, community = false }: { name: string; community?: boolean } = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let value = $state('');
	let busy = $state(false);
	let error = $state('');
	const label = $derived(community ? $t('Change community name') : $t('Change group name'));

	function open() {
		value = name;
		error = '';
		dialog?.showModal();
	}
</script>

<RowButton icon="edit" {label} onclick={open} />

<dialog bind:this={dialog} class="dialog" aria-labelledby="rename-title">
	<form
		method="POST"
		action="?/rename"
		use:enhance={() => {
			busy = true;
			error = '';

			return async ({ result, update }) => {
				busy = false;
				if (result.type !== 'success') {
					error = $t('The name was not changed. Try again.');
					return;
				}
				dialog?.close();
				await update({ reset: false });
			};
		}}
	>
		<h2 id="rename-title">{label}</h2>
		<input name="name" bind:value required maxlength="80" autocomplete="off" dir="auto" aria-labelledby="rename-title" />
		{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
		<div class="dialog__buttons">
			<button type="button" onclick={() => dialog?.close()}>{$t('Cancel')}</button>
			<button disabled={busy || !value.trim() || value.trim() === name}>{$t('Save')}</button>
		</div>
	</form>
</dialog>

<style lang="scss">
	@use '../../../styles/mixins' as *;

	.dialog {
		@include small-dialog;

		input {
			width: 100%;
			margin-bottom: var(--space-md);
			padding: var(--space-sm);
			border: 1px solid var(--border-strong);
			border-radius: var(--radius-md);
			background: none;
			font: inherit;
			color: var(--text-primary);
		}
	}
</style>
