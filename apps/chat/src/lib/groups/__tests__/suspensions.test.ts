import { Role, type NotificationType } from '@freedi/shared-types';
import { describe, expect, it } from 'vitest';
import { maySuspend, suspendedNoticeId } from '../suspensions';
import { noticeInWords } from '../hidden';

const { admin, member } = Role;

describe('suspending', () => {
	it('is not offered to a group’s admin for an admin of the community', () => {
		const me = { group: admin, community: member };
		expect(maySuspend(me, { group: member, community: admin })).toBe(false);
		expect(maySuspend(me, { group: member, community: null })).toBe(true);
	});

	it('is told in words to whoever is suspended', () => {
		const notice = { notificationId: suspendedNoticeId('dana', 'g1'), text: 'Spam' } as NotificationType;
		expect(noticeInWords(notice, (key) => key).parentStatement).toBe('You cannot write in the group for now');
	});
});
