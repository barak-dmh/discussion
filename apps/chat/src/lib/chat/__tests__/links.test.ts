import { describe, expect, it } from 'vitest';
import { formatLabeledLink, isHttpUrl, linksIn, parseMessageSegments, pastedUrl } from '../links';

describe('links', () => {
	describe('isHttpUrl', () => {
		it('accepts http and https URLs', () => {
			expect(isHttpUrl('https://google.com')).toBe(true);
			expect(isHttpUrl('http://example.org/path?q=1')).toBe(true);
		});

		it('rejects non-http schemes and prose', () => {
			expect(isHttpUrl('javascript:alert(1)')).toBe(false);
			expect(isHttpUrl('ftp://files.example.com')).toBe(false);
			expect(isHttpUrl('check https://google.com out')).toBe(false);
			expect(isHttpUrl('not a url')).toBe(false);
		});
	});

	describe('pastedUrl', () => {
		it('returns the URL when the paste is exactly one URL', () => {
			expect(pastedUrl('  https://google.com \n')).toBe('https://google.com');
		});

		it('returns null for prose containing a URL', () => {
			expect(pastedUrl('see https://google.com please')).toBeNull();
		});
	});

	describe('formatLabeledLink', () => {
		it('serializes the storage format', () => {
			expect(formatLabeledLink('Google', 'https://google.com')).toBe(
				'[Google](https://google.com)',
			);
		});

		it('strips characters that would break the syntax', () => {
			expect(formatLabeledLink('a]b[c', 'https://x.com')).toBe('[a b c](https://x.com)');
		});
	});

	describe('parseMessageSegments', () => {
		it('returns plain text untouched', () => {
			expect(parseMessageSegments('hello world')).toEqual([{ type: 'text', text: 'hello world' }]);
		});

		it('parses a labeled link with surrounding text', () => {
			expect(parseMessageSegments('see [Google](https://google.com) now')).toEqual([
				{ type: 'text', text: 'see ' },
				{ type: 'link', label: 'Google', url: 'https://google.com' },
				{ type: 'text', text: ' now' },
			]);
		});

		it('parses a bare URL and trims trailing punctuation', () => {
			expect(parseMessageSegments('look at https://google.com/a.')).toEqual([
				{ type: 'text', text: 'look at ' },
				{ type: 'link', label: 'https://google.com/a', url: 'https://google.com/a' },
				{ type: 'text', text: '.' },
			]);
		});

		it('parses multiple links', () => {
			const segments = parseMessageSegments(
				'[A](https://a.com) and https://b.com',
			);
			expect(segments).toEqual([
				{ type: 'link', label: 'A', url: 'https://a.com' },
				{ type: 'text', text: ' and ' },
				{ type: 'link', label: 'https://b.com', url: 'https://b.com' },
			]);
		});

		it('leaves non-http schemes as plain text', () => {
			expect(parseMessageSegments('[x](javascript:alert(1))')).toEqual([
				{ type: 'text', text: '[x](javascript:alert(1))' },
			]);
		});

		it('handles empty text', () => {
			expect(parseMessageSegments('')).toEqual([{ type: 'text', text: '' }]);
		});
	});

	describe('linksIn', () => {
		const urls = (text: string) => linksIn(text).flatMap((s) => (s.type === 'link' ? [s.url] : []));
		const shown = (text: string) => linksIn(text).map((s) => (s.type === 'link' ? s.label : s.text)).join('');

		it('finds an address between words and lines', () => {
			expect(linksIn('ראו https://a.co.il/x?y=1#z כאן')).toEqual([
				{ type: 'text', text: 'ראו ' },
				{ type: 'link', label: 'https://a.co.il/x?y=1#z', url: 'https://a.co.il/x?y=1#z' },
				{ type: 'text', text: ' כאן' },
			]);
			expect(urls('https://a.com\nhttps://b.com')).toEqual(['https://a.com', 'https://b.com']);
		});

		it('takes www. and the capital a phone adds', () => {
			expect(urls('www.ynet.co.il')).toEqual(['https://www.ynet.co.il']);
			expect(urls('Https://a.com')).toEqual(['Https://a.com']);
			expect(urls('http://localhost:3005/chats')).toEqual(['http://localhost:3005/chats']);
		});

		it('leaves the sentence around an address out of it', () => {
			expect(urls('(https://a.com/b), "https://c.com". ״https://d.com״!')).toEqual([
				'https://a.com/b',
				'https://c.com',
				'https://d.com',
			]);
			expect(urls('https://a.com/b\u200f')).toEqual(['https://a.com/b']);
		});

		it('keeps brackets that belong to the address', () => {
			expect(urls('https://en.wikipedia.org/wiki/Her_(film)')).toEqual(['https://en.wikipedia.org/wiki/Her_(film)']);
			expect(urls('(https://en.wikipedia.org/wiki/Her_(film))')).toEqual([
				'https://en.wikipedia.org/wiki/Her_(film)',
			]);
		});

		it('drops a long run of closing brackets', () => {
			expect(urls(`https://a.com/b${')'.repeat(4000)}`)).toEqual(['https://a.com/b']);
			expect(urls('https://a.com/(b).)."')).toEqual(['https://a.com/(b)']);
		});

		it('never hides where a link leads', () => {
			expect(linksIn('[bank.co.il](https://evil.com)')).toEqual([
				{ type: 'text', text: '[bank.co.il](' },
				{ type: 'link', label: 'https://evil.com', url: 'https://evil.com' },
				{ type: 'text', text: ')' },
			]);
		});

		it('leaves everything else as text', () => {
			for (const text of ['', 'שלום', 'javascript:alert(1)', 'www.', 'www.a', 'https://', 'https://...', 'a@www.b.com', 'data:text/html,x']) {
				expect(urls(text), text).toEqual([]);
			}
		});

		it('loses no character of the message', () => {
			for (const text of ['a https://b.com, c\n\nwww.d.com.', '(www.x.com)', 'https://... https://y.com']) {
				expect(shown(text)).toBe(text);
			}
		});
	});
});
