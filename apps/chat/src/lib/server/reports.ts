/**
 * Members report a message or another member; the group's admins see it and
 * close it. `chatReports` has one document for each reported message or member,
 * however many report it, until an admin closes it. Only the server reads and
 * writes it: Freedi's rules refuse every collection they do not name. Nobody sees a report about
 * themselves, also when they are an admin.
 */
import { error } from '@sveltejs/kit';
import { Collections, NotificationTriggerType, Role, SourceApp, StatementType } from '@freedi/shared-types';
import type { NotificationType, Statement, StatementSubscription } from '@freedi/shared-types';
import { HIDE_REASONS, goneText, mayHide, type HideReason } from '$lib/groups/hidden';
import { fullText } from '$lib/groups/messageText';
import { canManage, isActiveRole, isAdminRole, isGroup, subscriptionIdOf, toMemberSummary } from '$lib/groups/model';
import {
	HID_SUFFIX,
	REMOVED_MEMBER_SUFFIX,
	SUSPENDED_MEMBER_SUFFIX,
	MAX_NOTE_LENGTH,
	infoPath,
	reportNoticeId,
	type AdminAction,
	type ModerationView,
	type ReportKind,
	type ReportView,
} from '$lib/groups/reports';
import { foundPath } from '$lib/groups/search';
import { SUSPEND_FOR, maySuspend, type SuspendFor } from '$lib/groups/suspensions';
import { adminDb } from './firebaseAdmin';
import { getStatement } from './conversation';
import { settingsOf } from './groupPush';
import { rolesOf } from './groups';
import { groupOfMine, messageOfMyGroup } from './groupWrites';
import { withLines } from './messageBody';
import { removalsIn, wasAdmin } from './removals';
import { suspendedIn } from './suspensions';
import type { SessionUser } from './writeActions';

/** Who did what, when and why. Never the text. */
export const LOG = 'chatModerationLog';
const REPORTS = 'chatReports';
/** How many reports each person sent today. */
const COUNTS = 'chatReportCounts';
const MAX_A_DAY = 20;
const MAX_SHOWN = 100;
const MAX_ACTIONS = 10;

interface Report {
	name: string;
	reason: HideReason;
	note: string;
	at: number;
}

interface ReportRecord {
	id: string;
	kind: ReportKind;
	groupId: string;
	messageId: string | null;
	aboutId: string;
	aboutName: string;
	/** By who sent them. */
	reports: Record<string, Report>;
	/** The admins who have a notice about it. */
	told: string[];
	lastAt: number;
}

const reportRef = (id: string) => adminDb.collection(REPORTS).doc(id);
const messageReportId = (messageId: string) => `m_${messageId}`;
const memberReportId = (groupId: string, memberId: string) => `u_${groupId}_${memberId}`;

type About = Pick<ReportRecord, 'id' | 'kind' | 'messageId' | 'aboutId' | 'aboutName'>;

async function aboutMessage(user: SessionUser, groupId: string, messageId: string): Promise<About> {
	const message = await messageOfMyGroup(user, groupId, messageId);
	if (goneText(message)) throw error(409, 'This message is gone');

	return {
		id: messageReportId(messageId),
		kind: 'message',
		messageId,
		aboutId: message.creatorId,
		aboutName: message.creator?.displayName ?? 'Anonymous',
	};
}

async function aboutMember(groupId: string, memberId: string): Promise<About> {
	const ref = adminDb.collection(Collections.statementsSubscribe).doc(subscriptionIdOf(memberId, groupId));
	const sub = (await ref.get()).data() as StatementSubscription | undefined;
	if (!sub || !isActiveRole(sub.role)) throw error(404, 'Not a member');

	return {
		id: memberReportId(groupId, memberId),
		kind: 'member',
		messageId: null,
		aboutId: memberId,
		aboutName: toMemberSummary(sub).displayName,
	};
}

/** Whoever may handle this group's reports: its admins, and the community's. */
async function adminsOf(group: Statement): Promise<string[]> {
	const [here, above] = await Promise.all(
		[group.statementId, group.parentId].map(async (id) => {
			const found = await adminDb
				.collection(Collections.statementsSubscribe)
				.where('statementId', '==', id)
				.where('role', 'in', [Role.admin, Role.creator, Role.banned])
				.get();

			return new Map(found.docs.map((doc) => doc.data() as StatementSubscription).map((sub) => [sub.userId, sub.role]));
		}),
	);

	return [...new Set([...here.keys(), ...above.keys()])].filter((uid) => canManage(here.get(uid), above.get(uid)));
}

