<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import { invalidate } from '$app/navigation';
	import { t, tp } from '$lib/i18n';
	import { SCREEN } from '$lib/screens';
	import GroupLevelChoice from '$lib/components/groups/GroupLevelChoice.svelte';
	import GroupIcon from '$lib/components/groups/GroupIcon.svelte';
	import InviteLink from '$lib/components/groups/InviteLink.svelte';
	import JoinRequests from '$lib/components/groups/JoinRequests.svelte';
	import MemberList from '$lib/components/groups/MemberList.svelte';
	import RenameContainer from '$lib/components/groups/RenameContainer.svelte';
	import Reports from '$lib/components/groups/Reports.svelte';
	import AppBar from '$lib/components/messenger/AppBar.svelte';
	import ListRow from '$lib/components/messenger/ListRow.svelte';
	import ReportDialog from '$lib/components/messenger/ReportDialog.svelte';
	import RowButton from '$lib/components/messenger/RowButton.svelte';
	import SuspendDialog from '$lib/components/messenger/SuspendDialog.svelte';
	import RemoveDialog, { type RemoveTarget } from '$lib/components/messenger/RemoveDialog.svelte';
	import RemovedMembers from '$lib/components/groups/RemovedMembers.svelte';
	import type { RemovedMember } from '$lib/groups/removals';
	import { isAdminRole, type MemberSummary } from '$lib/groups/model';
	import { Role } from '@freedi/shared-types';
	import type { ReportTarget } from '$lib/groups/reports';
	import { maySuspend, type SuspendedMember } from '$lib/groups/suspensions';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let reporting = $state<ReportTarget | null>(null);
	/** Changes when I did something that the admins' lists show. */
	let done = $state(0);
	/** For admins: who is suspended here, or in the whole community. */
	let suspendedNow = $state<SuspendedMember[]>([]);
	let suspending = $state<{ uid: string; name: string; now?: SuspendedMember } | null>(null);
	/** For admins: who was removed from here, or from the whole community. */
	let removedNow = $state<RemovedMember[]>([]);
	let removing = $state<RemoveTarget | null>(null);
	const isCommunityAdmin = $derived(isAdminRole(data.communityRole));
	const suspensionOf = (uid: string) => suspendedNow.filter((s) => s.uid === uid).sort((a, b) => b.until - a.until)[0];
	const askSuspend = (uid: string, name: string) => (suspending = { uid, name, now: suspensionOf(uid) });
	const communityAdmins = $derived(new Set(data.communityAdmins));
	/** A community's admin is told of no others here: the server refuses those. */
	const canSuspend = (member: MemberSummary) =>
		member.uid !== data.uid &&
		maySuspend({ group: data.role, community: data.communityRole }, {
			group: member.role,
			community: communityAdmins.has(member.uid) ? Role.admin : null,
		});

	const groupName = $derived(data.isAnnouncements ? $t('Announcements') : data.group.statement);
	const isMember = $derived(
		data.role === 'admin' || data.role === 'member' || data.role === 'statement-creator',
	);
	const memberCount = $derived(
		data.members.length === 1
			? $t('1 member')
			: $tp('{{count}} members', { count: data.members.length }),
	);
</script>

<svelte:head>
	<title>{groupName}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppBar title={$t('Group info')} backHref={`/g/${data.group.statementId}`} />

<main class="info">
	<header class="info__hero">
		<GroupIcon name={data.group.statement} announcements={data.isAnnouncements} size={112} />
		<h2>{groupName}</h2>
		<p>{$t('Group')} · {memberCount}</p>
	</header>

	{#if form && 'error' in form && form.error}<p class="info__error" role="alert">{form.error}</p>{/if}

	{#if data.group.description}
		<section class="info__card"><p class="info__description" dir="auto">{data.group.description}</p></section>
	{/if}

	<section class="info__card">
		<ListRow href={`/c/${data.community.statementId}`} title={data.community.statement} subtitle={$t('Community')}>
			{#snippet leading()}<GroupIcon name={data.community.statement} community size={44} />{/snippet}
		</ListRow>
		{#if (isMember || data.isAdmin) && !data.isAnnouncements && !data.suspended}<InviteLink statementId={data.group.statementId} name={data.group.statement} />{/if}
		{#if data.isAdmin && !data.isAnnouncements}<RenameContainer name={data.group.statement} />{/if}
	</section>

	{#if isMember}
		<section class="info__card"><GroupLevelChoice groupId={data.group.statementId} /></section>
	{/if}

	{#if data.isAdmin && data.waiting.length > 0}
		<section class="info__card info__card--padded"><JoinRequests waiting={data.waiting} /></section>
	{/if}

	{#if data.isAdmin}
		{#key data.group.statementId}
			<section class="info__card info__card--padded"><Reports groupId={data.group.statementId} {done} bind:suspended={suspendedNow} bind:removed={removedNow} onsuspend={askSuspend} /></section>
		{/key}
	{/if}

	<section class="info__card">
		<MemberList
			members={data.members}
			title={memberCount}
			uid={data.uid}
			creatorId={data.group.creatorId}
			canManage={data.isAdmin && !data.isAnnouncements}
			community={data.isAnnouncements}
			suspensionOf={data.isAdmin ? suspensionOf : undefined}
			onsuspend={(member) => askSuspend(member.uid, member.displayName)}
			{canSuspend}
			onremove={data.isAnnouncements && !isCommunityAdmin
				? undefined
				: (member) => (removing = { uid: member.uid, name: member.displayName })}
			onreport={data.canReact || data.suspended ? (member) => (reporting = { kind: 'member', id: member.uid, name: member.displayName }) : undefined}
		/>
	</section>

	{#if data.isAdmin && removedNow.length > 0}
		<section class="info__card info__card--padded">
			<RemovedMembers members={removedNow} onundo={(member) => (removing = { uid: member.uid, name: member.name, undo: member })} />
		</section>
	{/if}

	{#if isMember && !data.isAnnouncements}
		<section class="info__card">
			<form method="POST" action="?/leave">
				<RowButton icon="exit" label={$t('Exit group')} danger submit />
			</form>
		</section>
	{/if}
</main>

<ReportDialog bind:target={reporting} onsent={() => done++} />
<SuspendDialog
	bind:target={suspending}
	mayWide={isCommunityAdmin}
	ondone={() => done++}
/>
<RemoveDialog
	bind:target={removing}
	mayWide={isCommunityAdmin}
	wideOnly={data.isAnnouncements}
	ondone={() => {
		done++;
		void invalidate(SCREEN);
	}}
/>

<style lang="scss">
	.info {
		flex: 1;
		display: grid;
		align-content: start;
		gap: var(--space-sm);
		background: var(--chat-wallpaper);
		padding-bottom: var(--space-xl);
	}
	.info__hero,
	.info__card {
		background: var(--chat-bar);
	}
	.info__hero {
		display: grid;
		justify-items: center;
		gap: var(--space-xs);
		padding: var(--space-lg) var(--space-md);
		text-align: center;

		h2 {
			margin: var(--space-sm) 0 0;
			font-size: 1.4rem;
		}
		p {
			margin: 0;
			color: var(--text-muted);
		}
	}
	.info__card--padded {
		padding: 0 var(--space-md);
	}
	.info__description {
		margin: 0;
		padding: var(--space-md);
		white-space: pre-wrap;
	}
	.info__error {
		margin: 0;
		padding: var(--space-sm) var(--space-md);
		color: var(--critique);
		background: var(--chat-bar);
	}
</style>
