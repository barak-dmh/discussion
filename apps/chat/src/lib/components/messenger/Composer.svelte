<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { invalidate } from '$app/navigation';
	import type { Statement } from '@freedi/shared-types';
	import { t } from '$lib/i18n';
	import { dirFor } from '$lib/chat/direction';
	import { fitHeight } from '$lib/chat/fitHeight';
	import { isHttpUrl } from '$lib/chat/links';
	import { linkLine } from '$lib/chat/attachments';
	import { senderColour } from '$lib/groups/conversation';
	import { SCREEN } from '$lib/screens';
	import { matchPeople, mentionQuery } from '$lib/groups/mentions';
	import { MentionPicks } from '$lib/groups/mentionPicks.svelte';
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
		waiting = false,
		inputEl = $bindable(),
	}: {
		text?: string;
		replyTo?: Statement | null;
		/** My own message whose text is in the box: Save changes it instead of sending a new one. */
		editing?: Statement | null;
		/** Whom I can tag with @. */
		people?: MemberSummary[];
		disabled?: boolean;
		/** Slow mode: I may write and save an edit, but not send a new message yet. */
		waiting?: boolean;
		inputEl?: HTMLTextAreaElement;
	} = $props();

	let emojiOpen = $state(false);

	// The 📎 window: an address, and optionally what it is.
	let linkOpen = $state(false);
	let linkAddress = $state('');
	let linkTitle = $state('');
	let linkWrong = $state(false);
	let linkInput = $state<HTMLInputElement>();

	async function openLink() {
		linkOpen = !linkOpen;
		linkWrong = false;
		if (!linkOpen) return;
		emojiOpen = false;
		await tick();
		linkInput?.focus();
	}

	function closeLink() {
		linkOpen = false;
		linkAddress = '';
		linkTitle = '';
		linkWrong = false;
		inputEl?.focus();
	}

	/** Puts the link at the end of the message, on a line of its own. */
	function addLink() {
		const typed = linkAddress.trim();
		const address = /^www\./i.test(typed) ? `https://${typed}` : typed;
		if (!isHttpUrl(address)) {
			linkWrong = true;
			linkInput?.focus();

			return;
		}
		const line = linkLine(address, linkTitle);
		onTyped(text.trim() ? `${text.trimEnd()}\n${line}` : line);
		closeLink();
	}

	/** Enter in the window adds the link; it must not send the message. */
	function onLinkKey(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.isComposing) {
			e.preventDefault();
			addLink();
		} else if (e.key === 'Escape') {
			e.preventDefault();
			closeLink();
		}
	}

	let caret = $state(0);
	/** Where the @ stands whose list I closed with Esc. */
	let closedAt = $state(-1);
	let active = $state(0);
	/** The members were asked for again since this @ was typed. */
	let refreshed = false;
	const picks = new MentionPicks();

	const typing = $derived(mentionQuery(text, caret));
	const matches = $derived(typing && typing.start !== closedAt ? matchPeople(people, typing.query) : []);
	const current = $derived(Math.min(active, matches.length - 1));
	// A full name typed by hand counts too; choosing only settles which of two people with one name is meant.
	const mentions = $derived(
		picks.taggedIn(
			text,
			people.map((p) => ({ uid: p.uid, name: p.displayName })),
			editing?.mentions,
		),
	);

	// The page changed the text (sent, or an edit started): where the caret was says nothing about it.
	$effect(() => {
		const now = text;
		untrack(() => {
			if (!picks.replacedBy(now, editing !== null)) return;
			caret = 0;
			closedAt = -1;
			refreshed = false;
		});
	});

	// Typed, sent, or put there by an edit: older browsers need help to show every line.
	$effect(() => {
		void text;
		if (inputEl) fitHeight(inputEl);
	});

	/** Noted together with the new text: a moment later it would look like a change by the page. */
	function onTyped(value: string) {
		picks.typed(value);
		text = value;
	}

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
		text = before + after;
		picks.choose({ uid, name }, text);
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
			// Submitting from here does not ask the button.
			if (waiting && !editing) return;
			(e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
		}
	}
</script>

<svelte:window onresize={() => inputEl && fitHeight(inputEl)} />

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
		{#if linkOpen}
			<!-- No `name` on these fields: they belong to the window, not to the message. -->
			<div class="composer__link" id="add-link" role="group" aria-label={$t('Add a link')}>
				<input
					bind:this={linkInput}
					bind:value={linkAddress}
					type="url"
					inputmode="url"
					dir="ltr"
					placeholder={$t('Paste a link to a file, picture or page')}
					aria-label={$t('Link')}
					aria-invalid={linkWrong}
					onkeydown={onLinkKey}
					oninput={() => (linkWrong = false)}
				/>
				<input
					bind:value={linkTitle}
					type="text"
					dir="auto"
					maxlength="120"
					placeholder={$t('What is it? (optional)')}
					aria-label={$t('What is it? (optional)')}
					onkeydown={onLinkKey}
				/>
				{#if linkWrong}
					<span class="composer__link-wrong" role="alert">{$t('This is not a web address. It should start with https://')}</span>
				{/if}
				<span class="composer__link-actions">
					<button type="button" class="composer__link-cancel" onclick={closeLink}>{$t('Cancel')}</button>
					<button type="button" class="composer__link-add" onclick={addLink}>{$t('Add')}</button>
				</span>
			</div>
		{/if}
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
		<button
			type="button"
			class="composer__emoji-toggle composer__attach"
			class:composer__emoji-toggle--on={linkOpen}
			aria-label={$t('Add a link')}
			title={$t('Add a link')}
			aria-expanded={linkOpen}
			aria-controls="add-link"
			onclick={openLink}
		>
			<Icon name="paperclip" size={22} />
		</button>
		<textarea
			bind:this={inputEl}
			bind:value={() => text, onTyped}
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
	<button class="composer__send" disabled={disabled || (waiting && !editing) || !text.trim()} aria-label={editing ? $t('Save changes') : $t('Send')}>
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
	.composer__attach {
		width: 36px;
		margin-inline-start: -8px;
	}
	.composer__link {
		display: grid;
		gap: 6px;
		margin: 6px 6px 0;
		padding: 8px;
		border-radius: 16px;
		background: color-mix(in srgb, var(--text-body) 6%, transparent);

		input {
			width: 100%;
			padding: 8px 12px;
			border: 1px solid var(--border);
			border-radius: 10px;
			background: var(--chat-bar);
			color: var(--text-body);
			font: inherit;
			font-size: 0.95rem;

			&[aria-invalid='true'] {
				border-color: var(--critique);
			}
			&:focus-visible {
				outline: 2px solid var(--chat-unread);
				outline-offset: -1px;
			}
		}
	}
	.composer__link-wrong {
		font-size: 0.8rem;
		color: var(--critique);
	}
	.composer__link-actions {
		display: flex;
		justify-content: flex-end;
		gap: 6px;

		button {
			padding: 6px 14px;
			border: none;
			border-radius: var(--radius-pill);
			font: inherit;
			font-size: 0.9rem;
			font-weight: 600;
			cursor: pointer;
		}
	}
	.composer__link-cancel {
		background: none;
		color: var(--text-muted);
	}
	.composer__link-add {
		background: var(--chat-unread);
		color: var(--text-inverse);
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
		unicode-bidi: plaintext;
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
