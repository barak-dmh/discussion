<!-- In a branch's bar: how I hear about its replies. Instant, once a day or off, for this branch only. -->
<script lang="ts">
	import { t } from '$lib/i18n';
	import { BRANCH_CHOICES, type BranchChoice, type BranchFollowState } from '$lib/groups/branchFollow';
	import Icon from './Icon.svelte';

	let { groupId, messageId }: { groupId: string; messageId: string } = $props();

	/** Null until the server answered: the bell must not show a choice nobody made. */
	let current = $state<BranchFollowState | null>(null);
	let open = $state(false);
	let saving = $state(false);
	let failed = $state(false);
	let root: HTMLElement | undefined = $state();
	let button: HTMLButtonElement | undefined = $state();

	const LABELS: Record<BranchChoice, string> = { instant: 'Instant', daily: 'Once a day', off: 'Off' };
	const silent = $derived(current === 'off' || current === 'none');

	$effect(() => {
		const query = new URLSearchParams({ group: groupId, message: messageId });
		const abort = new AbortController();
		current = null;
		open = false;
		failed = false;
		saving = false;
		fetch(`/api/branch-follow?${query}`, { signal: abort.signal })
			.then(async (res) => {
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const { state } = (await res.json()) as { state: BranchFollowState };
				if (!abort.signal.aborted) current = state;
			})
			.catch((e) => {
				if (!abort.signal.aborted) console.error('[chat] branch bell failed:', e instanceof Error ? e.message : e);
			});

		return () => abort.abort();
	});

	async function choose(choice: BranchChoice) {
		if (saving) return;
		const forMessage = messageId;
		const previous = current;
		saving = true;
		failed = false;
		current = choice;
		let ok = false;
		try {
			const res = await fetch('/api/branch-follow', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ group: groupId, message: forMessage, choice }),
			});
			ok = res.ok;
		} catch (e) {
			console.error('[chat] branch bell not saved:', e instanceof Error ? e.message : e);
		}
		// Another branch was opened meanwhile: its own bell is on screen now.
		if (forMessage !== messageId) return;
		saving = false;
		if (ok) {
			close();
		} else {
			current = previous;
			failed = true;
		}
	}

	function close() {
		open = false;
		button?.focus();
	}

	function onWindowClick(e: MouseEvent) {
		if (open && !root?.contains(e.target as Node)) open = false;
	}

	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKeydown} />

{#if current}
	<div class="follow" bind:this={root}>
		<button
			class="follow__bell"
			class:follow__bell--silent={silent}
			type="button"
			bind:this={button}
			aria-expanded={open}
			aria-label={$t('Notifications for these replies')}
			title={$t('Notifications for these replies')}
			onclick={() => {
				open = !open;
				failed = false;
			}}
		>
			<Icon name={silent ? 'bellOff' : 'bell'} />
		</button>
		{#if open}
			<fieldset class="follow__menu" disabled={saving}>
				<legend class="follow__title">{$t('Notifications for these replies')}</legend>
				{#each BRANCH_CHOICES as choice (choice)}
					<button class="follow__option" type="button" aria-pressed={current === choice} onclick={() => choose(choice)}>
						<span>{$t(LABELS[choice])}</span>
						{#if current === choice}<Icon name="check" size={18} />{/if}
					</button>
				{/each}
				{#if failed}<p class="follow__error" role="alert">{$t('Could not save. Try again.')}</p>{/if}
			</fieldset>
		{/if}
	</div>
{/if}

<style lang="scss">
	.follow {
		position: relative;
	}
	.follow__bell {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--text-body);
		cursor: pointer;

		&:hover {
			background: var(--chat-row-hover);
		}
		&--silent {
			color: var(--text-muted);
		}
	}
	.follow__menu {
		position: absolute;
		top: calc(100% + 4px);
		inset-inline-end: 0;
		z-index: 30;
		width: 230px;
		margin: 0;
		padding: var(--space-sm) 0;
		border: 1px solid var(--chat-divider);
		border-radius: 12px;
		background: var(--chat-bar);
		box-shadow: 0 6px 24px rgb(0 0 0 / 18%);
	}
	.follow__title {
		float: inline-start;
		width: 100%;
		padding: var(--space-xs) var(--space-md);
		font-size: 0.8rem;
		color: var(--text-muted);
	}
	.follow__option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		min-height: 44px;
		padding: 0 var(--space-md);
		border: 0;
		background: none;
		font: inherit;
		color: var(--text-primary);
		text-align: start;
		cursor: pointer;

		&:hover {
			background: var(--chat-row-hover);
		}
	}
	.follow__error {
		margin: var(--space-xs) var(--space-md) 0;
		font-size: 0.85rem;
		color: var(--critique);
	}
</style>
