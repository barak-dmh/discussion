/** The emojis offered in the message box, and the ones this person used last. */

export interface EmojiGroup {
	/** English label; also the translation key. */
	label: string;
	icon: string;
	emojis: string[];
}

const group = (label: string, icon: string, emojis: string): EmojiGroup => ({
	label,
	icon,
	emojis: emojis.split(' '),
});

export const EMOJI_GROUPS: EmojiGroup[] = [
	group(
		'Smileys',
		'😀',
		'😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤗 🤭 🤫 🤔 🤨 😐 😑 😶 😏 😒 🙄 😬 😴 😪 😷 🤒 🤕 🤢 🤯 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😲 😳 🥺 😢 😭 😱 😓 😩 😫 🥱 😤 😠 😡 🤬 💀 👻 🤖 🙈 🙉 🙊',
	),
	group(
		'People',
		'👍',
		'👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 👋 🖐️ 👏 🙌 👐 🤲 🙏 🤝 💪 ✍️ 👀 🧠 🙋 🙋‍♀️ 🙋‍♂️ 🤷 🤷‍♀️ 🤷‍♂️ 🤦 🤦‍♀️ 🤦‍♂️ 💁 🙆 🙅 🏃 🚶 💃 🕺 👶 👧 👦 👩 👨 👵 👴 👪 👥',
	),
	group(
		'Hearts and symbols',
		'❤️',
		'❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💖 💘 💯 ✅ ☑️ ❌ ❓ ❗ ⚠️ ⛔ 🚫 💬 💭 💡 🔥 ✨ ⭐ 🌟 💥 💤 🎯 📌 📣 🔔 🔒 🔑 ➕ ➖ ➡️ ⬅️ ⬆️ ⬇️ 🔴 🟠 🟡 🟢 🔵 🟣 🕊️ ☮️',
	),
	group(
		'Nature and food',
		'🌿',
		'🌿 🌱 🌳 🌵 🌷 🌹 🌻 🌸 🍀 🍂 🌍 🌞 🌙 🌈 ☁️ 🌧️ ⛈️ ❄️ 🌊 🐶 🐱 🐭 🐰 🦊 🐻 🐼 🦁 🐮 🐸 🐵 🐔 🐦 🦋 🐝 🐢 🐟 🍎 🍋 🍉 🍇 🍓 🥑 🍅 🥕 🍞 🧀 🍳 🥗 🍕 🍔 🍟 🧆 🍦 🍰 🍪 🍫 ☕ 🍵 🥤 🍷 🍺',
	),
	group(
		'Activities and objects',
		'🎉',
		'🎉 🎊 🎈 🎁 🎂 🏆 🥇 🥈 🥉 ⚽ 🏀 🎾 🏊 🚴 🧘 🎮 🎲 🎨 🎭 🎬 🎵 🎸 🎤 📷 📱 💻 ⌚ ⏰ ⏳ 📅 📈 📉 📊 📝 📎 📚 📖 ✏️ 📧 📦 🔍 🔧 🔨 💰 💳 🗳️ ⚖️ 🏠 🏫 🏢 🏥 🚗 🚌 🚲 🚆 ✈️ 🚀 ⛺ 🏖️',
	),
];

const RECENT_KEY = 'chat-recent-emojis';
const RECENT_MAX = 24;

/** The list with `emoji` moved to the front, without repeats. */
export function withRecent(recent: string[], emoji: string): string[] {
	return [emoji, ...recent.filter((e) => e !== emoji)].slice(0, RECENT_MAX);
}

export function loadRecent(): string[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');

		return Array.isArray(saved) ? saved.filter((e) => typeof e === 'string').slice(0, RECENT_MAX) : [];
	} catch {
		return [];
	}
}

export function saveRecent(recent: string[]): void {
	try {
		localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
	} catch {
		// Storage is full or blocked: the list just starts empty next time.
	}
}

/**
 * Puts text where the cursor is, replacing any selection. The `input` event lets
 * Svelte's `bind:value` see it. Does nothing when the text would not fit.
 */
export function insertAtCursor(el: HTMLTextAreaElement, snippet: string): boolean {
	const { selectionStart: start, selectionEnd: end, maxLength } = el;
	if (maxLength >= 0 && el.value.length - (end - start) + snippet.length > maxLength) return false;
	el.setRangeText(snippet, start, end, 'end');
	el.dispatchEvent(new Event('input', { bubbles: true }));

	return true;
}
