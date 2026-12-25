/** Which way the screen moves: deeper slides in, back slides out, tabs only fade. */
export type Motion = 'forward' | 'back' | 'fade';

/** How deep a screen is. Anything not listed is one step below the tabs. */
const DEPTHS: [RegExp, number][] = [
	[/^\/(chats|communities|questions|signin)?$/, 0],
	[/^\/g\/[^/]+\/(info|search|b\/[^/]+)$/, 3],
	[/^\/u\//, 4],
	[/^\/(g|q)\//, 2],
	[/^\/c\/[^/]+\/new-group$/, 2],
	[/^\/settings\/./, 2],
];

const depthOf = (path: string): number => DEPTHS.find(([pattern]) => pattern.test(path))?.[1] ?? 1;

/** `delta` is how far the browser's own back or forward button went. */
export function motionBetween(from: string, to: string, delta?: number): Motion {
	const deeper = depthOf(to) - depthOf(from);
	if (deeper !== 0) return deeper > 0 ? 'forward' : 'back';
	if (depthOf(to) === 0) return 'fade';

	return (delta ?? 1) > 0 ? 'forward' : 'back';
}
