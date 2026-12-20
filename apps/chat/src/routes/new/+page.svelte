<script lang="ts">
	import type { PageData, ActionData } from './$types';
	import { enhance } from '$app/forms';
	import { submitOnce } from '$lib/actions/submitOnce.svelte';
	import { t } from '$lib/i18n';
	import AppBar from '$lib/components/messenger/AppBar.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const creating = submitOnce();
	let textareaEl: HTMLTextAreaElement | undefined = $state();

	$effect(() => {
		textareaEl?.focus();
	});
</script>

<svelte:head>
	<title>{$t('Start a question')} — WizCol-Chat</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title={$t('Start a question')} backHref="/questions" />

<main class="new">
	<p class="muted">{$t('Ask something people can answer with options, then debate with evidence.')}</p>

	<form method="POST" class="new__form" use:enhance={creating.submit}>
		<textarea
			bind:this={textareaEl}
			name="text"
			rows="3"
			required
			placeholder={$t('e.g. Should our city ban cars from the old town?')}
			aria-label={$t('Question')}
		></textarea>

		<fieldset class="new__visibility">
			<legend>{$t('Visibility')}</legend>
			<label><input type="radio" name="visibility" value="public" checked /> {$t('Public — listed & crawlable')}</label>
			<label><input type="radio" name="visibility" value="unlisted" /> {$t('Unlisted — by link only')}</label>
			<label><input type="radio" name="visibility" value="private" /> {$t('Private — members only')}</label>
		</fieldset>

		{#if form?.error}<p class="new__error">{form.error}</p>{/if}
		{#if !data.signedIn}<p class="muted">{$t("You'll be asked to sign in to create it.")}</p>{/if}

		<button type="submit" class="primary-btn new__submit" disabled={creating.busy}>{$t('Create question')}</button>
	</form>
</main>

<style lang="scss">
	.new {
		flex: 1;
		padding: var(--space-lg) var(--space-md);
	}
	.new__form {
		display: grid;
		gap: var(--space-md);
		margin-top: var(--space-lg);
		max-width: 560px;
		textarea {
			width: 100%;
			resize: vertical;
			border: 1px solid var(--border);
			border-radius: var(--radius-sm);
			padding: var(--space-sm);
			font: inherit;
			color: var(--text-body);
			background: var(--bg-card);
		}
	}
	.new__visibility {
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
		label {
			font-size: 0.9rem;
		}
	}
	.new__error {
		color: var(--critique);
	}
	.new__submit {
		justify-self: start;
	}
</style>
