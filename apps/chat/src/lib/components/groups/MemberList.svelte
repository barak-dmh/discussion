<!--
  The members of a group or community. An admin taps a member to make them an
  admin or to undo that, through the page's `?/setAdmin`. A member may report
  another one, and an admin suspend one for a while or remove them.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { untilTime } from '$lib/groups/dates';
	import type { Suspended } from '$lib/groups/suspensions';
	import { lang, t, tp } from '$lib/i18n';
	import { isAdminRole, type MemberSummary } from '$lib/groups/model';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/messenger/Icon.svelte';
	import ListRow from '$lib/components/messenger/ListRow.svelte';

	let {
		members,
		title,
		uid,
		creatorId,
		canManage = false,
		community = false,
		onreport,
		suspensionOf,
		canSuspend,
		onsuspend,
		onremove,
	}: {
		members: MemberSummary[];
		title: string;
		uid: string;
		creatorId: string;
		canManage?: boolean;
		community?: boolean;
		/** Asks to report a member to the admins. Missing where that is not possible. */
		onreport?: (member: MemberSummary) => void;
		/** For admins: whether a member is suspended now. */
		suspensionOf?: (uid: string) => Suspended | undefined;
		/** Whether I may suspend or remove a member. */
		canSuspend?: (member: MemberSummary) => boolean;
		/** Asks to suspend a member, or to end it. */
		onsuspend?: (member: MemberSummary) => void;
		/** Asks to remove a member for good. */
		onremove?: (member: MemberSummary) => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let chosen = $state<MemberSummary | null>(null);
	let busy = $state(false);
	let error = $state('');

	const chosenIsAdmin = $derived(isAdminRole(chosen?.role));
	const adminLabel = $derived(community ? $t('Community admin') : $t('Group admin'));
	const makeLabel = $derived(community ? $t('Make community admin') : $t('Make group admin'));

	/** Nobody changes their own role, and the creator always stays an admin. */
	const canChange = (member: MemberSummary) =>
		canManage && member.uid !== uid && !(member.uid === creatorId && isAdminRole(member.role));

	function choose(member: MemberSummary) {
		chosen = member;
		error = '';
		dialog?.showModal();
	}
</script>

<h3 class="members__title">{title}</h3>
<ul class="members">
	{#each members as member (member.uid)}
		{@const suspended = suspensionOf?.(member.uid)}
		<li>
			<ListRow
				title={member.uid === uid ? $t('You') : member.displayName}
				subtitle={suspended ? $tp('Suspended until {{time}}', { time: untilTime(suspended.until, $lang) }) : undefined}
				onclick={canChange(member) || (onreport && member.uid !== uid) ? () => choose(member) : undefined}
			>
				{#snippet leading()}<Avatar name={member.displayName} photoURL={member.photoURL} size={44} />{/snippet}
				{#snippet trailing()}
					{#if isAdminRole(member.role)}<span class="members__admin">{adminLabel}</span>{/if}
				{/snippet}
			</ListRow>
		</li>
	{/each}
</ul>

<dialog bind:this={dialog} class="dialog" aria-labelledby="member-title">
	{#if chosen}
		<form
			method="POST"
			action="?/setAdmin"
			use:enhance={() => {
				busy = true;
				error = '';

				return async ({ result, update }) => {
					busy = false;
					if (result.type !== 'success') {
						error = $t('The change was not saved. Try again.');
						return;
					}
					dialog?.close();
					await update();
				};
			}}
		>
			<input type="hidden" name="memberId" value={chosen.uid} />
			<input type="hidden" name="admin" value={chosenIsAdmin ? 'false' : 'true'} />
			<h2 id="member-title" dir="auto">{chosen.displayName}</h2>
			{#if onsuspend && canSuspend?.(chosen)}
				<button
					type="button"
					class="members__report"
					onclick={() => {
						dialog?.close();
						if (chosen) onsuspend(chosen);
					}}
					><Icon name="clock" size={20} />{suspensionOf?.(chosen.uid)
						? $t('End the suspension')
						: $t('Suspend this member')}</button
				>
			{/if}
			{#if onremove && canSuspend?.(chosen)}
				<button
					type="button"
					class="members__report"
					onclick={() => {
						dialog?.close();
						if (chosen) onremove(chosen);
					}}><Icon name="exit" size={20} />{$t('Remove this member')}</button
				>
			{/if}
			{#if onreport}
				<button
					type="button"
					class="members__report"
					onclick={() => {
						dialog?.close();
						if (chosen) onreport(chosen);
					}}><Icon name="flag" size={20} />{$t('Report this member')}</button
				>
			{/if}
			{#if error}<p class="dialog__error" role="alert">{error}</p>{/if}
			<div class="dialog__buttons">
				<button type="button" onclick={() => dialog?.close()}>{$t('Cancel')}</button>
				{#if canChange(chosen)}
					<button class:dialog__danger={chosenIsAdmin} disabled={busy}>
						{chosenIsAdmin ? $t('Dismiss as admin') : makeLabel}
					</button>
				{/if}
			</div>
		</form>
	{/if}
</dialog>

<style lang="scss">
	@use '../../../styles/mixins' as *;

	.members__title {
		margin: 0;
		padding: var(--space-md) var(--space-md) var(--space-xs);
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--text-muted);
	}
	.members {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.members__admin {
		flex: none;
		padding: 2px 8px;
		border-radius: 6px;
		background: color-mix(in srgb, var(--chat-unread) 16%, transparent);
		color: var(--chat-unread);
		font-size: 0.72rem;
		font-weight: 600;
	}
	.members__report {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		min-height: 44px;
		margin-bottom: var(--space-sm);
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		color: var(--critique);
		cursor: pointer;
	}
	.dialog {
		@include small-dialog;
	}
	.dialog .dialog__buttons .dialog__danger {
		color: var(--critique);
	}
</style>
