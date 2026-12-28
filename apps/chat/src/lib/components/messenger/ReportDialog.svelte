<!-- A member reports a message or another member to the group's admins, through the page's `?/report`. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import { MAX_NOTE_LENGTH, type ReportTarget } from '$lib/groups/reports';
	import { t, tp } from '$lib/i18n';

	let { target = $bindable(null), onsent }: { target?: ReportTarget | null; onsent?: () => void } = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let busy = $state(false);
	let error = $state('');
	/** What came of it, once sent. */
	let sent = $state<{ heard: boolean } | null>(null);

	$effect(() => {
		if (target && dialog && !dialog.open) {
			error = '';
			sent = null;
			dialog.showModal();
		} else if (!target && dialog?.open) dialog.close();
	});

	const failed = (status?: number) =>
		status === 429
			? $t('You have sent many reports today. Try again tomorrow.')
			: status === 409 || status === 404
				? $t('It is not there any more.')
				: $t('The report was not sent. Try again.');
</script>

<dialog bind:this={dialog} class="dialog" aria-labelledby="report-title" onclose={() => (target = null)}>
	{#if target && sent}
		<h2 id="report-title" role="status">{sent.heard ? $t('The report was sent to the admins') : $t('The report was saved')}</h2>
		{#if !sent.heard}
			<p class="dialog__note">{$t('For now there is no other admin here who can handle it.')}</p>
		{/if}
		<div class="dialog__buttons">
			<!-- svelte-ignore a11y_autofocus -->
			<button type="button" autofocus onclick={() => (target = null)}>{$t('Close')}</button>
		</div>
	{:else if target}
		<form
			method="POST"
			action="?/report"
			use:enhance={() => {
				busy = true;
				error = '';

				return async ({ result }) => {
					busy = false;
					if (result.type === 'success') {
						sent = result.data?.reported as { heard: boolean };
						onsent?.();
					} else error = failed(result.status);
				};
			}}
		>
			<input type="hidden" name="kind" value={target.kind} />
			<input type="hidden" name="targetId" value={target.id} />
			<h2 id="report-title">
				{target.kind === 'message' ? $t('Report this message?') : $tp('Report {{name}}?', { name: target.name ?? '' })}
			</h2>
			<fieldset>
				<legend>{$t('Only the admins will see the report, with your name.')}</legend>
				{#each Object.entries(HIDE_REASONS) as [value, words] (value)}
					<label><input type="radio" name="reason" {value} required /> {$t(words)}</label>
				{/each}
			</fieldset>
			<textarea
				name="note"
				rows="2"
				maxlength={MAX_NOTE_LENGTH}
				dir="auto"
				aria-label={$t('Add a few words (optional)')}
				placeholder={$t('Add a few words (optional)')}
			></textarea>
			{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
			<div class="dialog__buttons">
				<button type="button" onclick={() => (target = null)}>{$t('Cancel')}</button>
				<button disabled={busy}>{$t('Send')}</button>
			</div>
		</form>
	{/if}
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
	textarea {
		width: 100%;
		margin-bottom: var(--space-md);
		padding: var(--space-sm);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: none;
		color: inherit;
		font: inherit;
		resize: vertical;
	}
</style>
