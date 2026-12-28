/** The apps for computers and phones, offered on `/download`. */

export type Platform = 'mac' | 'windows' | 'android' | 'ios';

/** The page of the newest release. */
export const NEWEST_RELEASE = 'https://github.com/delib-org/discussion/releases/latest';
const RELEASE = `${NEWEST_RELEASE}/download`;

/** The newest installers. `.github/workflows/desktop.yml` publishes them under these names. */
export const INSTALLERS = {
	mac: `${RELEASE}/WizCol-Chat-mac.dmg`,
	windows: `${RELEASE}/WizCol-Chat-win.exe`,
} as const;

/** What this device is; null for one we have no app for, such as Linux. */
export function platformOf(userAgent: string, touchPoints = 0): Platform | null {
	if (/android/i.test(userAgent)) return 'android';
	if (/iphone|ipad|ipod/i.test(userAgent)) return 'ios';
	// An iPad says it is a Mac, but no Mac has a touch screen.
	if (/macintosh/i.test(userAgent)) return touchPoints > 1 ? 'ios' : 'mac';

	return /windows/i.test(userAgent) ? 'windows' : null;
}

/** The version in an address that ends in a tag like `desktop-v0.1.0`. */
export const versionInTag = (address: string): string | null => /\/desktop-v(\d+\.\d+\.\d+)$/.exec(address)?.[1] ?? null;

/** The version of the desktop app that shows this page. Null in a browser, and in an app run from its source. */
export const desktopVersion = (userAgent: string): string | null =>
	/\bWizCol-Chat\/(\d+\.\d+\.\d+)/.exec(userAgent)?.[1] ?? null;

export function isNewer(version: string, than: string): boolean {
	const [a, b] = [version, than].map((v) => v.split('.').map(Number));
	const differs = a.findIndex((part, i) => part !== b[i]);

	return differs >= 0 && a[differs] > b[differs];
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** What to remember when someone does not want this version now. */
export const putOff = (version: string, now: number): string => `${version} ${now + WEEK_MS}`;

/** For a week, and only for that version. */
export function isPutOff(stored: string | null, version: string, now: number): boolean {
	const [putOffVersion, until] = stored?.split(' ') ?? [];

	return putOffVersion === version && now < Number(until);
}

const ALL: Platform[] = ['mac', 'windows', 'android', 'ios'];

/** This device's own app first. */
export const platformsFor = (mine: Platform | null): Platform[] =>
	mine ? [mine, ...ALL.filter((platform) => platform !== mine)] : ALL;
