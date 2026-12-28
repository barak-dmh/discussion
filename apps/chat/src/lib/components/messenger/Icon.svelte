<script lang="ts" module>
	/** Simple line icons drawn for this app (24×24, stroke = currentColor). */
	const PATHS = {
		back: 'M15 5l-7 7 7 7',
		search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
		plus: 'M12 5v14M5 12h14',
		send: 'M3.5 20.5l18-8.5-18-8.5v6.6l11 1.9-11 1.9v6.6z',
		check: 'M5 12.5l4.5 4.5L19 7.5',
		checks: 'M2 12.5l4.5 4.5L16 7.5M9.5 15.5L11 17l9.5-9.5',
		clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 1.5',
		reply: 'M10 8L5 12.5 10 17M5.5 12.5H14a5 5 0 0 1 5 5V19',
		branch: 'M6 4v8a5 5 0 0 0 5 5h8M14.5 12.5L19 17l-4.5 4.5',
		chats: 'M4 5h16v11H9l-5 4V5z',
		community: 'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM15.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M13 14.3c.8-.2 1.6-.3 2.5-.3 3 0 5.5 2 5.5 5',
		close: 'M6 6l12 12M18 6L6 18',
		paperclip: 'M16.5 8l-7 7a1.8 1.8 0 0 0 2.5 2.5l7.2-7.2a3.8 3.8 0 0 0-5.4-5.4L6.6 12a5.8 5.8 0 0 0 8.2 8.2l5.2-5.2',
		link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
		qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM20 14v2M18 18h2v2M14 20h1',
		exit: 'M14 5h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
		megaphone: 'M4 10v4h3l7 4V6L7 10H4zM17 9.5a3.5 3.5 0 0 1 0 5',
		smile: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 10v.01M15 10v.01M8.5 14c1.8 2.4 5.2 2.4 7 0',
		edit: 'M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1zM14 7l3 3',
		trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v6M13.5 11v6',
		eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
		eyeOff: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4 4l16 16',
		flag: 'M6 21V4M6 5h11l-2.5 4L17 13H6',
		copy: 'M9 9h10v11H9zM15 9V4H5v11h4',
		bell: 'M6 9a6 6 0 0 1 12 0c0 5.5 2.5 8 2.5 8h-17S6 14.5 6 9zM10 20a2.3 2.3 0 0 0 4 0',
		bellOff: 'M6 9a6 6 0 0 1 12 0c0 5.5 2.5 8 2.5 8h-17S6 14.5 6 9zM10 20a2.3 2.3 0 0 0 4 0M4 4l16 16',
		chevron: 'M9 5l7 7-7 7',
		settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
	} as const;

	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	let {
		name,
		size = 24,
		label,
		flipInRtl = false,
		filled = false,
	}: { name: IconName; size?: number; label?: string; flipInRtl?: boolean; filled?: boolean } = $props();
</script>

<svg
	class="icon"
	class:icon--flip={flipInRtl}
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill={filled ? 'currentColor' : 'none'}
	stroke="currentColor"
	stroke-width="1.9"
	stroke-linecap="round"
	stroke-linejoin="round"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
>
	<path d={PATHS[name]} />
</svg>

<style>
	.icon {
		flex: none;
		display: block;
	}
	:global([dir='rtl']) .icon--flip {
		transform: scaleX(-1);
	}
</style>
