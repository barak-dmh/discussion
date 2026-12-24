import type { PageLoad } from './$types';
import { loadScreen } from '$lib/screens';

export const load: PageLoad = (event) => loadScreen(`b/${event.params.message}`, event);
