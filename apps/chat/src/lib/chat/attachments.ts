/**
 * Links in a message that point at a picture or a file. The message keeps the
 * address as written; these only decide what is shown under it: the picture
 * itself, or a small card with the file's name and the site it is on.
 */
import { linksIn } from './links';

export type FileKind = 'pdf' | 'doc' | 'sheet' | 'slides' | 'drive' | 'archive' | 'audio' | 'video' | 'image';

export type Attachment =
	| { type: 'image'; url: string }
	| { type: 'file'; url: string; kind: FileKind; name: string; site: string };

/** At most this many pictures and cards under one message. */
export const MAX_ATTACHMENTS = 4;

const IMAGE = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;

const BY_EXTENSION: [RegExp, FileKind][] = [
	[/\.pdf$/i, 'pdf'],
	[/\.(docx?|odt|rtf|txt|pages)$/i, 'doc'],
	[/\.(xlsx?|ods|csv|numbers)$/i, 'sheet'],
	[/\.(pptx?|odp|key)$/i, 'slides'],
	[/\.(zip|rar|7z|tar|gz)$/i, 'archive'],
	[/\.(mp3|wav|m4a|ogg|flac)$/i, 'audio'],
	[/\.(mp4|mov|webm|mkv|avi)$/i, 'video'],
];

/** Google's own documents have no file name in their address. */
const GOOGLE: [RegExp, FileKind, string][] = [
	[/^docs\.google\.com\/document\//, 'doc', 'Google Docs'],
	[/^docs\.google\.com\/spreadsheets\//, 'sheet', 'Google Sheets'],
	[/^docs\.google\.com\/presentation\//, 'slides', 'Google Slides'],
	[/^docs\.google\.com\/forms\//, 'doc', 'Google Forms'],
	[/^drive\.google\.com\//, 'drive', 'Google Drive'],
];

const SHARING_SITES: [RegExp, string][] = [
	[/(^|\.)dropbox\.com$/, 'Dropbox'],
	[/(^|\.)onedrive\.live\.com$|^1drv\.ms$|\.sharepoint\.com$/, 'OneDrive'],
];

function site(url: URL): string {
	return url.hostname.replace(/^www\./, '');
}

/** The last part of the address, as people would read it. */
function fileName(url: URL): string {
	const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
	try {
		return decodeURIComponent(last);
	} catch {
		return last;
	}
}

/** What one address points at, or null for an ordinary web page. */
export function attachmentOf(address: string): Attachment | null {
	let url: URL;
	try {
		url = new URL(address);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

	const host = site(url);
	const where = host + url.pathname;
	for (const [pattern, kind, name] of GOOGLE) {
		if (pattern.test(where)) return { type: 'file', url: address, kind, name, site: host };
	}

	const name = fileName(url);
	// Only a picture on a secure address is shown: an http one would make the page insecure.
	if (IMAGE.test(url.pathname)) {
		return url.protocol === 'https:'
			? { type: 'image', url: address }
			: { type: 'file', url: address, kind: 'image', name, site: host };
	}
	for (const [pattern, kind] of BY_EXTENSION) {
		if (pattern.test(url.pathname)) return { type: 'file', url: address, kind, name, site: host };
	}
	for (const [pattern, label] of SHARING_SITES) {
		if (pattern.test(url.hostname)) return { type: 'file', url: address, kind: 'drive', name: name || label, site: host };
	}

	return null;
}

/** The pictures and files a message links to, each once, in the order written. */
export function attachmentsIn(text: string): Attachment[] {
	const seen = new Set<string>();
	const found: Attachment[] = [];
	for (const part of linksIn(text)) {
		if (part.type !== 'link' || seen.has(part.url)) continue;
		seen.add(part.url);
		const attachment = attachmentOf(part.url);
		if (attachment) found.push(attachment);
		if (found.length === MAX_ATTACHMENTS) break;
	}

	return found;
}

/** The text the 📎 window puts in the message: what it is, then the address on a line of its own. */
export function linkLine(address: string, title: string): string {
	const what = title.replace(/\s+/g, ' ').trim();

	return what ? `${what}\n${address}` : address;
}
