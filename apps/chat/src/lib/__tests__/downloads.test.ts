import { describe, expect, it } from 'vitest';
import { desktopVersion, isNewer, isPutOff, platformOf, platformsFor, putOff, versionInTag } from '../downloads';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

describe('platformOf', () => {
	it.each([
		['mac', MAC, 0],
		['ios', MAC, 5], // iPad
		['ios', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5],
		['windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10],
		['android', 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5],
		[null, 'Mozilla/5.0 (X11; Linux x86_64)', 0],
	])('%s', (platform, userAgent, touchPoints) => {
		expect(platformOf(userAgent, touchPoints)).toBe(platform);
	});
});

it('offers the app of this device first, and all of them once', () => {
	expect(platformsFor('android')).toEqual(['android', 'mac', 'windows', 'ios']);
	expect(platformsFor(null)).toHaveLength(4);
});

describe('a new version of the desktop app', () => {
	it('reads the version from the release address and from the app', () => {
		expect(versionInTag('https://github.com/delib-org/discussion/releases/tag/desktop-v0.2.10')).toBe('0.2.10');
		expect(versionInTag('https://github.com/delib-org/discussion/releases/tag/other-v9.0.0')).toBeNull();
		expect(desktopVersion('Mozilla/5.0 (Macintosh) WizCol-Chat/0.1.0 Chrome/156.0.0.0 Electron/45.8.2 Safari/537.36')).toBe('0.1.0');
		expect(desktopVersion(MAC)).toBeNull();
	});

	it('compares by number, not by letter', () => {
		expect(isNewer('0.10.0', '0.9.9')).toBe(true);
		expect(isNewer('1.0.0', '0.9.9')).toBe(true);
		expect(isNewer('0.1.0', '0.1.0')).toBe(false);
		expect(isNewer('0.1.9', '0.2.0')).toBe(false);
	});

	it('stays away for a week, but not for the version after it', () => {
		const stored = putOff('0.2.0', 1000);
		const day = 24 * 60 * 60 * 1000;
		expect(isPutOff(stored, '0.2.0', 1000 + 6 * day)).toBe(true);
		expect(isPutOff(stored, '0.2.0', 1000 + 8 * day)).toBe(false);
		expect(isPutOff(stored, '0.3.0', 1000)).toBe(false);
		expect(isPutOff(null, '0.2.0', 1000)).toBe(false);
	});
});
