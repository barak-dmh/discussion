<!--
  Beside the message box while slow mode is on: the time between messages, and
  the countdown after I sent one. Always on the page, as it also keeps the
  countdown running and tells a screen reader when a wait starts and ends.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { countdown, howLong } from '$lib/groups/slowMode';
	import type { SlowModeWait } from '$lib/groups/slowModeWait.svelte';
	import { lang, t, tp } from '$lib/i18n';

	let {
		seconds,
		exempt,
		wait,
	}: {
		/** The group's slow mode, 0 when it is off. */
		seconds: number;
		/** I am an admin: I see that it is on, but do not wait. */
		exempt: boolean;
		wait: SlowModeWait;
	} = $props();

	const TICK_MS = 250;

	// The clock stands still while nobody waits: bring it up to date before a new setting counts.
	$effect.pre(() => {
		void seconds;
		untrack(() => wait.tick());
	});

	const waiting = $derived(wait.left > 0);
	let said = $state('');
	let wasWaiting = false;
	$effect(() => {
		if (waiting && !wasWaiting) said = 'Slow mode: wait before your next message.';
		else if (!waiting && wasWaiting) said = 'You can send a message again.';
		wasWaiting = waiting;
		if (!waiting) return;
		const timer = setInterval(() => wait.tick(), TICK_MS);

		return () => clearInterval(timer);
	});
</script>

{#if seconds > 0}
	<p class="slow-mode">
		{#if waiting}
			{$tp('Slow mode: you can send again in {{time}}', { time: countdown(wait.left) })}
		{:else}
			{$tp('Slow mode: one message every {{time}}', { time: howLong(seconds, $lang, $t) })}
			{#if exempt}· {$t('Admins do not wait')}{/if}
		{/if}
	</p>
{/if}
<!-- Not the countdown itself: that would be read out every second. -->
<p class="visually-hidden" role="status">{said ? $t(said) : ''}</p>

<style lang="scss">
	.slow-mode {
		margin: 0;
		padding: 6px var(--space-md) 0;
		text-align: center;
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
</style>