/**
 * Reports a message or a member. A second report by the same person changes
 * nothing while the first is open. `heard`: whether an admin other than whoever reports it can handle it.
 */
export async function report(
	user: SessionUser,
	groupId: string,
	target: { kind: ReportKind; id: string },
	reason: HideReason,
	note: string,
): Promise<{ heard: boolean }> {
	const group = await groupOfMine(user, groupId);
	const about =
		target.kind === 'message' ? await aboutMessage(user, groupId, target.id) : await aboutMember(groupId, target.id);
	if (about.aboutId === user.uid) throw error(400, 'You cannot report yourself');

	const told = (await adminsOf(group)).filter((uid) => uid !== about.aboutId && uid !== user.uid);
	const now = Date.now();
	const today = new Date(now).toISOString().slice(0, 10);
	const countRef = adminDb.collection(COUNTS).doc(user.uid);

	const isNew = await adminDb.runTransaction(async (tx) => {
		const before = (await tx.get(reportRef(about.id))).data() as ReportRecord | undefined;
		const count = (await tx.get(countRef)).data() as { day: string; sent: number } | undefined;
		if (before?.reports[user.uid]) return false;
		const sent = count?.day === today ? count.sent : 0;
		if (sent >= MAX_A_DAY) throw error(429, 'Too many reports today');

		const mine: Report = {
			name: user.displayName ?? 'Anonymous',
			reason,
			note: note.trim().slice(0, MAX_NOTE_LENGTH),
			at: now,
		};
		const record: ReportRecord = {
			...about,
			groupId,
			reports: { ...before?.reports, [user.uid]: mine },
			told: [...new Set([...(before?.told ?? []), ...told])],
			// Always later than the one before: an admin who saw that one has not seen this.
			lastAt: Math.max(now, (before?.lastAt ?? 0) + 1),
		};
		tx.set(reportRef(about.id), record);
		tx.set(countRef, { day: today, sent: sent + 1 });

		return true;
	});
	// The report is kept: a notice that fails is logged and undoes nothing.
	if (isNew) await tellAdmins(group, about, reason, told, now).catch(logError('admins not told of a report'));

	return { heard: told.length > 0 };
}

const logError = (what: string) => (e: unknown) =>
	console.error(`[chat] ${what}:`, e instanceof Error ? e.message : e);

/** In the bell: that something was reported and why, but not by whom nor what it says. */
const tellAdmins = (group: Statement, about: About, reason: HideReason, admins: string[], now: number): Promise<void> =>
	putInBell(group, admins, about.id, (uid) => reportNoticeId(uid, about.id, about.kind), reason, now);

const hidNoticeId = (adminId: string, messageId: string) => `${adminId}_${messageId}${HID_SUFFIX}`;

/** The other admins of the group and the community hear that a message was hidden and why. Not its writer. */
export async function tellAdminsHidden(user: SessionUser, group: Statement, message: Statement, reason: HideReason, now: number): Promise<void> {
	const others = (await adminsOf(group)).filter((uid) => uid !== user.uid && uid !== message.creatorId);
	await putInBell(group, others, `h_${message.statementId}`, (uid) => hidNoticeId(uid, message.statementId), reason, now);
}

/** The message is back: the notice that it was hidden is old news. */
export async function forgetHidden(group: Statement, messageId: string): Promise<void> {
	const batch = adminDb.batch();
	for (const uid of await adminsOf(group)) {
		batch.delete(adminDb.collection(Collections.inAppNotifications).doc(hidNoticeId(uid, messageId)));
	}
	await batch.commit();
}

const memberNoticeId = (adminId: string, groupId: string, memberId: string, suffix: string) =>
	`${adminId}_${groupId}_${memberId}${suffix}`;

/** The other admins of the group and the community hear that something was done about a member, and why. */
const tellAdminsOf =
	(suffix: string) =>
	async (user: SessionUser, group: Statement, memberId: string, reason: HideReason, now: number): Promise<void> => {
		const others = (await adminsOf(group)).filter((uid) => uid !== user.uid && uid !== memberId);
		const idFor = (uid: string) => memberNoticeId(uid, group.statementId, memberId, suffix);
		await putInBell(group, others, `s_${group.statementId}_${memberId}`, idFor, reason, now);
	};

/** It was undone: those notices are old news. */
const forgetNoticesOf =
	(suffix: string) =>
	async (group: Statement, memberId: string): Promise<void> => {
		const batch = adminDb.batch();
		for (const uid of await adminsOf(group)) {
			batch.delete(adminDb.collection(Collections.inAppNotifications).doc(memberNoticeId(uid, group.statementId, memberId, suffix)));
		}
		await batch.commit();
	};

