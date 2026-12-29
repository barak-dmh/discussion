<!--
  For admins: what members reported in this group, one row for each message or
  member however many reported it, and under it what admins did lately.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import { clockTime, dayChip } from '$lib/groups/dates';
	import { ACTION_WORDS, reportNews, type AdminAction, type ModerationView, type ReportView } from '$lib/groups/reports';
	import type { RemovedMember } from '$lib/groups/removals';
	import type { SuspendedMember } from '$lib/groups/suspensions';
	import { lang, t, tp } from '$lib/i18n';
	import { notifications } from '$lib/stores/notifications';
	import ModerateMessage from '$lib/components/messenger/ModerateMessage.svelte';

	let {
		groupId,
		done,
		suspended = $bindable([]),
		removed = $bindable([]),
		onsuspend,
	}: {
		groupId: string;
		/** Changes when I did something elsewhere on the page that shows here. */
		done: number;
		/** Who is suspended now, for the member list. */
		suspended?: SuspendedMember[];
		removed?: RemovedMember[];
		onsuspend: (uid: string, name: string) => void;
	} = $props();

	let reports = $state<ReportView[] | null>(null);
	let actions = $state<AdminAction[]>([]);
	let error = $state('');
	let hiding = $state<{ statementId: string } | null>(null);
	let busy = $state(false);

	async function load() {
		try {
			const res = await fetch(`/g/${groupId}/reports`);
			if (!res.ok) throw new Error(String(res.status));
			({ reports, actions, suspended, removed } = (await res.json()) as ModerationView);
			error = '';
		} catch (e) {
			console.error('[chat] reports not loaded:', e instanceof Error ? e.message : e);
			error = $t('The reports did not load. Try again.');
		}
	}

	// Loaded at first, and again when a report came, I did something, or another admin did.
	const news = $derived(reportNews($notifications, groupId));
	$effect(() => {
		void news;
		void done;
		void load();
	});
</script>

<svelte:document onvisibilitychange={() => document.visibilityState === 'visible' && load()} />

<section class="reports" aria-labelledby="reports-title">
	<h3 id="reports-title">
		{$t('Reports')}{#if reports?.length}<span class="reports__count">{reports.length}</span>{/if}
	</h3>
	{#if error}<p class="reports__error" role="alert">{error}</p>{/if}
	{#if reports?.length === 0}<p class="reports__note">{$t('No open reports')}</p>{/if}
	<ul>
		{#each reports ?? [] as item (item.id)}
			<li class="reports__item">
				<p class="reports__about">
					<strong dir="auto">{item.aboutName}</strong>
					<span>{item.kind === 'member' ? $t('A member was reported') : $t('A message was reported')}</span>
				</p>
				{#if item.gone}
					<p class="reports__note">{$t(item.gone)}</p>
				{:else if item.text}
					<blockquote>{item.text}</blockquote>
				{/if}
				{#if item.editedSince}<p class="reports__note">{$t('The message was edited after it was reported.')}</p>{/if}
				<p class="reports__note">
					{item.reports.length === 1 ? $t('1 report') : $tp('{{count}} reports', { count: item.reports.length })}
				</p>
				<ul class="reports__who">
					{#each item.reports as one, i (i)}
						<li>
							<bdi>{one.name}</bdi> · {$t(HIDE_REASONS[one.reason])}
							{#if one.note}<span class="reports__words" dir="auto">{one.note}</span>{/if}
						</li>
					{/each}
				</ul>
				<form
					method="POST"
					action="?/dismiss"
					use:enhance={() => {
						busy = true;

						return async ({ result }) => {
							busy = false;
							await load();
							if (result.type === 'success' || error) return;
							error =
								result.status === 409
									? $t('A new report came in the meantime. Look again before closing.')
									: $t('The change was not saved. Try again.');
						};
					}}
				>
					<input type="hidden" name="targetId" value={item.id} />
					<input type="hidden" name="seenAt" value={item.lastAt} />
					{#if item.href}<a href={item.href}>{$t('Go to message')}</a>{/if}
					{#if item.mayHide && item.messageId}
						{@const statementId = item.messageId}
						<button type="button" class="reports__hide" onclick={() => (hiding = { statementId })}>{$t('Hide message')}</button>
					{/if}
					{#if item.maySuspend && !suspended.some((s) => s.uid === item.aboutId)}
						<button type="button" class="reports__hide" onclick={() => onsuspend(item.aboutId, item.aboutName)}>{$t('Suspend')}</button>
					{/if}
					<button disabled={busy}>{$t('Close without action')}</button>
				</form>
			</li>
		{/each}
	</ul>
	{#if actions.length > 0}
		<h3 class="reports__done">{$t('What admins did')}</h3>
		<ul class="reports__who">
			{#each actions as line, i (i)}
				<li>
					{$tp(ACTION_WORDS[line.action], { admin: line.byName, name: line.aboutName })}
					{#if line.reasons.length}· {line.reasons.map($t).join(', ')}{/if}
					· {dayChip(line.at, $lang, $t)} {clockTime(line.at, $lang)}
					{#if line.href}<a href={line.href}>{$t('Go to message')}</a>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<ModerateMessage bind:message={hiding} {groupId} ondone={load} />

<style lang="scss">
	.reports {
		padding: var(--space-md) 0;

		h3 {
			display: flex;
			align-items: center;
			gap: var(--space-sm);
			margin: 0;
			font-size: 0.85rem;
			font-weight: 600;
			color: var(--text-muted);
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
		}
		p {
			margin: 0;
		}
		blockquote {
			max-height: 30vh;
			margin: 0;
			padding: var(--space-sm);
			overflow-y: auto;
			border-radius: 8px;
			background: color-mix(in srgb, var(--text-body) 6%, transparent);
			white-space: pre-wrap;
			unicode-bidi: plaintext;
			overflow-wrap: anywhere;
		}
		form {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-md);
		}
		form a,
		form button {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
			padding: 0;
			border: none;
			background: none;
			font: inherit;
			font-size: 0.9rem;
			font-weight: 600;
			color: var(--chat-unread);
			cursor: pointer;

			&:disabled {
				opacity: 0.5;
			}
		}
		form .reports__hide {
			color: var(--critique);
		}
	}
	.reports .reports__done {
		margin: var(--space-md) 0 var(--space-xs);
	}
	.reports__who li {
		padding: 4px 0;
	}
	.reports__who a {
		font-weight: 600;
		color: var(--chat-unread);
	}
	.reports__count {
		min-width: 20px;
		padding: 1px 6px;
		border-radius: 10px;
		background: var(--critique);
		color: var(--text-inverse);
		font-size: 0.75rem;
		text-align: center;
	}
	.reports__item {
		display: grid;
		gap: var(--space-xs);
		padding-top: var(--space-md);

		& + & {
			border-top: 1px solid var(--chat-divider);
		}
	}
	.reports__about {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-sm);
	}
	.reports__about span,
	.reports__note,
	.reports__who {
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.reports__words {
		display: block;
		color: var(--text-body);
		overflow-wrap: anywhere;
	}
	.reports__error {
		color: var(--critique);
	}
</style>
