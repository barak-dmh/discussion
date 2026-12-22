/** What each messenger screen shows. The browser keeps these in memory (`$lib/screens.ts`). */
import { error } from '@sveltejs/kit';
import { loadBranch, loadCommunity, loadGroup, loadMyChats, loadMyCommunities } from './groups';

const loaders = {
	chats: async (uid: string) => ({ chats: await loadMyChats(uid) }),
	communities: async (uid: string) => ({ communities: await loadMyCommunities(uid) }),
	c: (uid: string, id: string) => loadCommunity(id, uid),
	// No writes here: screens are also loaded ahead, and that must not mark the
	// group as read. The page posts `?/seen` once shown.
	g: (uid: string, id: string) => loadGroup(id, uid),
	b: (uid: string, id: string) => loadBranch(id, uid),
};

type Loaders = typeof loaders;
type Shown<K extends keyof Loaders> = Awaited<ReturnType<Loaders[K]>> & { uid: string };

export interface Screens {
	chats: Shown<'chats'>;
	communities: Shown<'communities'>;
	[community: `c/${string}`]: Shown<'c'>;
	[group: `g/${string}`]: Shown<'g'>;
	[branch: `b/${string}`]: Shown<'b'>;
}

/** `key` is `chats`, `communities`, `c/<id>`, `g/<id>` or `b/<message id>`. */
export async function loadScreen(key: string, uid: string): Promise<{ uid: string }> {
	const [kind, id = '', ...rest] = key.split('/');
	const needsId = kind === 'c' || kind === 'g' || kind === 'b';
	if (!Object.hasOwn(loaders, kind) || rest.length > 0 || needsId !== Boolean(id)) throw error(404, 'Not found');

	return { ...(await loaders[kind as keyof Loaders](uid, id)), uid };
}
