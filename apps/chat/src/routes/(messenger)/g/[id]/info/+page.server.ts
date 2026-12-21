/** `/g/[id]/info` — group info: description, members, invite, leave. */
import type { Actions } from './$types';
import { membershipActions } from '$lib/server/membershipActions';

export const actions: Actions = membershipActions;
