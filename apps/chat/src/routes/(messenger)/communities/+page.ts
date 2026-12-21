/** `/communities` — the communities I'm in. */
import type { PageLoad } from './$types';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = (event) => loadScreen('communities', event);
