# Discussion

A chat app with communities, groups and structured discussions.

**Just want to try it?** Open <https://freedi-test-chat.web.app> and sign in with Google.

## Run it on your computer

The app on your computer uses a Firebase project of your own. It's free, and nothing you do
there can harm anyone else. You do this part once.

You need [Node 22 or newer](https://nodejs.org), [Git](https://git-scm.com), and a Google account.

### 1. Get the code

1. Make your own copy on GitHub: open <https://github.com/delib-org/discussion/fork> and
   click **Create fork**.

2. Download your copy. Replace `YOUR-NAME` with your GitHub user name:

   ```
   git clone https://github.com/YOUR-NAME/discussion.git
   cd discussion
   npm install
   ```

### 2. Create your Firebase project

1. Open <https://console.firebase.google.com> and create a new project. Any name works, for
   example `my-chat`. You don't need Google Analytics. Don't use a project that another app uses.

2. Turn on Google sign-in: open **Authentication**, click **Get started**, choose **Google**,
   switch it on, choose your email, and save.

3. Download your key: click the gear, then **Project settings**, then **Service accounts**,
   then **Generate new private key**.

4. Move the file you downloaded into the `discussion` folder.

   This file is the password to your project. Don't send it to anyone, and never add it to Git.

### 3. Connect and start

1. Connect the app to your project. If a browser window opens, sign in with the same Google account:

   ```
   npm run setup
   ```

2. Start the app:

   ```
   npm start
   ```

3. Open <http://localhost:3005>. When you change the code, the page updates by itself.

From now on you only need `npm start`. It also brings in the newest version from the team.

### If you see an old version

Stop the app with Ctrl+C. In the `discussion` folder, run these once:

```
git switch main
git pull --no-rebase https://github.com/delib-org/discussion.git main
npm install
npm start
```

**To chat with yourself**, open the app in a second browser, or in a private window, and sign in
with another Google account.

### What is different in your own project

These need Cloud Functions, which a free project doesn't have. Try them on the
[test site](https://freedi-test-chat.web.app):

- AI summaries and suggested revisions
- scores that update after people vote or add evidence
- notifications in the bell (push messages for new group messages do work)
- private invite links to a question

## Make a change

1. Get the latest code:

   ```
   git switch main
   git pull --no-rebase https://github.com/delib-org/discussion.git main
   npm install
   ```

2. Open a branch for your change. Replace `my-change` with a short name:

   ```
   git switch -c my-change
   ```

3. Change the code and look at the result in your browser.

4. Check that nothing broke:

   ```
   npm run lint
   npm test
   npm run check
   ```

   Warnings from `packages` and `functions` are fine: that code is copied from Freedi-app.
   `npm run lint -- --fix` repairs the simple mistakes for you.

5. Send it to your fork:

   ```
   git add .
   git commit -m "Say what you changed"
   git push -u origin my-change
   ```

6. Open your fork on GitHub, click **Compare & pull request**, and then **Create pull request**.

A maintainer reviews it. If they ask for a fix, change the code on the same branch and repeat
steps 4 and 5 (`git push` is enough the second time). The pull request updates by itself.

Make one pull request for each change. Small ones get merged faster.

Found a bug? [Open an issue](https://github.com/delib-org/discussion/issues/new) and say
what you did, what happened and what you expected.

## Where things are

| Folder | What is in it |
|---|---|
| `apps/chat/src/routes` | The screens. The folder name is the web address. |
| `apps/chat/src/lib/components` | The parts that screens are built from |
| `apps/chat/src/lib/server` | Code that reads and writes the database |
| `dev-project` | Database rules for developers' own projects |
| `packages` | Code copied from Freedi-app. Don't change it here. |
| `functions/src/chat` | A copy of the chat's background functions. The ones that run are in [Freedi-app](https://github.com/delib-org/Freedi-app). |

## If something goes wrong

| What you see | What to do |
|---|---|
| `There is no key file yet` | Do "Create your Firebase project", steps 3 and 4 |
| `Google sign-in is not turned on yet` | Do "Create your Firebase project", step 2, and run `npm run setup` again |
| The app looks old, or a fix is missing | Do "If you see an old version" above |
| `Port 3005 is already in use` | The app is already running in another window. Close that one. |
| `Cannot find package` or `Cannot find module` | Run `npm install` again |
| `The query requires an index` | The database is still getting ready. Wait 5 minutes and reload the page. |
| Anything else in `npm run setup` | Run it again. It's safe to repeat. |

## For maintainers

- **Update the test site:** on an up-to-date `main`, run `npm run deploy:site`. You need the
  Firebase CLI and access to the `freedi-test` project. It deploys only the chat site and its
  own function, `chatTestSite`. It doesn't touch Freedi-app's functions or the database rules.
- **Work without the shared database:** start the emulators from Freedi-app (`npm run deve`),
  then run `npm run dev:emulators` here.
