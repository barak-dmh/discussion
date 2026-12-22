import { describe, expect, it } from 'vitest';
import { motionBetween } from '../screenMotion';

describe('motionBetween', () => {
	it.each([
		['/chats', '/g/a', 'forward'],
		['/g/a', '/g/a/info', 'forward'],
		['/g/a/info', '/g/a', 'back'],
		['/g/a', '/chats', 'back'],
		['/g/a', '/g/a/b/m', 'forward'],
		['/g/a/b/m', '/g/a', 'back'],
		['/communities', '/c/a', 'forward'],
		['/c/a', '/g/b', 'forward'],
		['/c/a', '/c/a/new-group', 'forward'],
		['/settings', '/settings/notifications', 'forward'],
		['/settings', '/chats', 'back'],
		['/chats', '/communities', 'fade'],
		['/', '/chats', 'fade'],
	])('%s → %s: %s', (from, to, motion) => {
		expect(motionBetween(from, to)).toBe(motion);
	});

	it('follows the back button between screens of the same depth', () => {
		expect(motionBetween('/g/a', '/g/b')).toBe('forward');
		expect(motionBetween('/g/b', '/g/a', -1)).toBe('back');
	});
});
