/** Reports of a message or of a member, which the group's admins see. The server keeps them (`server/reports.ts`). */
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

export const REPORT_SUFFIX = { message: '_reported', member: '_reportedMember' } as const;

/** An admin's notice about a reported message or member. One, however many report it. */
export function reportNoticeId(adminId: string, reportId: string, kind: ReportKind): string {
	return `${adminId}_${reportId}${REPORT_SUFFIX[kind]}`;
}

export const infoPath = (groupId: string) => `/g/${groupId}/info`;

/** Changes whenever my notices about this group's reports do: a new report, or one that somebody handled. */
export function reportNews(notices: NotificationType[], groupId: string): string {
	return notices
		.filter((n) => n.targetPath === infoPath(groupId) && Object.values(REPORT_SUFFIX).some((end) => n.notificationId.endsWith(end)))
		.map((n) => `${n.notificationId}@${n.createdAt}`)
		.sort()
		.join();
}
