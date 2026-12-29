<!-- Stands in place of the Join button when an admin removed me: from where, and why. -->
<script lang="ts">
	import { HIDE_REASONS } from '$lib/groups/hidden';
	import type { Removed } from '$lib/groups/removals';
	import { t } from '$lib/i18n';

	let { removed }: { removed: Removed } = $props();
</script>

<div role="status">
	<p>
		<strong>{removed.wide ? $t('An admin removed you from this community.') : $t('An admin removed you from this group.')}</strong>
	</p>
	{#if removed.reason}<p>{$t('Reason')}: {$t(HIDE_REASONS[removed.reason])}</p>{/if}
</div>
