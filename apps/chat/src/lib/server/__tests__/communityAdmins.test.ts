import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@freedi/shared-types';
import { mayHide } from '$lib/groups/hidden';

const { subs, asked } = vi.hoisted(() => ({ subs: [] as Record<string, unknown>[], asked: { times: 0 } }));

vi.mock('../firebaseAdmin', () => {
	const query = (rows: Record<string, unknown>[]) => ({
		where: (field: string, op: string, value: unknown) =>
			query(rows.filter((row) => (op === 'in' ? (value as unknown[]).includes(row[field]) : row[field] === value))),
		get: async () => {
			asked.times++;

			return { docs: rows.map((row) => ({ data: () => row })) };
		},
	});

	return { adminDb: { collection: () => query(subs) } };
});

import { communityAdminsFor } from '../groups';

const { admin, creator, member } = Role;

describe('the community’s admins, as a group’s admin is told of them', () => {
	beforeEach(() => {
		asked.times = 0;
		subs.splice(0, subs.length, ...[
			{ userId: 'chief', statementId: 'c1', role: admin },
			{ userId: 'founder', statementId: 'c1', role: creator },
			{ userId: 'dana', statementId: 'c1', role: member },
			{ userId: 'other', statementId: 'c2', role: admin },
		]);
	});

	it('so that their messages are reported and not hidden', async () => {
		const found = await communityAdminsFor({ role: admin, communityRole: member }, 'c1');
		expect(found).toEqual(['chief', 'founder']);
		const may = (writer: string) =>
			mayHide({ group: admin, community: member }, { group: member, community: found.includes(writer) ? admin : null });
		expect(may('chief')).toBe(false);
		expect(may('dana')).toBe(true);
	});

	it.each([
		['a member', { role: member, communityRole: member }],
		['a community’s admin', { role: admin, communityRole: creator }],
		['a stranger', { role: null, communityRole: null }],
	])('is not asked for %s', async (_, roles) => {
		expect(await communityAdminsFor(roles, 'c1')).toEqual([]);
		expect(asked.times).toBe(0);
	});
});
