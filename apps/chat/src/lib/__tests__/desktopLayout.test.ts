import { describe, expect, it } from 'vitest';
import { paneKindOf, railTabFor } from '../desktopLayout';

describe('paneKindOf', () => {
	it('puts lists, communities and conversations in their panes', () => {
		expect(paneKindOf('/(messenger)/chats')).toBe('list');
		expect(paneKindOf('/(messenger)/communities')).toBe('list');
		expect(paneKindOf('/(messenger)/c/[id]')).toBe('community');
		expect(paneKindOf('/(messenger)/g/[id]')).toBe('conversation');
		expect(paneKindOf('/(messenger)/g/[id]/info')).toBe('conversation');
		expect(paneKindOf('/(messenger)/g/[id]/b/[message]')).toBe('conversation');
	});

	it('leaves other screens as one column', () => {
		expect(paneKindOf('/(messenger)/new/community')).toBeNull();
		expect(paneKindOf('/(messenger)/c/[id]/new-group')).toBeNull();
		expect(paneKindOf('/settings')).toBeNull();
		expect(paneKindOf(null)).toBeNull();
	});
});

describe('railTabFor', () => {
	it('follows the list screens', () => {
		expect(railTabFor('/(messenger)/chats')).toBe('chats');
		expect(railTabFor('/(messenger)/communities')).toBe('communities');
		expect(railTabFor('/(messenger)/c/[id]')).toBe('communities');
	});

	it('says nothing while a conversation is open, so the layout keeps the tab', () => {
		expect(railTabFor('/(messenger)/g/[id]')).toBeNull();
		expect(railTabFor('/(messenger)/g/[id]/b/[message]')).toBeNull();
		expect(railTabFor(undefined)).toBeNull();
	});
});
