<!-- For admins: the "slow mode" row with its present state, and the dialog it opens. Posts to the page's `?/slowMode`. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { SLOW_MODE_SECONDS, howLong } from '$lib/groups/slowMode';
	import { lang, t } from '$lib/i18n';
	import RowButton from '$lib/components/messenger/RowButton.svelte';

	let { seconds }: { seconds: number } = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let chosen = $state(0);
	let busy = $state(false);
	let error = $state('');

	const words = (value: number) => (value === 0 ? $t('Off') : howLong(value, $lang, $t));

	function open() {
		chosen = seconds;
		error = '';
		dialog?.showModal();
	}
</script>

<RowButton icon="clock" label={`${$t('Slow mode')}: ${words(seconds)}`} onclick={open} />

<dialog bind:this={dialog} class="dialog" aria-labelledby="slow-mode-title">
	<form
		method="POST"
		action="?/slowMode"
		use:enhance={() => {
			busy = true;
			error = '';

			return async ({ result, update }) => {
				busy = false;
				if (result.type !== 'success') {
					error = $t('The change was not saved. Try again.');
					return;
				}
				dialog?.close();
				await update({ reset: false });
			};
		}}
	>
		<h2 id="slow-mode-title">{$t('Slow mode')}</h2>
		<fieldset>
			<legend>{$t('How long everybody waits between their messages. Admins do not wait.')}</legend>
			{#each [0, ...SLOW_MODE_SECONDS] as value (value)}
				<label><input type="radio" name="seconds" {value} bind:group={chosen} /> {words(value)}</label>
			{/each}
		</fieldset>
		{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
		<div class="dialog__buttons">
			<button type="button" onclick={() => dialog?.close()}>{$t('Cancel')}</button>
			<button disabled={busy || chosen === seconds}>{$t('Save')}</button>
		</div>
	</form>
</dialog>

<style lang="scss">
	@use '../../../styles/mixins' as *;

	.dialog {
		@include small-dialog;
	}
	fieldset {
		margin: 0 0 var(--space-sm);
		padding: 0;
		border: none;
	}
	legend {
		margin-bottom: var(--space-sm);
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
	input {
		accent-color: var(--chat-unread);
	}
</style>
