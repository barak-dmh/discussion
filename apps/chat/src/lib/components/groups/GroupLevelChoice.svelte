<!-- On the group's info screen: what I hear from this group. -->
<script lang="ts">
	import { t } from '$lib/i18n';
	import { GROUP_LEVELS, type GroupLevel } from '$lib/groups/groupLevel';

	let { groupId }: { groupId: string } = $props();

	/** Null until the server answered: no choice may show that nobody made. */
	let current = $state<GroupLevel | null>(null);
	let saving = $state(false);
	let failed = $state(false);

	const LABELS: Record<GroupLevel, string> = {
		all: 'All messages',
		mentions: 'Only when I am tagged',
		none: 'Nothing',
	};

	$effect(() => {
		const abort = new AbortController();
		current = null;
		failed = false;
		saving = false;
		fetch(`/api/group-level?${new URLSearchParams({ group: groupId })}`, { signal: abort.signal })
			.then(async (res) => {
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const { level } = (await res.json()) as { level: GroupLevel };
				if (!abort.signal.aborted) current = level;
			})
			.catch((e) => {
				if (!abort.signal.aborted) console.error('[chat] group level failed:', e instanceof Error ? e.message : e);
			});

		return () => abort.abort();
	});

	async function choose(level: GroupLevel) {
		if (saving || level === current) return;
		const forGroup = groupId;
		const previous = current;
		saving = true;
		failed = false;
		current = level;
		let ok = false;
		try {
			const res = await fetch('/api/group-level', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ group: forGroup, level }),
			});
			ok = res.ok;
		} catch (e) {
			console.error('[chat] group level not saved:', e instanceof Error ? e.message : e);
		}
		// Another group was opened meanwhile.
		if (forGroup !== groupId) return;
		saving = false;
		failed = !ok;
		if (!ok) current = previous;
	}
</script>

{#if current}
	<fieldset class="level">
		<legend>{$t('Notifications')}</legend>
		{#each GROUP_LEVELS as level (level)}
			<label class="level__option">
				<input type="radio" name="group-level" value={level} checked={current === level} onchange={() => choose(level)} />
				{$t(LABELS[level])}
			</label>
		{/each}
		{#if failed}<p class="level__error" role="alert">{$t('Could not save. Try again.')}</p>{/if}
		<p class="level__hint">{$t('Unread messages are always counted. Reply branches have a bell of their own.')}</p>
	</fieldset>
{/if}

<style lang="scss">
	.level {
		margin: 0;
		padding: var(--space-md);
		border: none;

		legend {
			float: inline-start;
			width: 100%;
			padding: 0;
			font-weight: 600;
		}
	}
	.level__option {
		clear: both;
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 44px;
		cursor: pointer;

		input {
			width: 20px;
			height: 20px;
			margin: 0;
			accent-color: var(--chat-unread);
		}
	}
	.level__hint,
	.level__error {
		margin: var(--space-xs) 0 0;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.level__error {
		color: var(--critique);
	}
</style>
