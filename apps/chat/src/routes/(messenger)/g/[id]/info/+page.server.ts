/** `/g/[id]/info` — group info: description, members, invite, leave, and reports for its admins. */
import type { Actions } from './$types';
import { hideActions } from '$lib/server/hideActions';
import { membershipActions } from '$lib/server/membershipActions';
import { reportActions } from '$lib/server/reportActions';

export const actions: Actions = { ...membershipActions, ...hideActions, ...reportActions };
