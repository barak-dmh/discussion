<!-- The pictures and files a message links to: a picture is shown, a file gets a card with its name and site. -->
<script lang="ts">
	import { t } from '$lib/i18n';
	import { attachmentsIn, type Attachment, type FileKind } from '$lib/chat/attachments';

	let { text }: { text: string } = $props();

	const SYMBOL: Record<FileKind, string> = {
		pdf: '📄',
		doc: '📝',
		sheet: '📊',
		slides: '📽️',
		drive: '📁',
		archive: '🗜️',
		audio: '🎵',
		video: '🎬',
		image: '🖼️',
	};

	const items = $derived(attachmentsIn(text));
	/** Pictures that did not load are shown as a card instead. */
	let broken = $state<string[]>([]);

	function asCard(item: Attachment): Extract<Attachment, { type: 'file' }> {
		if (item.type === 'file') return item;
		const url = new URL(item.url);
		const name = url.pathname.split('/').filter(Boolean).pop() ?? url.hostname;

		return { type: 'file', url: item.url, kind: 'image', name, site: url.hostname.replace(/^www\./, '') };
	}
</script>

{#if items.length > 0}
	<div class="attachments">
		{#each items as item (item.url)}
			{#if item.type === 'image' && !broken.includes(item.url)}
				<a class="picture" href={item.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={$t('Open picture')}>
					<img
						src={item.url}
						alt=""
						loading="lazy"
						decoding="async"
						referrerpolicy="no-referrer"
						onerror={() => (broken = [...broken, item.url])}
					/>
				</a>
			{:else}
				{@const card = asCard(item)}
				<a class="file" href={card.url} target="_blank" rel="noopener noreferrer nofollow">
					<span class="file__symbol" aria-hidden="true">{SYMBOL[card.kind]}</span>
					<span class="file__text">
						<span class="file__name" dir="auto">{card.name}</span>
						<span class="file__site">{card.site}</span>
					</span>
				</a>
			{/if}
		{/each}
	</div>
{/if}

<style lang="scss">
	.attachments {
		display: grid;
		gap: 6px;
		margin-bottom: 6px;
	}
	.picture {
		display: block;
		// A fixed width, so a picture under a short message is not tiny.
		width: 300px;
		max-width: 100%;
		border-radius: 10px;
		overflow: hidden;
		background: color-mix(in srgb, var(--text-body) 6%, transparent);

		img {
			display: block;
			width: 100%;
			max-height: 320px;
			object-fit: cover;
		}
		&:focus-visible {
			outline: 2px solid var(--msg-link);
			outline-offset: 2px;
		}
	}
	.file {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: min(240px, 100%);
		padding: 8px 10px;
		border-radius: 10px;
		background: color-mix(in srgb, var(--text-body) 6%, transparent);
		color: var(--text-body);
		text-decoration: none;

		&:hover {
			background: color-mix(in srgb, var(--text-body) 10%, transparent);
			color: var(--text-body);
		}
		&:focus-visible {
			outline: 2px solid var(--msg-link);
			outline-offset: 2px;
		}
	}
	.file__symbol {
		flex: none;
		font-size: 1.6rem;
		line-height: 1;
	}
	.file__text {
		display: grid;
		min-width: 0;
	}
	.file__name {
		font-weight: 600;
		font-size: 0.9rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.file__site {
		// The site reads left to right, also in Hebrew.
		direction: ltr;
		unicode-bidi: isolate;
		text-align: start;
		font-size: 0.75rem;
		color: var(--text-muted);
	}
</style>
