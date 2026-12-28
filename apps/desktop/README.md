# WizCol-Chat for Mac and Windows

An Electron app that shows the live site, <https://freedi-test-chat.web.app>, in a window of its
own. Changes to the site reach it without a new version of the app.

- **Closing the window keeps the app running.** On a Mac the Dock icon stays, and a click on it
  brings the window back. On Windows the window is minimised, so the taskbar icon stays.
- **To really quit:** Cmd+Q on a Mac. On Windows, Ctrl+Q, or right-click the taskbar icon and
  choose **Quit WizCol-Chat**.
- **Sign-in goes through the browser**, because Google refuses to sign people in inside an app
  window. The site's `/desktop-signin` page hands the answer back with a `wizcol-chat://` link.
- **Notifications** come from the running app, not from web push, so there are none after quitting.

What the site can ask of the app is in `src/preload.cjs`, with its types in
`apps/chat/src/lib/desktop.ts`. The site must be deployed before an app that needs something new.

## Run and build

This folder is not one of the npm workspaces, so that a deploy does not download Electron.

```
cd apps/desktop
npm install
npm run start:emulators   # the chat from `npm run dev:emulators`
npm start                 # the live site
npm run smoke             # opens, closes and reopens the real app
npm run build:mac         # dist/WizCol-Chat-mac.dmg, for Apple and Intel chips
npm run build:win         # dist/WizCol-Chat-win.exe
```

`wizcol-chat://` links reach only a built app, so signing in works only there.

## Publish a version

People download it from the site's `/download` page, which links to the newest GitHub release.
Raise `version` in `package.json`, merge, and push a tag with the same number:

```
git tag desktop-v0.1.0 && git push origin desktop-v0.1.0
```

`.github/workflows/desktop.yml` then builds and tries it on a Mac and on Windows, and publishes it.
Keep other releases of this repo from being marked "latest", or the links break.

The installers are not signed, so a Mac and Windows warn about them; `/download` explains what to
click. Signing needs an Apple Developer ID and a Windows code-signing certificate.
The app does not update itself: a change in this folder needs a new download. The site tells people:
in an app older than the newest release it shows "A new version of the app is available"
(`DesktopUpdate.svelte`), within some hours of publishing. It knows the version from the browser
identification, `WizCol-Chat/0.1.0`, so keep `productName` as it is.
