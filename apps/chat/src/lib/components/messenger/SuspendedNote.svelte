<!--
  Stands in place of the message box while I am suspended: until when, and why.
  Always on the page, as it also notices when that begins or ends.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { untilTime } from '$lib/groups/dates';
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import { suspensionNews, type Suspended } from '$lib/groups/suspensions';
	import { lang, t, tp } from '$lib/i18n';
	import { SCREEN } from '$lib/screens';
	import { notifications } from '$lib/stores/notifications';

	let { suspended, placeIds }: { suspended: Suspended | null; /** The group and its community. */ placeIds: string[] } = $props();

	/** The server's clock may be a little behind mine. */
	const AFTER_MS = 1000;

	const places = $derived(placeIds.join());
	const news = $derived(suspensionNews($notifications, places.split(',')));
	let known = untrack(() => ({ places, news }));
	$effect(() => {
		const before = known;
		known = { places, news };
		if (before.places === places && before.news !== news) void invalidate(SCREEN);
	});

	const until = $derived(suspended?.until);
	$effect(() => {
		if (!until) return;
		const timer = setTimeout(() => void invalidate(SCREEN), Math.max(0, until - Date.now()) + AFTER_MS);

		return () => clearTimeout(timer);
	});
</script>

{#if suspended}
	<div class="suspended" role="status">
		<p><strong>{$tp('You cannot write here until {{time}}', { time: untilTime(suspended.until, $lang) })}</strong></p>
		<p>{$t('Reason')}: {$t(HIDE_REASONS[suspended.reason])}. {$t('You can still read, and delete your own messages.')}</p>
	</div>
{/if}

<style lang="scss">
	.suspended {
		padding: var(--space-sm) var(--space-md);
		background: var(--chat-bar);
		color: var(--text-muted);
		text-align: center;
		font-size: 0.9rem;

		p {
			margin: 0;
		}
		strong {
			color: var(--text-body);
		}
	}
</style>
