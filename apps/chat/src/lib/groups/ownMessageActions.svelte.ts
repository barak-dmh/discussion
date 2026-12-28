/**
 * Editing and deleting my own messages in an open conversation (a group or a
 * branch). The page keeps the text box and the reply; this holds what is being
 * edited or asked to be deleted, and the save, so both pages share it.
 */
import type { ActionResult } from '@sveltejs/kit';
import type { Statement } from '@freedi/shared-types';
import { fullText } from './messageText';

interface Io {
	setText: (text: string) => void;
	clearReply: () => void;
	focus: () => void;
}

export class OwnMessageActions {
	/** My message whose text is in the box. */
	editing = $state<Statement | null>(null);
	/** My message I was asked to delete: the confirm dialog is open while it is set. */
	deleting = $state<Statement | null>(null);
	saving = $state(false);
	#io: Io;

	constructor(io: Io) {
		this.#io = io;
	}

	/** Another conversation is on screen now. */
	reset() {
		this.editing = null;
		this.deleting = null;
	}

	startEdit = (message: Statement) => {
		this.#io.clearReply();
		this.editing = message;
		this.#io.setText(fullText(message));
		this.#io.focus();
	};

	askDelete = (message: Statement) => {
		this.deleting = message;
	};

	/** Back to an empty box (Esc, or starting a reply instead). */
	cancelEdit() {
		if (!this.editing) return;
		this.editing = null;
		this.#io.setText('');
	}

	/** For `use:enhance`: while editing, Save goes here instead of sending a new message. */
	saveEdit() {
		if (!this.editing) return undefined;
		this.saving = true;

		return async ({
			result,
			update,
		}: {
			result: ActionResult;
			update: (options?: { reset?: boolean }) => Promise<void>;
		}) => {
			this.saving = false;
			if (result.type === 'success') {
				this.editing = null;
				this.#io.setText('');
			}
			await update({ reset: false });
		};
	}
}
