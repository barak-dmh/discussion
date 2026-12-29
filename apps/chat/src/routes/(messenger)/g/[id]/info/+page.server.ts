/** `/g/[id]/info` — group info: description, members, invite, leave, and for its admins reports, suspending and slow mode. */
import type { Actions } from './$types';
import { hideActions } from '$lib/server/hideActions';
import { membershipActions } from '$lib/server/membershipActions';
import { reportActions } from '$lib/server/reportActions';
import { slowModeActions } from '$lib/server/slowModeActions';
import { suspendActions } from '$lib/server/suspendActions';

export const actions: Actions = { ...membershipActions, ...hideActions, ...reportActions, ...suspendActions, ...slowModeActions };
