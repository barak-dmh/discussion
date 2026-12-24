import { beforeEach, describe, expect, it, vi } from 'vitest';

const { docs, writes, message, env } = vi.hoisted(() => ({
	docs: new Map<string, Record<string, unknown>>(),
	writes: [] as { op: string; path: string; data?: Record<string, unknown> }[],
	message: { statementId: 'm1', parentId: 'g1', creatorId: 'dana' } as Record<string, unknown>,
	env: { CHAT_WITHOUT_FUNCTIONS: 'false' },
}));

interface Ref {
	id: string;
	path: string;
}
const snap = (ref: Ref) => ({ data: () => docs.get(ref.path) });

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { increment: (by: number) => ({ by }) } }));
vi.mock('../branchNotices', () => ({ notifyBranch: vi.fn() }));
vi.mock('../groupPush', () => ({ pushGroupMessage: vi.fn() }));
vi.mock('../conversation', () => ({ withTimeout: (p: Promise<unknown>) => p }));
vi.mock('../groupWrites', () => ({ messageToRespondTo: async () => message }));
vi.mock('../firebaseAdmin', () => ({
	adminDb: {
		collection: (name: string) => ({ doc: (id: string) => ({ id, path: `${name}/${id}` }) }),
		getAll: async (...refs: Ref[]) => refs.map(snap),
		runTransaction: async (run: (tx: unknown) => Promise<void>) =>
			run({
				get: async (ref: Ref) => snap(ref),
				set: (ref: Ref, data: Record<string, unknown>) => writes.push({ op: 'set', path: ref.path, data }),
				delete: (ref: Ref) => writes.push({ op: 'delete', path: ref.path }),
				update: (ref: Ref, data: Record<string, unknown>) => writes.push({ op: 'update', path: ref.path, data }),
			}),
	},
}));

import { setVote, votesOf } from '../messageVotes';

const ME = { uid: 'me', displayName: 'Noa', email: 'noa@example.com', photoURL: null } as never;
const VOTE = 'evaluations/me--m1';

beforeEach(() => {
	docs.clear();
	writes.length = 0;
	message.creatorId = 'dana';
	env.CHAT_WITHOUT_FUNCTIONS = 'false';
	docs.set('statements/m1', { ...message });
});

describe('setVote', () => {
	it('saves a Freedi rating, without the e-mail address, and leaves the counting to the functions', async () => {
		await setVote(ME, 'g1', 'm1', 1);
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({
			op: 'set',
			path: VOTE,
			data: { evaluationId: 'me--m1', statementId: 'm1', parentId: 'g1', evaluatorId: 'me', evaluation: 1 },
		});
		expect(JSON.stringify(writes)).not.toContain('noa@example.com');
	});

	it('changes nothing when the same vote arrives twice', async () => {
		docs.set(VOTE, { evaluation: 1 });
		await setVote(ME, 'g1', 'm1', 1);
		docs.delete(VOTE);
		await setVote(ME, 'g1', 'm1', 0);
		expect(writes).toEqual([]);
	});

	it('takes a vote back', async () => {
		docs.set(VOTE, { evaluation: -1 });
		await setVote(ME, 'g1', 'm1', 0);
		expect(writes).toEqual([{ op: 'delete', path: VOTE }]);
	});

	it('counts by itself where there are no functions', async () => {
		env.CHAT_WITHOUT_FUNCTIONS = 'true';
		docs.set(VOTE, { evaluation: 1 });
		await setVote(ME, 'g1', 'm1', -1);
		expect(writes.find((w) => w.op === 'update')).toMatchObject({
			path: 'statements/m1',
			data: {
				'evaluation.numberOfEvaluators': { by: 0 },
				'evaluation.numberOfProEvaluators': { by: -1 },
				'evaluation.numberOfConEvaluators': { by: 1 },
				'evaluation.sumEvaluations': { by: -2 },
			},
		});
	});

	it('refuses my own message, and one deleted a moment ago', async () => {
		message.creatorId = 'me';
		await expect(setVote(ME, 'g1', 'm1', 1)).rejects.toMatchObject({ status: 400 });
		message.creatorId = 'dana';
		docs.set('statements/m1', { ...message, deletedAt: 5 });
		await expect(setVote(ME, 'g1', 'm1', 1)).rejects.toMatchObject({ status: 409 });
		expect(writes).toEqual([]);
	});
});

describe('votesOf', () => {
	it('returns only my votes, by message', async () => {
		docs.set(VOTE, { evaluation: 1 });
		const voted = (statementId: string, extra = {}) =>
			({ statementId, creatorId: 'dana', evaluation: { numberOfEvaluators: 1 }, ...extra }) as never;
		expect(await votesOf('me', [voted('m1'), voted('m2'), voted('m3', { evaluation: undefined })])).toEqual({ m1: 1 });
	});
});
