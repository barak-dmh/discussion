<!-- Messages with the words I typed: of one group, or of all my groups. Each opens its conversation there. -->
<script lang="ts">
	import { lang, t } from '$lib/i18n';
	import { listTime } from '$lib/groups/dates';
	import { MIN_QUERY, cleanQuery, foundPath, type FoundMessage } from '$lib/groups/search';

	let { query, groupId }: { query: string; groupId?: string } = $props();

	/** Every search reads many messages: wait until the typing stops. */
	const TYPING_MS = 500;

	let found = $state<FoundMessage[]>([]);
	let status = $state<'idle' | 'searching' | 'done' | 'failed'>('idle');

	const words = $derived(cleanQuery(query));

	$effect(() => {
		const params = new URLSearchParams(groupId ? { q: words, group: groupId } : { q: words });
		if (words.length < MIN_QUERY) {
			found = [];
			status = 'idle';

			return;
		}
		status = 'searching';
		const abort = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const res = await fetch(`/api/message-search?${params}`, { signal: abort.signal });
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const body = (await res.json()) as { found: FoundMessage[] };
				if (abort.signal.aborted) return;
				found = body.found;
				status = 'done';
			} catch (e) {
				if (abort.signal.aborted) return;
				console.error('[chat] search failed:', e instanceof Error ? e.message : e);
				found = [];
				status = 'failed';
			}
		}, TYPING_MS);

		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	});
</script>

{#if status !== 'idle'}
	<section class="results" aria-busy={status === 'searching'}>
		{#if !groupId}<h2 class="results__title">{$t('Messages')}</h2>{/if}
		<p class="results__note" role="status">
			{#if status === 'searching' && found.length === 0}{$t('Searching…')}
			{:else if status === 'failed'}{$t('Search failed. Try again.')}
			{:else if status === 'done' && found.length === 0}{$t('No messages found.')}{/if}
		</p>
		<ul class="results__list">
			{#each found as message (message.messageId)}
				<li>
					<a class="result" href={foundPath(message)}>
						<span class="result__top">
							<span class="result__name" dir="auto">
								{groupId ? message.writer : `${message.writer} · ${message.isAnnouncements ? $t('Announcements') : message.groupName}`}
							</span>
							<span class="result__time">{listTime(message.createdAt, $lang, $t)}</span>
						</span>
						<span class="result__text" dir="auto">{message.snippet.before}<mark>{message.snippet.hit}</mark>{message.snippet.after}</span>
						{#if message.branchOf}<span class="result__branch">{$t('In a reply branch')}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style lang="scss">
	.results__title {
		margin: var(--space-md) var(--space-md) 0;
		font-size: 0.9rem;
		color: var(--text-muted);
	}
	.results__note {
		margin: 0;
		text-align: center;
		color: var(--text-muted);

		&:not(:empty) {
			padding: var(--space-lg) var(--space-md);
		}
	}
	.results__list {
		list-style: none;
		margin: 0;
		padding: var(--space-xs) 0;
	}
	.result {
		display: grid;
		gap: 2px;
		padding: var(--space-sm) var(--space-md);
		border-bottom: 1px solid var(--chat-divider);
		color: var(--text-body);

		&:hover {
			text-decoration: none;
			background: var(--chat-row-hover);
		}
	}
	.result__top {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}
	.result__name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		font-size: 0.875rem;
		color: var(--text-primary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.result__time,
	.result__branch {
		font-size: 0.75rem;
		color: var(--text-muted);
	}
	.result__text {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-size: 0.9rem;
		overflow-wrap: anywhere;

		mark {
			border-radius: 3px;
			background: color-mix(in srgb, var(--chat-unread) 25%, transparent);
			color: inherit;
		}
	}
</style>