export const tellAdminsSuspended = tellAdminsOf(SUSPENDED_MEMBER_SUFFIX);
export const forgetSuspended = forgetNoticesOf(SUSPENDED_MEMBER_SUFFIX);
export const tellAdminsRemoved = tellAdminsOf(REMOVED_MEMBER_SUFFIX);
export const forgetRemoved = forgetNoticesOf(REMOVED_MEMBER_SUFFIX);

/** `about` stands where a message's id does, and is none: hiding a message empties the notices of its id. */
async function putInBell(
	group: Statement,
	admins: string[],
	about: string,
	idFor: (uid: string) => string,
	reason: HideReason,
	now: number,
): Promise<void> {
	if (admins.length === 0) return;
	const settings = await settingsOf(admins);
	const batch = adminDb.batch();
	for (const userId of admins) {
		if (settings.get(userId)?.defaultChannels?.inApp === false) continue;
		const notificationId = idFor(userId);
		const notice: NotificationType = {
			userId,
			// Not the group, whose messages the bell leaves to the group's own count.
			parentId: about,
			parentStatement: group.statement,
			statementType: StatementType.statement,
			text: HIDE_REASONS[reason],
			creatorId: group.statementId,
			creatorName: group.statement,
			creatorImage: null,
			createdAt: now,
			read: false,
			notificationId,
			statementId: about,
			viewedInList: false,
			viewedInContext: false,
			triggerType: NotificationTriggerType.STATEMENT_REPLY,
			sourceApp: SourceApp.CHAT,
			targetPath: infoPath(group.statementId),
		};
		batch.set(adminDb.collection(Collections.inAppNotifications).doc(notificationId), notice);
	}
	await batch.commit();
}

/** The group, once this person is known to be an admin of it or of its community. */
export async function groupIManage(user: SessionUser, groupId: string): Promise<Statement> {
	const group = await getStatement(groupId);
	if (!group || !isGroup(group) || group.hide) throw error(404, 'Group not found');
	const roles = await rolesOf(user.uid, [groupId, group.parentId]);
	if (!canManage(roles.get(groupId), roles.get(group.parentId))) throw error(403, 'Only admins can do this');

	return group;
}

/** The reports of a group and what its admins did, for one of them. Nothing about whoever asks. */
export async function viewModeration(user: SessionUser, groupId: string): Promise<ModerationView> {
	const group = await groupIManage(user, groupId);
	const [reports, actions, suspended, removals, roles] = await Promise.all([
		listReports(user, group),
		listActions(user, groupId),
		suspendedIn([groupId, group.parentId]),
		removalsIn([groupId, group.parentId]),
		rolesOf(user.uid, [group.parentId]),
	]);

	const isCommunityAdmin = isAdminRole(roles.get(group.parentId));

	return {
		reports,
		actions,
		suspended: suspended.map(({ uid, until, reason, placeId }) => ({ uid, until, reason, wide: placeId !== groupId })),
		removed: removals
			.filter((record) => record.uid !== user.uid)
			.sort((a, b) => b.at - a.at)
			.map((record) => {
				const wide = record.placeId !== groupId;
				const { uid, name, reason, at } = record;

				return { uid, name, reason, at, wide, mayUndo: isCommunityAdmin || !(wide || wasAdmin(record)) };
			}),
	};
}

interface LogEntry {
	action: AdminAction['action'];
	reason?: HideReason;
	reasons?: HideReason[];
	/** Of a suspension. */
	length?: SuspendFor;
	messageId: string | null;
	writerId: string;
	/** Missing on older entries. */
	writerName?: string;
	byName: string;
	at: number;
}

/**
 * Newest first. An admin whose own message was hidden is told in the bell that
 * it was, and not by whom: so it is left out here too.
 */
async function listActions(user: SessionUser, groupId: string): Promise<AdminAction[]> {
	// shortcut: reads the group's whole log, since sorting in the query needs an index in Freedi's
	// project. Fine for hundreds of entries; add (groupId, at desc) and a limit when groups have more.
	const found = await adminDb.collection(LOG).where('groupId', '==', groupId).get();
	const entries = found.docs
		.map((doc) => doc.data() as LogEntry)
		.filter((entry) => entry.writerId !== user.uid)
		.sort((a, b) => b.at - a.at)
		.slice(0, MAX_ACTIONS);

	return Promise.all(
		entries.map(async (entry) => {
			const message = entry.messageId ? await getStatement(entry.messageId) : null;

			return {
				action: entry.action,
				byName: entry.byName,
				aboutName: entry.writerName ?? message?.creator?.displayName ?? 'Member',
				reasons: [
					...(entry.reasons ?? (entry.reason ? [entry.reason] : [])).map((reason) => HIDE_REASONS[reason]),
					...(entry.length ? [SUSPEND_FOR[entry.length].words] : []),
				],
				href: message ? placeOf(message, groupId) : null,
				at: entry.at,
			};
		}),
	);
}

