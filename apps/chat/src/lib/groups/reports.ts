/** What a group's admins see: reports of a message or of a member, and what admins did. The server keeps both (`server/reports.ts`). */
import type { NotificationType } from '@freedi/shared-types';
import type { HideReason } from './hidden';
import type { RemovedMember } from './removals';
import type { SuspendedMember } from './suspensions';

export const MAX_NOTE_LENGTH = 300;

export type ReportKind = 'message' | 'member';

/** What a person is about to report. */
export interface ReportTarget {
	kind: ReportKind;
	/** Of the message, or of the member. */
	id: string;
	name?: string;
}

/** One message or member with open reports, as an admin sees it. */
export interface ReportView {
	id: string;
	kind: ReportKind;
	messageId: string | null;
	/** Where the message is. */
	href: string | null;
	/** Who wrote the message, or the member. */
	aboutId: string;
	aboutName: string;
	/** What the message says now. */
	text: string;
	/** Why there is no text (a translation key). */
	gone: string | null;
	/** The writer changed it after the first report. */
	editedSince: boolean;
	mayHide: boolean;
	maySuspend: boolean;
	reports: { name: string; reason: HideReason; note: string; at: number }[];
	/** When the newest one came: closing says which ones were seen. */
	lastAt: number;
}

/** One line of what admins did in a group. Never the text of a message. */
export interface AdminAction {
	action: 'hide' | 'restore' | 'dismiss' | 'suspend' | 'unsuspend' | 'remove' | 'undoRemove';
	byName: string;
	/** Who wrote the message, or the member. */
	aboutName: string;
	/** Why, and for how long (translation keys). */
	reasons: string[];
	/** The message, when there is one. */
	href: string | null;
	at: number;
}

export interface ModerationView {
	reports: ReportView[];
	actions: AdminAction[];
	suspended: SuspendedMember[];
	removed: RemovedMember[];
}

/** A line of the record, with `{{admin}}` and `{{name}}` (translation keys). */
export const ACTION_WORDS: Record<AdminAction['action'], string> = {
	hide: '{{admin}} hid a message by {{name}}',
	restore: '{{admin}} brought back a message by {{name}}',
	dismiss: '{{admin}} closed a report about {{name}}',
	suspend: '{{admin}} suspended {{name}}',
	unsuspend: '{{admin}} ended the suspension of {{name}}',
	remove: '{{admin}} removed {{name}}',
	undoRemove: '{{admin}} undid the removal of {{name}}',
};

export const REPORT_SUFFIX = { message: '_reported', member: '_reportedMember' } as const;
/** The notice that tells the other admins that one of them hid a message. */
export const HID_SUFFIX = '_hidByAdmin';
/** The same, when one of them suspended a member. */
export const SUSPENDED_MEMBER_SUFFIX = '_suspendedMember';
/** The notice to the suspended person. Here and not in `suspensions.ts`, which needs `hidden.ts`, which needs this. */
export const SUSPENDED_SUFFIX = '_suspended';
/** The same two, when a member is removed for good. */
export const REMOVED_MEMBER_SUFFIX = '_removedMember';
export const REMOVED_SUFFIX = '_removed';
const ADMIN_SUFFIXES = [...Object.values(REPORT_SUFFIX), HID_SUFFIX, SUSPENDED_MEMBER_SUFFIX, REMOVED_MEMBER_SUFFIX];

/** An admin's notice about a reported message or member. One, however many report it. */
export function reportNoticeId(adminId: string, reportId: string, kind: ReportKind): string {
	return `${adminId}_${reportId}${REPORT_SUFFIX[kind]}`;
}

export const infoPath = (groupId: string) => `/g/${groupId}/info`;

/** Changes whenever my notices as an admin of this group do: a report came, or another admin did something. */
export function reportNews(notices: NotificationType[], groupId: string): string {
	return notices
		.filter((n) => n.targetPath === infoPath(groupId) && ADMIN_SUFFIXES.some((end) => n.notificationId.endsWith(end)))
		.map((n) => `${n.notificationId}@${n.createdAt}`)
		.sort()
		.join();
}
