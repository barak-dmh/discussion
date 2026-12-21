/** `/c/[id]` — a community: its groups, join/leave, and (admins) join requests. */
import type { Actions } from './$types';
import { membershipActions } from '$lib/server/membershipActions';

export const actions: Actions = membershipActions;
