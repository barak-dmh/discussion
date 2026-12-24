/**
 * The person's pop-up choices, asked from the server once and kept for a
 * minute, so a busy group does not cost a request per message. Forgotten when
 * the app comes back to the screen and after leaving a settings screen, so a
 * change made there or on another device holds soon.
 */
const MAX_AGE_MS = 60_000;

export interface PopUpRules {
	inApp: boolean;
	quiet: Set<string>;
}

/** Without an answer: pop-ups on, the default. */
const DEFAULT_RULES: PopUpRules = { inApp: true, quiet: new Set() };

let kept: { at: number; rules: Promise<PopUpRules> } | null = null;

async function ask(asked: number): Promise<PopUpRules> {
	try {
		const res = await fetch('/api/notifications/popups');
		if (!res.ok) throw new Error(`status ${res.status}`);
		const { inApp, quiet } = (await res.json()) as { inApp: boolean; quiet: string[] };

		return { inApp, quiet: new Set(quiet) };
	} catch {
		// Ask again next time rather than keep a guess for a minute; a newer
		// question asked meanwhile stays.
		if (kept?.at === asked) kept = null;

		return DEFAULT_RULES;
	}
}

export function popUpRules(now = Date.now()): Promise<PopUpRules> {
	if (!kept || now - kept.at > MAX_AGE_MS) kept = { at: now, rules: ask(now) };

	return kept.rules;
}

export function forgetPopUpRules(): void {
	kept = null;
}

/** Whether something in this group or question may pop up. */
export async function mayPopUp(statementId: string): Promise<boolean> {
	const { inApp, quiet } = await popUpRules();

	return inApp && !quiet.has(statementId);
}
