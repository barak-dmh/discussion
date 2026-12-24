import { describe, expect, it, vi } from 'vitest';
import type { NotificationType } from '@freedi/shared-types';

vi.mock('../firebaseClient', () => ({}));
vi.mock('../push', () => ({}));
vi.mock('../badge', () => ({}));

import { newNotices } from '../notifications';

const notice = (id: string, createdAt: number, extra: Partial<NotificationType> = {}) =>
	({ notificationId: id, createdAt, read: false, ...extra }) as NotificationType;

describe('newNotices', () => {
	it('keeps unread notices newer than the baseline, oldest first', () => {
		const got = newNotices([notice('c', 30), notice('old', 5), notice('b', 20), notice('read', 25, { read: true })], 10);
		expect(got.map((n) => n.notificationId)).toEqual(['b', 'c']);
	});

	it('keeps notices from every app, not only the chat', () => {
		const got = newNotices([notice('main', 20, { sourceApp: 'main' } as Partial<NotificationType>), notice('none', 21)], 10);
		expect(got).toHaveLength(2);
	});
});
