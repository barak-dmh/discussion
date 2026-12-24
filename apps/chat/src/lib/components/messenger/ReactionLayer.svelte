<!-- What opens over a conversation for its reactions: the emoji bar, who reacted, and an error. -->
<script lang="ts">
	import type { Statement } from '@freedi/shared-types';
	import type { MessageReactions } from '$lib/groups/messageReactions.svelte';
	import { t } from '$lib/i18n';
	import ReactionList from './ReactionList.svelte';
	import ReactionPicker from './ReactionPicker.svelte';

	let {
		reactions,
		messages,
		uid,
		names,
		canReact,
		branchHrefOf,
		onEdit,
		onDelete,
	}: {
		reactions: MessageReactions;
		messages: Statement[];
		uid: string;
		names: Map<string, string>;
		canReact: boolean;
		/** Where to reply to a message in a branch, when I may. */
		branchHrefOf?: (message: Statement) => string | undefined;
		/** Puts one of my messages in the box to change it. */
		onEdit?: (message: Statement) => void;
		/** Asks to delete one of my messages. */
		onDelete?: (message: Statement) => void;
	} = $props();

	const shown = $derived(messages.find((m) => m.statementId === reactions.shownId));
	const onShown = $derived(shown ? reactions.of(shown) : {});
</script>

{#if reactions.target}
	{@const { message, anchor } = reactions.target}
	<ReactionPicker
		{anchor}
		mine={reactions.of(message)[uid]}
		text={message.statement}
		branchHref={branchHrefOf?.(message)}
		onedit={onEdit && message.creatorId === uid
			? () => {
					reactions.target = null;
					onEdit(message);
				}
			: undefined}
		ondelete={onDelete && message.creatorId === uid
			? () => {
					reactions.target = null;
					onDelete(message);
				}
			: undefined}
		onpick={(emoji) => reactions.react(message, emoji)}
		onclose={() => (reactions.target = null)}
	/>
{/if}

{#if shown && Object.keys(onShown).length > 0}
	<ReactionList
		reactions={onShown}
		{uid}
		nameOf={(id) => names.get(id) || $t('Anonymous')}
		{canReact}
		onremove={() => {
			reactions.react(shown, onShown[uid]);
			reactions.shownId = null;
		}}
		onclose={() => (reactions.shownId = null)}
	/>
{/if}

{#if reactions.error}
	<p class="reaction-error" role="alert">{reactions.error}</p>
{/if}

<style lang="scss">
	.reaction-error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		text-align: center;
		background: var(--chat-bar);
		color: var(--critique);
	}
</style>
