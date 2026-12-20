# Discussion

A chat app with communities, groups and structured discussions.

**Just want to try it?** Open <https://freedi-test-chat.web.app> and sign in with Google.

## Run it on your computer

You need [Node 22 or newer](https://nodejs.org) and [Git](https://git-scm.com).

1. Make your own copy on GitHub: open <https://github.com/delib-org/discussion/fork> and
   click **Create fork**.

2. Download your copy. Replace `YOUR-NAME` with your GitHub user name:

   ```
   git clone https://github.com/YOUR-NAME/discussion.git
   cd discussion
   npm install
   ```

3. Ask Tal for the file `freedi-test-key.json` and put it in the `discussion` folder.

   This file is a password. Don't post it in a chat group, and never add it to Git.

4. Start the app:

   ```
   npm start
   ```

5. Open <http://localhost:3005>. When you change the code, the page updates by itself.

The whole team shares one test database. What you write on your computer also appears
on the test site and on everyone else's screen. Use only made-up content, and don't
delete things that other people made.

## Make a change

1. Get the latest code. On your fork's GitHub page click **Sync fork**, then **Update branch**.
   Then, on your computer:

   ```
   git switch main
   git pull
   npm install
   ```

2. Open a branch for your change. Replace `my-change` with a short name:

   ```
   git switch -c my-change
   ```

3. Change the code and look at the result in your browser.

4. Check that nothing broke:

   ```
   npm test
   npm run check
   ```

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
| `packages` | Code copied from Freedi-app. Don't change it here. |
| `functions/src/chat` | A copy of the chat's background functions. The ones that run are in [Freedi-app](https://github.com/delib-org/Freedi-app). |

## If something goes wrong

| What you see | What to do |
|---|---|
| `freedi-test-key.json is missing` | Do step 3 of "Run it on your computer" |
| `Port 3005 is already in use` | The app is already running in another window. Close that one. |
| `Cannot find package` or `Cannot find module` | Run `npm install` again |

## For maintainers

- **Update the test site:** on an up-to-date `main`, run `npm run deploy:site`. You need the
  Firebase CLI and access to the `freedi-test` project. It deploys only the chat site and its
  own function, `chatTestSite`. It doesn't touch Freedi-app's functions or the database rules.
- **Work without the shared database:** start the emulators from Freedi-app (`npm run deve`),
  then run `npm run dev:emulators` here.
