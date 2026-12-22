import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { dismissToastsFor, pushToast, toasts } from '../stores/notifications';

const bodies = () => get(toasts).map((toast) => toast.body);
const push = (body: string, targetPath?: string) => pushToast({ title: 'Group', body, targetPath });

describe('toasts', () => {
	beforeEach(() => toasts.set([]));

	it('shows only the newest message of a group', () => {
		push('one', '/g/a');
		push('other group', '/g/b');
		push('two', '/g/a');
		expect(bodies()).toEqual(['other group', 'two']);
	});

	it('keeps toasts that lead nowhere apart', () => {
		push('one');
		push('two');
		expect(bodies()).toEqual(['one', 'two']);
	});

	it('shows three at most, the newest ones', () => {
		['a', 'b', 'c', 'd'].forEach((id) => push(id, `/g/${id}`));
		expect(bodies()).toEqual(['b', 'c', 'd']);
	});

	it('drops the toast of a group once it is opened', () => {
		push('one', '/g/a');
		push('two', '/g/b');
		dismissToastsFor('/g/a');
		expect(bodies()).toEqual(['two']);
	});
});
