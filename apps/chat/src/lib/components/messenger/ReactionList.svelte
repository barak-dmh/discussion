<script lang="ts">
	/** Who reacted to a message. Pressing my own row takes my reaction back. */
	import { onMount } from 'svelte';
	import type { Reactions } from '$lib/groups/reactions';
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';

	let {
		reactions,
		uid,
		nameOf,
		canReact,
		onremove,
		onclose,
	}: {
		reactions: Reactions;
		uid: string;
		nameOf: (uid: string) => string;
		canReact: boolean;
		onremove: () => void;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;

	// Me first, then everyone by name.
	const people = $derived(
		Object.entries(reactions)
			.map(([id, emoji]) => ({ id, emoji, name: id === uid ? $t('You') : nameOf(id) }))
			.sort((a, b) => Number(b.id === uid) - Number(a.id === uid) || a.name.localeCompare(b.name)),
	);

	onMount(() => dialog.showModal());
</script>

<dialog
	bind:this={dialog}
	class="reacted"
	aria-labelledby="reacted-title"
	{onclose}
	onclick={(e) => e.target === dialog && onclose()}
>
	<div class="reacted__body">
		<header>
			<h2 id="reacted-title">{$t('Reactions')}</h2>
			<button type="button" class="reacted__close" onclick={onclose} aria-label={$t('Close')}>
				<Icon name="close" size={20} />
			</button>
		</header>
		<ul>
			{#each people as person (person.id)}
				<li>
					{#if person.id === uid && canReact}
						<button type="button" class="reacted__row" onclick={onremove}>
							<span class="reacted__name">
								{person.name}
								<small>{$t('Tap to remove')}</small>
							</span>
							<span class="reacted__emoji">{person.emoji}</span>
						</button>
					{:else}
						<div class="reacted__row">
							<span class="reacted__name"><bdi>{person.name}</bdi></span>
							<span class="reacted__emoji">{person.emoji}</span>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</dialog>

<style lang="scss">
	.reacted {
		width: min(22rem, calc(100vw - 32px));
		max-height: 70dvh;
		margin: auto;
		padding: 0;
		border: none;
		border-radius: 16px;
		background: var(--chat-bar);
		color: var(--text-body);
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);

		&::backdrop {
			background: rgba(0, 0, 0, 0.4);
		}
		header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: var(--space-sm) var(--space-md);
		}
		h2 {
			margin: 0;
			font-size: 1rem;
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0 0 var(--space-sm);
		}
	}
	.reacted__close {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	.reacted__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		width: 100%;
		min-height: 48px;
		padding: 4px var(--space-md);
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
	}
	button.reacted__row {
		cursor: pointer;

		&:hover {
			background: color-mix(in srgb, var(--text-body) 8%, transparent);
		}
	}
	.reacted__name {
		min-width: 0;
		overflow-wrap: anywhere;

		small {
			display: block;
			color: var(--text-muted);
		}
	}
	.reacted__emoji {
		font-size: 1.5rem;
	}
</style>
