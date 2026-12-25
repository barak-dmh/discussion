<!-- A message's words, with the web addresses in them as links and the tagged names marked. No `@html`: the text stays text. -->
<script lang="ts">
	import { page } from '$app/state';
	import { linksIn } from '$lib/chat/links';
	import { splitMentions, type Mention } from '$lib/groups/mentions';

	let { text, mentions = [] }: { text: string; mentions?: Mention[] } = $props();

	const names = $derived(mentions.map((m) => m.name));

	/** A link to this app opens here; every other site in a new tab. */
	const isHere = (url: string) => new URL(url).origin === page.url.origin;
</script>

<!-- One line on purpose: the bubble shows every space and line break. -->
{#each linksIn(text) as part, i (i)}{#if part.type === 'link'}<a class="link" href={part.url} target={isHere(part.url) ? undefined : '_blank'} rel="noopener noreferrer nofollow">{part.label}</a>{:else}{#each splitMentions(part.text, names) as piece, j (j)}{#if piece.tagged}<span class="tag">{piece.text}</span>{:else}{piece.text}{/if}{/each}{/if}{/each}

<style lang="scss">
	.tag {
		unicode-bidi: isolate;
		color: var(--msg-link);
		font-weight: 600;
	}
	.link {
		// An address reads left to right, also in the middle of Hebrew. In CSS and not
		// `dir`, so that `dir="auto"` on the message still counts its letters.
		direction: ltr;
		unicode-bidi: isolate;
		color: var(--msg-link);
		text-decoration: underline;
		text-underline-offset: 2px;

		&:focus-visible {
			outline: 2px solid var(--msg-link);
			outline-offset: 2px;
			border-radius: 2px;
		}
	}
</style>
