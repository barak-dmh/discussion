/** `/g/[id]/info` — group info: description, members, invite, leave, and for its admins reports, suspending and removing. */
import type { Actions } from './$types';
import { hideActions } from '$lib/server/hideActions';
import { membershipActions } from '$lib/server/membershipActions';
import { removeActions } from '$lib/server/removeActions';
import { reportActions } from '$lib/server/reportActions';
import { suspendActions } from '$lib/server/suspendActions';

export const actions: Actions = { ...membershipActions, ...hideActions, ...reportActions, ...suspendActions, ...removeActions };
