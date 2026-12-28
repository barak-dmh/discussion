<!-- An admin suspends a member for a while, or ends it early, through the page's `?/suspend` and `?/unsuspend`. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { untilTime } from '$lib/groups/dates';
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import { SUSPEND_FOR, type SuspendedMember } from '$lib/groups/suspensions';
	import { lang, t, tp } from '$lib/i18n';

	interface Target {
		uid: string;
		name: string;
		/** Already suspended: the dialog offers to end it. */
		now?: SuspendedMember;
	}

	let {
		target = $bindable(null),
		mayWide,
		ondone,
	}: {
		target?: Target | null;
		/** I am an admin of the community: I may suspend in all of it. */
		mayWide: boolean;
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

<dialog bind:this={dialog} class="dialog" aria-labelledby="suspend-title" onclose={() => (target = null)}>
	{#if target}
		<form
			method="POST"
			action={target.now ? '?/unsuspend' : '?/suspend'}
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
			{#if target.now}
				<h2 id="suspend-title">{$tp('End the suspension of {{name}}?', { name: target.name })}</h2>
				<p class="dialog__note">
					{$tp('Suspended until {{time}}', { time: untilTime(target.now.until, $lang) })} · {$t(HIDE_REASONS[target.now.reason])}
				</p>
			{:else}
				<h2 id="suspend-title">{$tp('Suspend {{name}}?', { name: target.name })}</h2>
				<p class="dialog__note">
					{$t('They can still read, but not write, react, vote or invite. They will see the reason and when it ends.')}
				</p>
				<fieldset>
					<legend>{$t('For how long?')}</legend>
					{#each Object.entries(SUSPEND_FOR) as [value, { words }] (value)}
						<label><input type="radio" name="length" {value} required /> {$t(words)}</label>
					{/each}
				</fieldset>
				<fieldset>
					<legend>{$t('Why?')}</legend>
					{#each Object.entries(HIDE_REASONS) as [value, words] (value)}
						<label><input type="radio" name="reason" {value} required /> {$t(words)}</label>
					{/each}
				</fieldset>
				{#if mayWide}
					<label class="dialog__wide"><input type="checkbox" name="wide" value="true" /> {$t('In all the groups of the community')}</label>
				{/if}
			{/if}
			{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
			<div class="dialog__buttons">
				<button type="button" onclick={() => (target = null)}>{$t('Cancel')}</button>
				<button class:dialog__danger={!target.now} disabled={busy}>
					{target.now ? $t('End the suspension') : $t('Suspend')}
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
