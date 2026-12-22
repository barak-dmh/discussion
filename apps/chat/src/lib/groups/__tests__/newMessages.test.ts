import type { Statement } from '@freedi/shared-types';
import { describe, expect, it } from 'vitest';
import { messageNews } from '../newMessages';

const group = (id: string, createdAt?: number, creatorId = 'friend', groupId = 'g1') =>
	({
		statementId: groupId,
		lastSubStatements:
			createdAt === undefined ? undefined : [{ statementId: id, statement: id, creatorId, createdAt }],
	}) as unknown as Statement;

describe('messageNews', () => {
	it('stays silent about what was there when I opened the app', () => {
		expect(messageNews('me')(group('m1', 100))).toBeNull();
	});

	it('reports each later message once', () => {
		const newsIn = messageNews('me');
		newsIn(group('m1', 100));
		expect(newsIn(group('m2', 200))?.statementId).toBe('m2');
		// The same document changes again, for the message count.
		expect(newsIn(group('m2', 200))).toBeNull();
		expect(newsIn(group('m3', 300))?.statementId).toBe('m3');
	});

	it('reports the first message of an empty group', () => {
		const newsIn = messageNews('me');
		newsIn(group('', undefined));
		expect(newsIn(group('m1', 100))?.statementId).toBe('m1');
	});

	it('skips my own messages, also from another device', () => {
		const newsIn = messageNews('me');
		newsIn(group('m1', 100));
		expect(newsIn(group('m2', 200, 'me'))).toBeNull();
	});

	it('is silent when the last message is deleted and an older one is last again', () => {
		const newsIn = messageNews('me');
		newsIn(group('m2', 200));
		expect(newsIn(group('m1', 100))).toBeNull();
	});

	it('follows every group on its own', () => {
		const newsIn = messageNews('me');
		newsIn(group('m1', 500));
		expect(newsIn(group('n1', 100, 'friend', 'g2'))).toBeNull();
		expect(newsIn(group('n2', 200, 'friend', 'g2'))?.statementId).toBe('n2');
	});
});
