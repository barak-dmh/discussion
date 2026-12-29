/**
 * A message that an admin hid. Its text is not in the message any more: whoever
 * may read the group reads the messages straight from the database, so a mark
 * alone would hide nothing. The server keeps the text (`server/messageHide.ts`).
 */
import type { NotificationType, Role, Statement } from '@freedi/shared-types';
import { canManage, isAdminRole } from './model';
import { HID_SUFFIX, REMOVED_MEMBER_SUFFIX, REMOVED_SUFFIX, REPORT_SUFFIX, SUSPENDED_MEMBER_SUFFIX, SUSPENDED_SUFFIX } from './reports';

/** The field is this app's own, not in Freedi's types. */
type Hideable = Pick<Statement, 'deletedAt'> & { hiddenAt?: number };

export function isHidden(message: Hideable): boolean {
	return Boolean(message.hiddenAt);
}

/** What stands in place of a message that cannot be read any more (a translation key), or null. */
export function goneText(message: Hideable): string | null {
	if (message.deletedAt) return 'This message was deleted';

	return isHidden(message) ? 'This message was hidden by an admin' : null;
}

/** Why a message was hidden: what is stored, and its words (translation keys). */
export const HIDE_REASONS = {
	offensive: 'Offensive or threatening',
	spam: 'Spam',
	private: "Somebody's private information",
	other: 'Another reason',
} as const;

export type HideReason = keyof typeof HIDE_REASONS;

export function isHideReason(value: unknown): value is HideReason {
	return typeof value === 'string' && Object.hasOwn(HIDE_REASONS, value);
}

interface Roles {
	group: Role | undefined | null;
	community: Role | undefined | null;
}

/**
 * Whether `me` may hide the messages of `writer`, and bring them back. A group's
 * admin may not touch what another admin wrote: that is for the community's admins.
 */
export function mayHide(me: Roles, writer: Roles): boolean {
	if (!canManage(me.group, me.community)) return false;

	return isAdminRole(me.community) || !(isAdminRole(writer.group) || isAdminRole(writer.community));
}

const NOTICE_SUFFIX = '_hidden';

/** The notice that tells a writer about it. One for each message. */
export function hiddenNoticeId(writerId: string, messageId: string): string {
	return `${writerId}_${messageId}${NOTICE_SUFFIX}`;
}

/** What a notice of the moderation tools is about, by the end of its id (translation keys). */
const ABOUT: Record<string, string> = {
	[NOTICE_SUFFIX]: 'An admin hid your message',
	[SUSPENDED_SUFFIX]: 'You cannot write in the group for now',
	[SUSPENDED_MEMBER_SUFFIX]: 'An admin suspended a member',
	[REMOVED_SUFFIX]: 'An admin removed you',
	[REMOVED_MEMBER_SUFFIX]: 'An admin removed a member',
	[HID_SUFFIX]: 'An admin hid a message',
	[REPORT_SUFFIX.message]: 'A message was reported',
	[REPORT_SUFFIX.member]: 'A member was reported',
};

/**
 * A notice as I read it. One about a hidden message or a report is stored without
 * words for who did it, and its reason is a translation key; any other stays as it is.
 */
export function noticeInWords(notice: NotificationType, t: (key: string) => string): NotificationType {
	const suffix = Object.keys(ABOUT).find((end) => notice.notificationId.endsWith(end));
	if (!suffix) return notice;

	return { ...notice, creatorName: '', parentStatement: t(ABOUT[suffix]), text: t(notice.text) };
}
