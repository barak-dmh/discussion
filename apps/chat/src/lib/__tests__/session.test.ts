import { afterEach, describe, expect, it, vi } from 'vitest';

const channels: { onmessage?: () => void }[] = [];

describe('session changes', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('reach the other tabs, and not the tab where it happened', async () => {
		class FakeChannel {
			onmessage?: () => void;
			constructor() {
				channels.push(this);
			}
			postMessage() {
				channels.filter((c) => c !== this).forEach((c) => c.onmessage?.());
			}
		}
		vi.stubGlobal('window', { BroadcastChannel: FakeChannel });
		vi.stubGlobal('BroadcastChannel', FakeChannel);
		const tab = async () => {
			vi.resetModules();
			const session = await import('../session');
			const heard = vi.fn();
			session.onSessionChange(heard);

			return { session, heard };
		};
		const a = await tab();
		const b = await tab();
		a.session.tellOtherTabs();
		expect(a.heard).not.toHaveBeenCalled();
		expect(b.heard).toHaveBeenCalledOnce();
		b.session.sessionLost();
		expect(a.heard).not.toHaveBeenCalled();
		expect(b.heard).toHaveBeenCalledTimes(2);
	});
});
