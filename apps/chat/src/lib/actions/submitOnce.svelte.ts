/**
 * For forms that create something: ignores every press after the first until the
 * server has answered, so a double press can't create it twice.
 *
 *   const form = submitOnce();
 *   <form use:enhance={form.submit}> <button disabled={form.busy}>
 */
import type { SubmitFunction } from '@sveltejs/kit';

export function submitOnce(): { readonly busy: boolean; submit: SubmitFunction } {
	let busy = $state(false);

	return {
		get busy() {
			return busy;
		},
		submit: ({ cancel }) => {
			if (busy) return cancel();
			busy = true;

			return async ({ update }) => {
				try {
					await update();
				} finally {
					busy = false;
				}
			};
		},
	};
}
