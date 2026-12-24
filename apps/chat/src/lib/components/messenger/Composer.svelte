<script lang="ts">
	import type { Statement } from '@freedi/shared-types';
	import { t } from '$lib/i18n';
	import { dirFor } from '$lib/chat/direction';
	import { senderColour } from '$lib/groups/conversation';
	import EmojiPanel from '$lib/components/EmojiPanel.svelte';
	import Icon from './Icon.svelte';

	let {
		text = $bindable(''),
		replyTo = $bindable(null),
		editing = $bindable(null),
		disabled = false,
		inputEl = $bindable(),
	}: {
		text?: string;
		replyTo?: Statement | null;
		/** My own message whose text is in the box: Save changes it instead of sending a new one. */
		editing?: Statement | null;
		disabled?: boolean;
		inputEl?: HTMLTextAreaElement;
	} = $props();

	let emojiOpen = $state(false);

	/** On a phone the keyboard takes the place of the emojis. */
	function onFocus() {
		if (window.matchMedia('(hover: none)').matches) emojiOpen = false;
	}

	function cancelEdit() {
		editing = null;
		text = '';
	}

	function onKeydown(e: KeyboardEvent) {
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
			onkeydown={onKeydown}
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
