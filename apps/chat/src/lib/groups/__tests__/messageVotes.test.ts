import type { Statement } from '@freedi/shared-types';
import { afterEach, expect, it, vi } from 'vitest';
import { MessageVotes } from '../messageVotes.svelte';
import { AGREE } from '../votes';

const message = (pro: number) =>
	({ statementId: 'm1', parentId: 'g1', evaluation: { numberOfProEvaluators: pro } }) as unknown as Statement;

afterEach(() => vi.unstubAllGlobals());

it('a vote that was not saved is taken back, also when somebody else voted meanwhile', async () => {
	let answer: (res: { ok: boolean; status: number }) => void = () => {};
	vi.stubGlobal('fetch', () => new Promise((resolve) => (answer = resolve)));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const votes = new MessageVotes(() => 'g1', () => ({}));

	votes.vote(message(0), AGREE);
	expect(votes.mine(message(0))).toBe(AGREE);
	await vi.waitFor(() => expect(answer.name).not.toBe('answer'));
	votes.forgetCounted([message(1)]);
	answer({ ok: false, status: 500 });

	await vi.waitFor(() => expect(votes.error).not.toBe(''));
	expect(votes.mine(message(1))).toBe(0);
});
