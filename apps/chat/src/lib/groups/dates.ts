/** Locale-aware labels for the messenger (times, date chips, list dates). */
import { dayLabel } from './conversation';

type Translate = (key: string) => string;

export function clockTime(ms: number, lang: string): string {
	return new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
}

/** Date chip text: "Today", "Yesterday", "Monday", "3 March 2026". */
export function dayChip(ms: number, lang: string, t: Translate, now: number = Date.now()): string {
	const label = dayLabel(ms, now);
	switch (label.kind) {
		case 'today':
			return t('Today');
		case 'yesterday':
			return t('Yesterday');
		case 'weekday':
			return label.date.toLocaleDateString(lang, { weekday: 'long' });
		default:
			return label.date.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
	}
}

/** Chats-list time: a clock time today, otherwise the day. */
export function listTime(ms: number, lang: string, t: Translate, now: number = Date.now()): string {
	if (!ms) return '';
	const label = dayLabel(ms, now);
	if (label.kind === 'today') return clockTime(ms, lang);
	if (label.kind === 'date') return label.date.toLocaleDateString(lang, { day: 'numeric', month: 'numeric', year: '2-digit' });

	return dayChip(ms, lang, t, now);
}

/** When something ends, in the coming days: weekday, date and time. */
export function untilTime(ms: number, lang: string): string {
	return new Date(ms).toLocaleString(lang, { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
}
