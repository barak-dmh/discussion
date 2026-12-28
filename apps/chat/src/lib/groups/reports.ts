/** What a group's admins see: reports of a message or of a member, and what admins did. The server keeps both (`server/reports.ts`). */
import type { NotificationType } from '@freedi/shared-types';
import type { HideReason } from './hidden';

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
	aboutName: string;
	/** What the message says now. */
	text: string;
	/** Why there is no text (a translation key). */
	gone: string | null;
	/** The writer changed it after the first report. */
	editedSince: boolean;
	mayHide: boolean;
	reports: { name: string; reason: HideReason; note: string; at: number }[];
	/** When the newest one came: closing says which ones were seen. */
	lastAt: number;
}

/** One line of what admins did in a group. Never the text of a message. */
export interface AdminAction {
	action: 'hide' | 'restore' | 'dismiss';
	byName: string;
	/** Who wrote the message, or the member. */
	aboutName: string;
	/** Translation keys. */
	reasons: string[];
	/** The message, when there is one. */
	href: string | null;
	at: number;
}

export interface ModerationView {
	reports: ReportView[];
	actions: AdminAction[];
}

/** A line of the record, with `{{admin}}` and `{{name}}` (translation keys). */
export const ACTION_WORDS: Record<AdminAction['action'], string> = {
	hide: '{{admin}} hid a message by {{name}}',
	restore: '{{admin}} brought back a message by {{name}}',
	dismiss: '{{admin}} closed a report about {{name}}',
};

export const REPORT_SUFFIX = { message: '_reported', member: '_reportedMember' } as const;
/** The notice that tells the other admins that one of them hid a message. */
export const HID_SUFFIX = '_hidByAdmin';
const ADMIN_SUFFIXES = [...Object.values(REPORT_SUFFIX), HID_SUFFIX];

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
