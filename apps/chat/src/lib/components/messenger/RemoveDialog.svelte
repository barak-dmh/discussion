<!-- An admin removes a member for good, or undoes it, through the page's `?/remove` and `?/undoRemove`. -->
<script lang="ts" module>
	import type { RemovedMember } from '$lib/groups/removals';

	export interface RemoveTarget {
		uid: string;
		name: string;
		/** Already removed: the dialog offers to undo it. */
		undo?: RemovedMember;
	}
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import { t, tp } from '$lib/i18n';

	let {
		target = $bindable(null),
		mayWide,
		wideOnly = false,
		ondone,
	}: {
		target?: RemoveTarget | null;
		/** I am an admin of the community: I may remove from all of it. */
		mayWide: boolean;
		/** In Announcements, where everybody in the community is. */
		wideOnly?: boolean;
		ondone: () => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let busy = $state(false);
	let error = $state('');

	$effect(() => {
		if (target && dialog && !dialog.open) {
			error = '';
			dialog.showModal();
		} else if (!target && dialog?.open) dialog.close();
	});
</script>

<dialog bind:this={dialog} class="dialog" aria-labelledby="remove-title" onclose={() => (target = null)}>
	{#if target}
		<form
			method="POST"
			action={target.undo ? '?/undoRemove' : '?/remove'}
			use:enhance={() => {
				busy = true;
				error = '';

				return async ({ result }) => {
					busy = false;
					if (result.type === 'success') {
						target = null;
						ondone();
					} else {
						error =
							result.status === 403
								? $t('Only a community admin can do this.')
								: $t('The change was not saved. Try again.');
					}
				};
			}}
		>
			<input type="hidden" name="memberId" value={target.uid} />
			{#if target.undo}
				<h2 id="remove-title">{$tp('Undo the removal of {{name}}?', { name: target.name })}</h2>
				<p class="dialog__note">{$t('They come back as what they were before.')}</p>
			{:else}
				<h2 id="remove-title">{$tp('Remove {{name}}?', { name: target.name })}</h2>
				<p class="dialog__note">
					{$t('They will not be able to read, write or join again, also with an invite link, until an admin undoes it. They will see the reason. Their messages stay.')}
				</p>
				<fieldset>
					<legend>{$t('Why?')}</legend>
					{#each Object.entries(HIDE_REASONS) as [value, words] (value)}
						<label><input type="radio" name="reason" {value} required /> {$t(words)}</label>
					{/each}
				</fieldset>
				{#if wideOnly}
					<input type="hidden" name="wide" value="true" />
					<p class="dialog__note">{$t('From the whole community, with all its groups')}</p>
				{:else if mayWide}
					<label class="dialog__wide"><input type="checkbox" name="wide" value="true" /> {$t('From the whole community, with all its groups')}</label>
				{/if}
			{/if}
			{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
			<div class="dialog__buttons">
				<button type="button" onclick={() => (target = null)}>{$t('Cancel')}</button>
				<button class:dialog__danger={!target.undo} disabled={busy}>{target.undo ? $t('Undo removal') : $t('Remove')}</button>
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
		margin: 0 0 var(--space-sm);
		padding: 0;
		border: none;
	}
	legend {
		padding: 0;
		font-size: 0.85rem;
		font-weight: 600;
	}
	.dialog__note {
		margin: 0 0 var(--space-md);
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	label {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 36px;
		cursor: pointer;
	}
	.dialog__wide {
		margin-bottom: var(--space-sm);
	}
</style>
