import type { PageLoad } from './$types';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = (event) => loadScreen(`g/${event.params.id}`, event);
