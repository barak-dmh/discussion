import { describe, expect, it } from 'vitest';
import { matchPeople, mentionQuery, mentionedIn, parseMentions, splitMentions } from '../mentions';

const tagged = (text: string, names: string[]) =>
	splitMentions(text, names).flatMap((p) => (p.tagged ? [p.text] : []));

describe('splitMentions', () => {
	it('finds names between words, also in Hebrew and after a prefix', () => {
		expect(splitMentions('היי @דנה לוי, מה?', ['דנה לוי'])).toEqual([
			{ text: 'היי ', tagged: false },
			{ text: '@דנה לוי', tagged: true },
			{ text: ', מה?', tagged: false },
		]);
		expect(tagged('שלחתי ל@דנה', ['דנה'])).toEqual(['@דנה']);
	});

	it('takes the longest name, and no part of a longer word', () => {
		expect(tagged('@Dana Levi and @Dana', ['Dana', 'Dana Levi'])).toEqual(['@Dana Levi', '@Dana']);
		expect(tagged('@Danai', ['Dana'])).toEqual([]);
	});

	it('leaves addresses and unknown names alone', () => {
		expect(tagged('me@Dana.com @Someone @', ['Dana'])).toEqual([]);
	});

	it('loses no character', () => {
		for (const text of ['', '@@Dana @Dana', 'a @Dana\n@Dana!', '@Dana😀']) {
			expect(splitMentions(text, ['Dana']).map((p) => p.text).join('')).toBe(text);
		}
	});
});

describe('mentionedIn', () => {
	it('keeps only those still in the text, once each', () => {
		const dana = { uid: 'd', name: 'Dana' };
		const people = [dana, { uid: 'd2', name: 'Dana' }, { uid: 'e', name: 'Eli' }];
		expect(mentionedIn('@Dana and @Dana', people)).toEqual([dana]);
		expect(mentionedIn('Dana', people)).toEqual([]);
	});
});

describe('mentionQuery', () => {
	it('is the text from the @ to the caret', () => {
		expect(mentionQuery('hi @Da', 6)).toEqual({ start: 3, query: 'Da' });
		expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
		expect(mentionQuery('hi @Dana Le', 11)).toEqual({ start: 3, query: 'Dana Le' });
	});

	it('is nothing before the @, in an address, after a space or on another line', () => {
		expect(mentionQuery('hi @Da', 2)).toBeNull();
		expect(mentionQuery('@Da', 0)).toBeNull();
		expect(mentionQuery('me@Da', 5)).toBeNull();
		expect(mentionQuery('@ Da', 4)).toBeNull();
		expect(mentionQuery('@Da\nna', 6)).toBeNull();
	});
});

describe('matchPeople', () => {
	const people = [{ displayName: 'Dana Levi' }, { displayName: 'Eli Dayan' }, { displayName: 'Noa' }];
	it('matches the start of any part of the name', () => {
		expect(matchPeople(people, 'da')).toHaveLength(2);
		expect(matchPeople(people, 'dana l')).toHaveLength(1);
		expect(matchPeople(people, '')).toHaveLength(3);
	});
	it('closes the list once the name is complete and a space follows', () => {
		expect(matchPeople(people, 'Dana Levi ')).toEqual([]);
	});
});

describe('parseMentions', () => {
	it('takes only well-formed people', () => {
		expect(parseMentions('[{"uid":"a","name":"A"},{"uid":5,"name":"B"},null]')).toEqual([{ uid: 'a', name: 'A' }]);
		for (const bad of [null, '', 'x', '{}', '5']) expect(parseMentions(bad)).toEqual([]);
	});
});
