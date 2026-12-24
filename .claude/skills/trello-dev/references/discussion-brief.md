# Sub-agent briefs for the discussion app

These replace templates 1 and 2 of `~/.claude/skills/parallel-work/references/agent-brief.md`.
Fill every `<...>`. The agent has no memory of the conversation; what you leave out it guesses.

## House rules (paste into both briefs)

- Svelte 5 runes (`$state`, `$derived`, `$props`), TypeScript, no `any`.
- Browser code never writes to Firestore. Writes go through `/api/*` or form actions and
  `src/lib/server/` (admin SDK), which check who the person is and what they may do.
- Do not edit `packages/` or `functions/` (copies from Freedi-app).
- UI text goes through `$t('English text')`; the English text is the key. New keys get a
  translation in all six files of `src/lib/i18n-local/` (ar, de, es, fa, he, nl).
- Colours and spacing come from `src/styles/tokens.scss`, light and dark. Logical CSS
  properties (`inset-inline-end`), because Hebrew and Arabic are right to left.
- Line icons come from `components/messenger/Icon.svelte`; no emoji as icons in new UI.
- Logic goes in a plain `.ts` file with a vitest test in `__tests__/` beside it.
- Comments and commit messages are plain English. Volunteers and novices read this code.

## 1. Implementer

`Agent({ subagent_type, model: "sonnet", isolation: "worktree", prompt })`

```
You are implementing <N task(s), in order> for the discussion chat app (SvelteKit 2, Svelte 5,
SCSS, Firebase admin on the server, vitest), alone, in your own git worktree.

## The task(s)
Task <shortLink>: <card name>
<description, checklist, comments; translated if needed>

## What Tal agreed
- <decision>

## Scope
Likely files (verify first): <paths>
Out of scope: <what not to touch>

## First
git checkout -b feat/<slug> main
bash ~/.claude/skills/parallel-work/scripts/prep-worktree.sh "$PWD"
cp /Users/talyaron/Documents/discussion/apps/chat/.env.local apps/chat/.env.local
"(skip) missing" lines are harmless. If the install fails, stop and report.

## House rules
<paste>

## Definition of done
1. Each task works as described, with tests for new logic.
2. From the worktree root, one after another, paste the tail of each:
   npm run lint / npm test / npm run check / npm run build
   While iterating run only your files: npx vitest run <paths> in apps/chat. Leave no watcher
   running. A failure you call pre-existing must be shown red on main in a throwaway
   worktree, never with git stash.
3. One commit per task: feat|fix(chat): ... (Trello <shortLink>). Add only your files.
   Do NOT push, deploy, run `npm start`, stop the emulators, or touch
   /Users/talyaron/Documents/discussion (the shared main tree).
4. Report: worktree path, branch, shas; what the user now sees; files; check results;
   needs deploying or not; anything you could not do or decided alone.
```

## 2. Reviewer

`Agent({ subagent_type: "qa-code-auditor", model: "sonnet", effort: "low", prompt })`, no
isolation. Give it the task and Tal's decisions, not your opinion.

```
Review one finished task in the discussion chat app. Read only; change nothing.
Worktree: <path>   Diff: git -C <path> diff main...HEAD

## The task
<card, spec, Tal's decisions>

## House rules
<paste>

Answer briefly, with file:line evidence:
1. Does the diff do what the card says? What is missing?
2. House-rule violations.
3. Behaviour risks: a race, a missing error path, someone seeing or changing what they may
   not, a regression in another screen that uses the same code.
4. Do the tests exercise the behaviour, or only mirror the code?
Last line: APPROVE, or FIX with the blocking items only. No style preferences.
```
