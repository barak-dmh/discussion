<script lang="ts">
	import type { PageData } from './$types';
	import ConvergenceMeter from '$lib/components/ConvergenceMeter.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import RowButton from '$lib/components/messenger/RowButton.svelte';
	import { t, tp } from '$lib/i18n';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>{$t('Public questions')} — WizCol-Chat</title>
	<meta
		name="description"
		content="Turn debate into evidence-weighted reasoning. Browse open questions, propose answers, strengthen or critique with evidence."
	/>
</svelte:head>

<AppBar title={$t('Public questions')} backHref="/settings">
	{#snippet actions()}
		{#if !data.user}<a class="questions__signin" href="/signin?redirectTo=%2Fquestions">{$t('Sign in')}</a>{/if}
	{/snippet}
</AppBar>

<main class="questions">
	<section class="questions__new">
		<RowButton icon="plus" label={$t('Start a question')} href="/new" />
	</section>

	{#if data.roots.length === 0}
		<p class="questions__empty muted">{$t('No public questions yet.')}</p>
	{:else}
		<ul class="questions__list" aria-label={$t('Open questions')}>
			{#each data.roots as q (q.statementId)}
				<li>
					<a class="question-row" href={`/q/${q.statementId}`}>
						<h2 class="question-row__title" dir="auto">{q.statement}</h2>
						<span class="question-row__meta">
							{$tp(q.optionCount === 1 ? '{{count}} option' : '{{count}} options', {
								count: q.optionCount,
							})} · {$tp('by {{name}}', { name: q.creatorName })}
						</span>
						<ConvergenceMeter value={q.convergenceIndex} />
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</main>

<style lang="scss">
	.questions {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-sm);
		padding-bottom: var(--space-xl);
		background: var(--chat-wallpaper);
	}
	.questions__signin {
		padding: 0 var(--space-sm);
		font-weight: 600;
	}
	.questions__new,
	.questions__list {
		background: var(--chat-bar);
	}
	.questions__list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.questions__empty {
		margin: 0;
		padding: calc(var(--space-xl) * 2) var(--space-md);
		text-align: center;
	}
	.question-row {
		display: grid;
		gap: var(--space-xs);
		padding: var(--space-md);
		border-bottom: 1px solid var(--chat-divider);
		color: var(--text-body);

		&:hover {
			background: var(--chat-row-hover);
		}
	}
	.question-row__title {
		margin: 0;
		font-size: 1rem;
		line-height: 1.35;
		color: var(--text-primary);
	}
	.question-row__meta {
		font-size: 0.85rem;
		color: var(--text-muted);
	}
</style>
