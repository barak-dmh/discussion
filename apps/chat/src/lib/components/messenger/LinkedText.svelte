<!-- A message's words, with the web addresses in them as links. No `@html`: the text stays text. -->
<script lang="ts">
	import { page } from '$app/state';
	import { linksIn } from '$lib/chat/links';

	let { text }: { text: string } = $props();

	/** A link to this app opens here; every other site in a new tab. */
	const isHere = (url: string) => new URL(url).origin === page.url.origin;
</script>

<!-- One line on purpose: the bubble shows every space and line break. -->
{#each linksIn(text) as part, i (i)}{#if part.type === 'link'}<a class="link" href={part.url} target={isHere(part.url) ? undefined : '_blank'} rel="noopener noreferrer nofollow">{part.label}</a>{:else}{part.text}{/if}{/each}

<style lang="scss">
	.link {
		// An address reads left to right, also in the middle of Hebrew. In CSS and not
		// `dir`, so that `dir="auto"` on the message still counts its letters.
		direction: ltr;
		unicode-bidi: isolate;
		color: var(--chat-unread);
		text-decoration: underline;
		text-underline-offset: 2px;

		&:focus-visible {
			outline: 2px solid var(--chat-unread);
			outline-offset: 2px;
			border-radius: 2px;
		}
	}
</style>
