import { describe, expect, it } from 'vitest';
import { MAX_ATTACHMENTS, attachmentOf, attachmentsIn, linkLine } from '../attachments';

describe('attachments', () => {
	describe('attachmentOf', () => {
		it('shows a picture on a secure address', () => {
			expect(attachmentOf('https://example.com/photos/garden.JPG')).toEqual({
				type: 'image',
				url: 'https://example.com/photos/garden.JPG',
			});
			expect(attachmentOf('https://example.com/a.webp?size=2')?.type).toBe('image');
		});

		it('shows a picture on an insecure address as a card, not inline', () => {
			expect(attachmentOf('http://example.com/a.png')).toMatchObject({ type: 'file', kind: 'image', name: 'a.png' });
		});

		it('names a file by the end of its address, as people read it', () => {
			expect(attachmentOf('https://www.example.org/docs/%D7%AA%D7%A7%D7%A0%D7%95%D7%9F.pdf')).toEqual({
				type: 'file',
				url: 'https://www.example.org/docs/%D7%AA%D7%A7%D7%A0%D7%95%D7%9F.pdf',
				kind: 'pdf',
				name: 'תקנון.pdf',
				site: 'example.org',
			});
		});

		it('knows the common kinds of files', () => {
			const kind = (url: string) => {
				const found = attachmentOf(url);

				return found?.type === 'file' ? found.kind : found?.type;
			};
			expect(kind('https://x.com/a.docx')).toBe('doc');
			expect(kind('https://x.com/a.xlsx')).toBe('sheet');
			expect(kind('https://x.com/a.csv')).toBe('sheet');
			expect(kind('https://x.com/a.pptx')).toBe('slides');
			expect(kind('https://x.com/a.zip')).toBe('archive');
			expect(kind('https://x.com/a.mp3')).toBe('audio');
			expect(kind('https://x.com/a.mp4')).toBe('video');
		});

		it("names Google's documents by the service, since their address has no file name", () => {
			expect(attachmentOf('https://docs.google.com/document/d/abc123/edit')).toMatchObject({ kind: 'doc', name: 'Google Docs' });
			expect(attachmentOf('https://docs.google.com/spreadsheets/d/abc/edit#gid=0')).toMatchObject({ kind: 'sheet', name: 'Google Sheets' });
			expect(attachmentOf('https://docs.google.com/presentation/d/abc/edit')).toMatchObject({ kind: 'slides', name: 'Google Slides' });
			expect(attachmentOf('https://drive.google.com/file/d/abc/view')).toMatchObject({ kind: 'drive', name: 'Google Drive' });
		});

		it('knows file-sharing sites', () => {
			expect(attachmentOf('https://www.dropbox.com/s/abc/plan.key?dl=0')).toMatchObject({ kind: 'slides', site: 'dropbox.com' });
			expect(attachmentOf('https://www.dropbox.com/scl/fo/abc')).toMatchObject({ kind: 'drive', site: 'dropbox.com' });
			expect(attachmentOf('https://1drv.ms/f/s!abc')).toMatchObject({ kind: 'drive' });
		});

		it('leaves an ordinary page as a link', () => {
			expect(attachmentOf('https://example.com/about')).toBeNull();
			expect(attachmentOf('https://docs.google.com/')).toBeNull();
			expect(attachmentOf('https://example.com/image.png.html')).toBeNull();
		});

		it('ignores what is not a web address', () => {
			expect(attachmentOf('javascript:alert(1)//a.png')).toBeNull();
			expect(attachmentOf('data:image/png;base64,AAAA')).toBeNull();
			expect(attachmentOf('not an address')).toBeNull();
		});
	});

	describe('attachmentsIn', () => {
		it('finds the pictures and files in a message, in order', () => {
			const text = 'The plan: https://x.com/plan.pdf and a photo https://x.com/site.jpg.';
			expect(attachmentsIn(text).map((a) => a.url)).toEqual(['https://x.com/plan.pdf', 'https://x.com/site.jpg']);
		});

		it('shows each address once and skips ordinary pages', () => {
			const text = 'https://x.com/a.png https://example.com https://x.com/a.png';
			expect(attachmentsIn(text)).toHaveLength(1);
		});

		it('shows at most a few under one message', () => {
			const text = Array.from({ length: 9 }, (_, i) => `https://x.com/${i}.png`).join(' ');
			expect(attachmentsIn(text)).toHaveLength(MAX_ATTACHMENTS);
		});

		it('finds nothing in a message without links', () => {
			expect(attachmentsIn('hello there')).toEqual([]);
		});
	});

	describe('linkLine', () => {
		it('puts what it is first, then the address on its own line', () => {
			expect(linkLine('https://x.com/a.pdf', '  Meeting   notes ')).toBe('Meeting notes\nhttps://x.com/a.pdf');
		});

		it('is just the address when nothing is said about it', () => {
			expect(linkLine('https://x.com/a.pdf', '   ')).toBe('https://x.com/a.pdf');
		});
	});
});