const placeOf = (message: Statement, groupId: string): string =>
	foundPath({ groupId, branchOf: message.parentId === groupId ? null : message.parentId, messageId: message.statementId });

/** Newest first, without those about whoever asks. */
async function listReports(user: SessionUser, group: Statement): Promise<ReportView[]> {
	const groupId = group.statementId;
	const found = await adminDb.collection(REPORTS).where('groupId', '==', groupId).get();
	const records = found.docs
		.map((doc) => doc.data() as ReportRecord)
		.filter((record) => record.aboutId !== user.uid)
		.sort((a, b) => b.lastAt - a.lastAt)
		.slice(0, MAX_SHOWN);

	const rolesIn = async (uid: string) => {
		const roles = await rolesOf(uid, [groupId, group.parentId]);

		return { group: roles.get(groupId), community: roles.get(group.parentId) };
	};
	const mine = await rolesIn(user.uid);

	return Promise.all(
		records.map(async (record) => {
			const stored = record.messageId ? await getStatement(record.messageId) : null;
			const message = stored && (await withLines([stored]))[0];
			const reports = Object.values(record.reports).sort((a, b) => a.at - b.at);
			const theirs = await rolesIn(record.aboutId);
			const gone = record.messageId ? (message ? goneText(message) : 'This message was deleted') : null;

			return {
				id: record.id,
				kind: record.kind,
				messageId: record.messageId,
				href: message ? placeOf(message, groupId) : null,
				aboutId: record.aboutId,
				aboutName: record.aboutName,
				text: message && !gone ? fullText(message) : '',
				gone,
				editedSince: !gone && (message?.editedAt ?? 0) > (reports[0]?.at ?? 0),
				mayHide: Boolean(message) && !gone && mayHide(mine, theirs),
				maySuspend: Boolean(theirs.group ?? theirs.community) && ![theirs.group, theirs.community].includes(Role.banned) && maySuspend(mine, theirs),
				reports,
				lastAt: record.lastAt,
			};
		}),
	);
}

/** Closes the reports of one message or member without doing anything. `seenAt`: the newest report the admin saw. */
export async function dismissReports(user: SessionUser, groupId: string, id: string, seenAt: number): Promise<void> {
	await groupIManage(user, groupId);
	const record = (await reportRef(id).get()).data() as ReportRecord | undefined;
	// Not a word about a report on oneself, not even that there is one.
	if (!record || record.groupId !== groupId || record.aboutId === user.uid) throw error(404, 'Report not found');
	await close(id, user, seenAt);
}

/** The message was hidden: whoever reported it has been heard. */
export const closeMessageReports = (messageId: string): Promise<void> => close(messageReportId(messageId));

/** The member was suspended: whoever reported them has been heard. Reports of their messages stay, to be hidden or not. */
export const closeMemberReports = (groupId: string, memberId: string): Promise<void> =>
	close(memberReportId(groupId, memberId));

/** `dismissedBy`: written down here. Hiding a message has its own line in the log. */
async function close(id: string, dismissedBy?: SessionUser, seenAt?: number): Promise<void> {
	const record = await adminDb.runTransaction(async (tx) => {
		const fresh = (await tx.get(reportRef(id))).data() as ReportRecord | undefined;
		if (!fresh) return null;
		if (seenAt !== undefined && fresh.lastAt !== seenAt) throw error(409, 'There is a new report');
		tx.delete(reportRef(id));
		if (dismissedBy) {
			tx.set(adminDb.collection(LOG).doc(), {
				action: 'dismiss',
				reasons: [...new Set(Object.values(fresh.reports).map(({ reason }) => reason))],
				messageId: fresh.messageId,
				writerId: fresh.aboutId,
				writerName: fresh.aboutName,
				groupId: fresh.groupId,
				byUid: dismissedBy.uid,
				byName: dismissedBy.displayName ?? 'Anonymous',
				at: Date.now(),
			});
		}

		return fresh;
	});
	if (!record || record.told.length === 0) return;

	const batch = adminDb.batch();
	for (const uid of record.told) {
		batch.delete(adminDb.collection(Collections.inAppNotifications).doc(reportNoticeId(uid, id, record.kind)));
	}
	await batch.commit().catch(logError('notices of a closed report not removed'));
}
