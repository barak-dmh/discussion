import type { PageLoad } from './$types';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = (event) => loadScreen(`c/${event.params.id}`, event);
