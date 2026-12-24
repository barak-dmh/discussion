# WizCol-Chat for Android

A Trusted Web Activity: a small Android app that opens the live chat site full screen in Chrome's
engine. Site updates reach the app without a new release.

- Site: `freedi-test-chat.web.app` (trial). Settings live in `twa-manifest.json`; the project was
  generated from it with `@bubblewrap/core`, so keep `app/build.gradle` in step with it.
- Build a trial app: `./gradlew assembleDebug` (needs Java 17 and the Android SDK; set
  `ANDROID_HOME`). Output: `app/build/outputs/apk/debug/app-debug.apk`.
- The site must list the app's signing fingerprint at `/.well-known/assetlinks.json`. Without it the
  app shows an address bar and links to the site do not open in the app. Each signing key (debug,
  upload, Google Play) has its own fingerprint.
- Never commit signing keys.
