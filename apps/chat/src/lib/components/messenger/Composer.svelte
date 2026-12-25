<script lang="ts">
	import { tick } from 'svelte';
	import { invalidate } from '$app/navigation';
	import type { Statement } from '@freedi/shared-types';
	import { t } from '$lib/i18n';
	import { dirFor } from '$lib/chat/direction';
	import { senderColour } from '$lib/groups/conversation';
	import { SCREEN } from '$lib/screens';
	import { matchPeople, mentionQuery, mentionedIn, type Mention } from '$lib/groups/mentions';
	import type { MemberSummary } from '$lib/groups/model';
	import Avatar from '$lib/components/Avatar.svelte';
	import EmojiPanel from '$lib/components/EmojiPanel.svelte';
	import Icon from './Icon.svelte';

	let {
		text = $bindable(''),
		replyTo = $bindable(null),
		editing = $bindable(null),
		people = [],
		disabled = false,
		inputEl = $bindable(),
	}: {
		text?: string;
		replyTo?: Statement | null;
		/** My own message whose text is in the box: Save changes it instead of sending a new one. */
		editing?: Statement | null;
		/** Whom I can tag with @. */
		people?: MemberSummary[];
		disabled?: boolean;
		inputEl?: HTMLTextAreaElement;
	} = $props();

	let emojiOpen = $state(false);

	let caret = $state(0);
	/** Where the @ stands whose list I closed with Esc. */
	let closedAt = $state(-1);
	let active = $state(0);
	/** The members were asked for again since this @ was typed. */
	let refreshed = false;
	/** Whoever I chose from the list, the latest first. */
	let chosen = $state<Mention[]>([]);

	const typing = $derived(mentionQuery(text, caret));
	const matches = $derived(typing && typing.start !== closedAt ? matchPeople(people, typing.query) : []);
	const current = $derived(Math.min(active, matches.length - 1));
	// A full name typed by hand counts too; choosing only settles which of two people with one name is meant.
	const mentions = $derived(
		mentionedIn(text, [
			...chosen,
			...(editing?.mentions ?? []),
			...people.map((p) => ({ uid: p.uid, name: p.displayName })),
		]),
	);

	function moveCaret() {
		const at = inputEl?.selectionStart ?? 0;
		if (at !== caret) active = 0;
		caret = at;
		if (!mentionQuery(inputEl?.value ?? '', at)) {
			closedAt = -1;
			refreshed = false;
		} else if (!refreshed) {
			// Somebody may have joined since this page was opened: they can be tagged too.
			refreshed = true;
			void invalidate(SCREEN);
		}
	}

	async function choose({ uid, displayName: name }: MemberSummary) {
		if (!typing) return;
		const before = `${text.slice(0, typing.start)}@${name} `;
		const after = text.slice(caret).replace(/^ /, '');
		// Another person with the same name: the last one chosen is meant.
		chosen = [{ uid, name }, ...chosen.filter((m) => m.name !== name)];
		text = before + after;
		caret = before.length;
		await tick();
		inputEl?.focus();
		inputEl?.setSelectionRange(before.length, before.length);
	}

	/** Keys that belong to the open list of people. */
	function onListKey(e: KeyboardEvent): boolean {
		if (matches.length === 0 || e.isComposing) return false;
		if (e.key === 'ArrowDown') active = (current + 1) % matches.length;
		else if (e.key === 'ArrowUp') active = (current - 1 + matches.length) % matches.length;
		else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') void choose(matches[current]);
		else if (e.key === 'Escape') closedAt = typing?.start ?? -1;
		else return false;
		e.preventDefault();

		return true;
	}

	/** On a phone the keyboard takes the place of the emojis. */
	function onFocus() {
		if (window.matchMedia('(hover: none)').matches) emojiOpen = false;
	}

	function cancelEdit() {
		editing = null;
		text = '';
	}

	function onKeydown(e: KeyboardEvent) {
		if (onListKey(e)) return;
		if (e.key === 'Escape' && editing) {
			e.preventDefault();
			cancelEdit();

			return;
		}
		// Enter sends on a keyboard; on touch devices Enter adds a line, as in WhatsApp.
		const touch = window.matchMedia('(hover: none)').matches;
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch) {
			e.preventDefault();
			(e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
		}
	}
</script>

