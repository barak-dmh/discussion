import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NotificationType } from '@freedi/shared-types';
import { myGroupIds, unreadTotal } from '../badge';
import { bellCount, bellNotices, conversationAt, noticesReadAt } from '../bell';
import { markReadLocally, setNotifications } from '../stores/notifications';

const notice = (id: string, parentId: string, extra: Partial<NotificationType> = {}) =>
	({ notificationId: id, parentId, createdAt: 1, read: false, ...extra }) as NotificationType;

describe('the number on the bell', () => {
	beforeEach(() => {
		unreadTotal.set(0);
		myGroupIds.set(new Set(['group']));
		setNotifications([]);
	});

	it('adds unread notices to unread group messages', () => {
		unreadTotal.set(3);
		setNotifications([notice('a', 'branch'), notice('b', 'question'), notice('c', 'branch', { read: true })]);
		expect(get(bellCount)).toBe(5);
		markReadLocally(['a']);
		expect(get(bellCount)).toBe(4);
	});

	it('counts a group message once, although it has a notice too', () => {
		unreadTotal.set(1);
		setNotifications([notice('a', 'group')]);
		expect(get(bellCount)).toBe(1);
		expect(get(bellNotices)).toEqual([]);
	});

	it('lists a message that tags me, but counts it with its group', () => {
		unreadTotal.set(1);
		setNotifications([notice('me_m1_mention', 'group', { statementId: 'm1' }), notice('me_m1', 'group', { statementId: 'm1' })]);
		expect(get(bellNotices).map((n) => n.notificationId)).toEqual(['me_m1_mention']);
		expect(get(bellCount)).toBe(1);
	});

	it('shows a reply that tags me once, although it has two notices', () => {
		setNotifications([notice('me_r1_mention', 'branch', { statementId: 'r1' }), notice('me_r1', 'branch', { statementId: 'r1' })]);
		expect(get(bellNotices)).toHaveLength(1);
		expect(get(bellCount)).toBe(1);
	});

	it('does not count notices before it knows which are group messages', () => {
		myGroupIds.set(null);
		setNotifications([notice('a', 'group'), notice('b', 'branch')]);
		expect(get(bellCount)).toBe(0);
	});
});

describe('notices read by opening a conversation', () => {
	it('knows the conversation of each screen', () => {
		expect(conversationAt('/g/g1')).toBe('g1');
		expect(conversationAt('/g/g1/b/m1')).toBe('m1');
		expect(conversationAt('/q/q1/')).toBe('q1');
		expect(conversationAt('/c/c1')).toBe('c1');
		for (const path of ['/chats', '/g/g1/info', '/settings/notifications', '/']) {
			expect(conversationAt(path)).toBeUndefined();
		}
	});

	it('takes the unread ones about it, and those that lead to it', () => {
		const notices = [
			notice('reply', 'm1', { targetPath: '/q/m1' }),
			notice('deeper', 'option', { targetPath: '/q/q1' }),
			notice('old', 'm1', { read: true }),
			notice('other', 'm2'),
		];
		expect(noticesReadAt('/g/g1/b/m1', notices)).toEqual(['reply']);
		expect(noticesReadAt('/q/q1', notices)).toEqual(['deeper']);
		expect(noticesReadAt('/g/g1', notices)).toEqual([]);
		expect(noticesReadAt('/chats', notices)).toEqual([]);
	});
});
