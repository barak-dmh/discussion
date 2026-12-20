<script lang="ts">
	import { enhance } from '$app/forms';
	import { submitOnce } from '$lib/actions/submitOnce.svelte';
	import { t } from '$lib/i18n';

	let {
		kind,
		error,
		submitLabel,
	}: { kind: 'community' | 'group'; error?: string | null; submitLabel: string } = $props();

	const creating = submitOnce();
	let nameEl: HTMLInputElement | undefined = $state();

	$effect(() => {
		nameEl?.focus();
	});
</script>

<form method="POST" class="container-form" use:enhance={creating.submit}>
	<label class="container-form__field">
		<span>{$t('Name')}</span>
		<input bind:this={nameEl} name="name" required maxlength="80" autocomplete="off" />
	</label>

	<label class="container-form__field">
		<span>{$t('Description (optional)')}</span>
		<textarea name="description" rows="3" maxlength="500"></textarea>
	</label>

	<fieldset class="container-form__policy">
		<legend>{$t('Who can join?')}</legend>
		<label>
			<input type="radio" name="policy" value="open" checked />
			{kind === 'community'
				? $t('Anyone with the link')
				: $t('Anyone in the community')}
		</label>
		<label>
			<input type="radio" name="policy" value="approval" />
			{$t('People ask to join, an admin approves')}
		</label>
	</fieldset>

	{#if error}<p class="container-form__error" role="alert">{error}</p>{/if}

	<button type="submit" class="primary-btn container-form__submit" disabled={creating.busy}>{submitLabel}</button>
</form>

<style lang="scss">
	.container-form {
		display: grid;
		gap: var(--space-md);
		max-width: 560px;
	}
	.container-form__field {
		display: grid;
		gap: var(--space-xs);
		font-size: 0.85rem;
		color: var(--text-muted);

		input,
		textarea {
			font: inherit;
			font-size: 1rem;
			color: var(--text-body);
			background: var(--bg-card);
			border: 1px solid var(--border);
			border-radius: var(--radius-sm);
			padding: var(--space-sm);
		}
	}
	.container-form__policy {
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: var(--space-sm) var(--space-md);
		display: grid;
		gap: var(--space-xs);

		legend {
			padding: 0 var(--space-xs);
			color: var(--text-muted);
			font-size: 0.85rem;
		}
	}
	.container-form__error {
		color: var(--critique);
	}
	.container-form__submit {
		justify-self: start;
	}
</style>
