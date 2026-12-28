import { describe, expect, it } from 'vitest';
import { descriptionOf, fullText, linesFrom, splitMessage } from '../messageText';

const roundTrip = (text: string) => {
	const { title, paragraphs } = splitMessage(text);

	return fullText({ statement: title, description: descriptionOf(paragraphs) });
};

describe('a message of several lines', () => {
	it('has its first line as the title, and a paragraph for each later line', () => {
		expect(splitMessage('Meeting\nMonday\n\n  at 10  ')).toEqual({ title: 'Meeting', paragraphs: ['Monday', 'at 10'] });
		expect(splitMessage('one line')).toEqual({ title: 'one line', paragraphs: [] });
	});

	it('reads as it was written', () => {
		expect(roundTrip('Meeting\nMonday\nat 10')).toBe('Meeting\nMonday\nat 10');
		expect(roundTrip('one line')).toBe('one line');
	});

	it('is joined as Freedi’s functions join it, so that they have nothing to correct', () => {
		expect(descriptionOf(['Monday', 'at 10'])).toBe('Monday\n\nat 10');
	});

	it('takes its lines from the paragraphs when the description was cut short', () => {
		const paragraph = (statement: string, order: number, more = {}) => ({ statement, order, parentId: 'm1', createdAt: 1, ...more });
		const withLines = linesFrom([paragraph('at 10', 1), paragraph('Monday', 0), paragraph('', 2, { hide: true })]);
		const message = { statementId: 'm1', statement: 'Meeting', description: 'Monday | a...' };
		expect(fullText(withLines(message))).toBe('Meeting\nMonday\nat 10');
		expect(withLines({ ...message, statementId: 'm2' }).description).toBe('Monday | a...');
	});

	it('reads an older message that was stored whole', () => {
		expect(fullText({ statement: 'a\nb' })).toBe('a\nb');
	});

	it('loses no words of a very long list', () => {
		const text = Array.from({ length: 300 }, (_, i) => `w${i}`).join('\n');
		const { paragraphs } = splitMessage(text);
		expect(paragraphs).toHaveLength(100);
		expect(roundTrip(text).split(/\s/)).toEqual(text.split('\n'));
	});
});