{#if emojiOpen}
	<div class="composer__emoji">
		<EmojiPanel id="message-emojis" {inputEl} onclose={() => (emojiOpen = false)} />
	</div>
{/if}
{#if matches.length > 0}
	<ul class="composer__people" id="mention-people" role="listbox" aria-label={$t('Mention someone')}>
		{#each matches as person, i (person.uid)}
			<!-- The keyboard chooses from the text box (`onListKey`), which keeps the focus. -->
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li
				id={`mention-${i}`}
				class="composer__person"
				class:composer__person--active={i === current}
				role="option"
				aria-selected={i === current}
				onpointerdown={(e) => e.preventDefault()}
				onclick={() => choose(person)}
			>
				<Avatar name={person.displayName} photoURL={person.photoURL} size={30} />
				<span dir="auto">{person.displayName}</span>
			</li>
		{/each}
	</ul>
{/if}
<div class="composer">
	<div class="composer__field">
		{#if editing}
			<div class="composer__reply composer__edit">
				<span class="composer__reply-body">
					<span class="composer__reply-name">{$t('Editing message')}</span>
					<span class="composer__reply-text">{editing.statement}</span>
				</span>
				<button type="button" onclick={cancelEdit} aria-label={$t('Cancel editing')}>
					<Icon name="close" size={18} />
				</button>
			</div>
			<input type="hidden" name="messageId" value={editing.statementId} />
		{:else if replyTo}
			<div class="composer__reply" style:--quoted={`var(--sender-${senderColour(replyTo.creatorId)})`}>
				<span class="composer__reply-body">
					<span class="composer__reply-name">{replyTo.creator?.displayName}</span>
					<span class="composer__reply-text">{replyTo.statement}</span>
				</span>
				<button type="button" onclick={() => (replyTo = null)} aria-label={$t('Cancel reply')}>
					<Icon name="close" size={18} />
				</button>
			</div>
			<input type="hidden" name="replyTo" value={replyTo.statementId} />
		{/if}
		<input type="hidden" name="mentions" value={JSON.stringify(mentions)} />
		<div class="composer__row">
		<button
			type="button"
			class="composer__emoji-toggle"
			class:composer__emoji-toggle--on={emojiOpen}
			aria-label={$t('Emojis')}
			aria-expanded={emojiOpen}
			aria-controls="message-emojis"
			onclick={() => (emojiOpen = !emojiOpen)}
		>
			<Icon name="smile" size={24} />
		</button>
		<textarea
			bind:this={inputEl}
			bind:value={text}
			name="text"
			rows="1"
			maxlength="4000"
			required
			dir={dirFor(text)}
			placeholder={$t('Message')}
			aria-label={$t('Message')}
			aria-autocomplete="list"
			aria-controls={matches.length > 0 ? 'mention-people' : undefined}
			aria-activedescendant={matches.length > 0 ? `mention-${current}` : undefined}
			onkeydown={onKeydown}
			oninput={moveCaret}
			onkeyup={moveCaret}
			onclick={moveCaret}
			onfocus={onFocus}
		></textarea>
		</div>
	</div>
	<button class="composer__send" disabled={disabled || !text.trim()} aria-label={editing ? $t('Save changes') : $t('Send')}>
		<Icon name={editing ? 'check' : 'send'} size={22} flipInRtl={!editing} filled={!editing} />
	</button>
</div>

<style lang="scss">
	.composer {
		display: flex;
		align-items: flex-end;
		gap: var(--space-sm);
		padding: 6px var(--space-sm) calc(6px + env(safe-area-inset-bottom));
	}
	.composer__field {
		flex: 1;
		min-width: 0;
		border-radius: 24px;
		background: var(--chat-bar);
		box-shadow: var(--bubble-shadow);
		overflow: hidden;

		textarea {
			display: block;
			flex: 1;
			min-width: 0;
			border: none;
			outline: none;
			resize: none;
			background: none;
			font: inherit;
			font-size: 1rem;
			line-height: 1.35;
			color: var(--text-body);
			padding: 12px 0;
			max-height: 8.5rem;
			field-sizing: content;
		}
	}
	.composer__row {
		display: flex;
		align-items: flex-end;
		padding-inline-end: 16px;
	}
	.composer__people {
		margin: 6px var(--space-sm) 0;
		padding: 6px;
		list-style: none;
		max-height: 16rem;
		overflow-y: auto;
		border-radius: 16px;
		background: var(--chat-bar);
		box-shadow: var(--bubble-shadow);
	}
	.composer__person {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: 7px 10px;
		border-radius: 10px;
		color: var(--text-body);
		cursor: pointer;

		&--active,
		&:hover {
			background: color-mix(in srgb, var(--text-body) 8%, transparent);
		}
	}
	.composer__emoji {
		padding: 6px var(--space-sm) 0;
	}
	.composer__emoji-toggle {
		flex: none;
		display: grid;
		place-items: center;
		width: 46px;
		height: 46px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text-muted);
		cursor: pointer;

		&--on {
			color: var(--chat-unread);
		}
		&:focus-visible {
			outline: 2px solid var(--chat-unread);
			outline-offset: -4px;
		}
	}
	.composer__reply {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin: 6px 6px 0;
		padding: 6px 10px;
		border-inline-start: 4px solid var(--quoted);
		border-radius: 8px;
		background: color-mix(in srgb, var(--text-body) 6%, transparent);

		button {
			display: grid;
			place-items: center;
			border: none;
			background: none;
			color: var(--text-muted);
			cursor: pointer;
		}
	}
	.composer__edit {
		--quoted: var(--chat-unread);
	}
	.composer__reply-body {
		flex: 1;
		min-width: 0;
		display: grid;
	}
	.composer__reply-name {
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--quoted);
	}
	.composer__reply-text {
		font-size: 0.85rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.composer__send {
		flex: none;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border: none;
		border-radius: 50%;
		background: var(--chat-unread);
		color: var(--text-inverse);
		cursor: pointer;
		transition: transform 0.15s ease, opacity 0.15s ease;

		&:disabled {
			opacity: 0.5;
			cursor: default;
		}
		&:not(:disabled):active {
			transform: scale(0.94);
		}
	}
</style>
