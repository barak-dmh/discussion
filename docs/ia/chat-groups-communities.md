# IA spec: Groups and Communities in the chat app (v1 draft)

Status: draft for Tal's review, 2026-12-06. Nothing is built yet.
Source: MLP in the "אפליקציית דיון קהילתית" doc ("an app like WhatsApp: discussion groups, communities").
The doc names the two objects and nothing more, so everything below marked **[guess]** is my reading and needs a yes/no.

Design rule from Tal: the chat app will be **separated from Freedi-app** but keep **the same data structure**.
So this spec adds **no new collection and (almost) no new field**. Everything maps onto
`statements` + `statementsSubscribe` as Freedi already stores them, and the existing
`firestore.rules`, unread counter and push pipeline work unchanged. The UI can live in any repo.

---

## 1. Objects (one name per concept)

| UI name (he / en) | What it is | Stored as |
|---|---|---|
| קהילה / Community | A container of groups, with its own members. Like a WhatsApp community. | `statements/{id}`: `statementType: group`, `parentId: 'top'`, `topParentId: id` |
| קבוצה / Group | A chat room where members talk. Lives inside a community, or stands alone. | `statements/{id}`: `statementType: group`, `parentId: communityId` (or `'top'` when standalone) |
| קבוצת הכרזות / Announcements | The community's built-in group; every community member is in it; only admins post. **[guess]** | A Group created with the community. Needs one flag, see §6 Q3 |
| הודעה / Message | One line of chat in a group. | `statements/{id}`: `statementType: statement`, `parentId: groupId`, `replyTo` for a quoted reply |
| חבר/ה / Member | A person's place in a community or group, with a role. | `statementsSubscribe/{uid}--{statementId}`: `role: admin \| member \| waiting \| banned` |
| דיון / Discussion | A message promoted to a structured debate (question → options → strengthen/critique). Today's `apps/chat`. | Same tree: a `question` child of the group. **[guess]** — later phase |

Synonyms to avoid in UI, i18n keys and code: "space", "room", "channel", "chat" for a Group; "org" for a Community.
(`Organization` in shared-types is a Studio billing tenant, not a community.)

## 2. Hierarchy

**Change to `apps/chat/PLAN.md` §1.1:** that plan says to "drop the legacy `group` root type" and makes every
conversation root a `question` with `isRoot: true`. This spec brings `group` back, but only as the **container**
(Community, Group), never as a debate node. A `question` keeps its meaning from PLAN.md: inside a group it is a
Discussion (child of the group, `isRoot: false`); a public standalone question (`isRoot: true`) still works as today.
The containment table gains `group → group | statement | question`. PLAN.md should be updated to match once this is approved.


```
Community (group, parentId 'top')
├── Announcements (group)           ← everyone in the community, admins post
├── Group A (group)
│   ├── Message
│   ├── Message (replyTo → Message)
│   └── … (later) Discussion (question) → options → evidence
└── Group B (group, access: secret)
Standalone group (group, parentId 'top')  ← a group with no community, like a normal WhatsApp group
```

Depth is fixed at two container levels. A group inside a group is not allowed in v1. **[guess]**

## 3. Membership and access (reuses Freedi as is)

- Who may join is `membership.access` on the community or group, the same enum Freedi uses:
  - `openForRegistered`: any signed-in person with the link joins at once.
  - `moderated`: request to join, an admin approves (`role: waiting` → `member`).
  - `secret`: by invitation only.
- `accessScope` is set on every statement exactly as Freedi does, so the existing rules already keep a
  secret group's messages unreadable to non-members. (The current `apps/chat` uses its own
  `visibility` + `memberIds` and enforces private only on the server. Groups should use Freedi's model instead.)
- Joining a community makes you a member of the community and its Announcements group only.
  Other groups are listed; you join each one (open groups with one tap). **[guess, this is how WhatsApp works]**
- Community admin is admin of every group in it (Freedi's "host role at the top" rule already does this).
- Creator of a community or standalone group gets `role: admin`.

## 4. Screens (inventory)

| # | Screen | Route | Shows | Main actions |
|---|---|---|---|---|
| 1 | Chats (home) | `/` | Every group I'm in, newest activity first, unread badge per row, community name as a subtitle | Open group; New group; New community |
| 2 | Communities | `/communities` | Communities I'm in | Open community |
| 3 | Community | `/c/[id]` | Description, Announcements, my groups, other groups I can join | Join group; Create group (admins **[guess]**: or any member?); Invite link; Members |
| 4 | Group | `/g/[id]` | Flat message list, WhatsApp style, newest at bottom; composer | Send; Reply (quote); Mark messages → "Ask AI" (MLP item 4, separate thread) |
| 5 | Group info | `/g/[id]/info` | Name, description, members + roles, access | Invite link; Leave; Admin: approve requests, promote, remove, change access |
| 6 | New community / new group | `/new/community`, `/new/group?community=` | Name, description, image, access | Create |
| 7 | Join | `/join/[id]` (+ existing `/invite/[token]`) | What you are joining, who is in it | Join / Request to join |

Navigation: bottom tab bar with two tabs, **Chats** and **Communities**. Every screen has a back path to its parent
(Group → Community → Communities, or Group → Chats).

## 5. Task flows

1. **Start a community:** Communities → New community → name + access → lands in Community with Announcements already there → Invite link.
2. **Join by link:** open link → sign in with Google if needed → Join (or Request) → Community screen.
3. **Talk:** Chats → group with a badge → read → write. Badge clears on open (`seenMessageCount = descendantMessageCount`).
4. **Admin approves:** push "X asked to join" → Group info → Approve.

## 6. Data reads the UI needs (all existing indexes or one new one)

- Chats list: `statementsSubscribe where userId == me, statementType == group, orderBy lastUpdate desc`.
- Unread per row: `statement.descendantMessageCount − subscription.seenMessageCount` (server already maintains both).
- App badge (native wrapper): sum of the above over my subscriptions.
- Groups of a community: `statements where parentId == communityId, statementType == group`.
- Messages: `statements where parentId == groupId, orderBy createdAt` with a page limit.

## 7. Open questions for Tal

1. **Where to build:** inside `apps/chat` now (fast, keeps its SSR + auth) and move it with the split, or wait for the split repo? I recommend building on the data model now, with UI in `apps/chat`, because nothing here ties it to Freedi-app beyond `@freedi/shared-types`.
2. **Messages vs. dialectic replies:** in a group, are plain messages the default (WhatsApp) and the typed strengthen/critique tree something you open from a message? I assume yes.
3. **Announcements-only posting** needs one new optional field, e.g. `statementSettings.onlyAdminsPost: boolean`, in shared-types. OK to add?
4. **Who creates groups in a community:** admins only, or any member (WhatsApp lets admins choose)? I assume admins only in v1.
5. **Public communities:** should communities be discoverable/SEO like today's public questions, or always by link? I assume by link only.

---

## 8. What v1 builds (2026-12-06, in `apps/chat`)

Decisions taken while building, each reversible:

- **No standalone groups yet.** Every group lives in a community, so "group with `parentId: 'top'`" always means a Community. Standalone groups need a way to tell them from communities (a field in shared-types), so they wait.
- **Announcements needs no new field.** Its id is fixed: `<communityId>--announcements` (`announcementsIdOf`). Only admins post there; the server enforces it (all chat writes go through the server).
- **Two join choices:** "open" and "ask to join" (`Access.moderated`). An open community is `openForRegistered`; an open group stores no setting and inherits the community's scope. Invite-only (`secret`) waits for an invite flow.
- **Only community admins create groups.**
- **Opening a group marks it read** (`seenMessageCount = descendantMessageCount`); live messages while the page is open mark it again after 2 s.

Routes: `/chats`, `/communities`, `/new/community`, `/c/[id]`, `/c/[id]/new-group`, `/g/[id]`.
Code: `src/lib/groups/model.ts` (pure rules, tested), `src/lib/server/{groups,groupWrites,membershipActions}.ts`, `src/lib/groups/realtimeGroup.ts`.

Depends on Freedi's Cloud Functions in the shared Firebase project for `descendantMessageCount`, `lastChildUpdate` and `lastSubStatements` (unread badge, ordering, preview line).

## 9. Messenger look (2026-12-06)

The groups screens follow the layout people know from messaging apps, with the app's own name, icons and colours.

- All group screens live in the `(messenger)` route group and share one shell (`(messenger)/+layout.svelte`): an app bar on top, the content, and bottom tabs (Chats, Communities) on the two list screens. The URLs did not change.
- New screen: **Group info** at `/g/[id]/info` (description, community, invite link, members, exit). The conversation's title opens it.
- Conversation: bubbles with a tail on the first of a run, sender name and colour on others' messages, time inside the bubble, date chips, an "N unread messages" divider, a quoted message above a reply (swipe or hover to reply), a pill composer with a round send button.
- **Sent / Read** ticks on one's own messages. No new field: a message is "Read" when every other member's `lastReadTimestamp` is at or past it (`readByAllUpTo`).
- **Seen** is reported by the client (`?/seen` action) once the conversation is open, not by `load`, because link preloading runs `load` on hover.
- Text added for these screens that `@freedi/shared-i18n` does not have yet lives in `apps/chat/src/lib/i18n-local/` and is merged over the shared dictionary. Move it to the shared package when the split publishes it.

## Searching messages (2026-12-25)

- **Where:** the search on the Chats screen finds chats by name and, below them, messages in my groups. The search button in a group opens `/g/[id]/search`, for that group alone. Replies in branches are found too.
- A result opens the conversation at the message (`?m=<id>`). When it is older than the 100 messages the page loads, `/api/messages-from` brings everything from just before it up to now. In a branch, only the latest 100 replies can be opened at the exact place.
- **How:** Firestore has no text search, so `lib/server/messageSearch.ts` reads the newest messages and compares them: 2,000 in one group, or 300 in each of my 30 most active groups, and the replies under those. Older messages are not found. Every message read is billed, so the screen waits until the typing stops. Groups that outgrow this need a search service.
- Case, accents and Hebrew vowel points make no difference. At least two letters, at most 50 results, newest first.
- The server checks for every group that the person may read it. No new field and no new index.

## 10. Reply branches (2026-12-22)

A reply can go into a branch of its message, so a side talk does not fill the group's chat.

- Screen: `/g/[id]/b/[message]`, the message on top and its replies below. In the group, only an "N replies" link shows under the message. One level: no branch inside a branch.
- Stored as an ordinary message with `parentId: <messageId>`. Who may read, reply and react is the same as in the group.
- **`parents` holds only the message, not the group.** Freedi's functions add one unread message at every id in `parents`, and a branch reply must not make the whole group unread. So a query on `parents` of the group does not find branch replies; go through `parentId`.
- The number of replies is the message's own `descendantMessageCount`.
- Notices go to whoever wrote the message or replied to it. On the shared projects Freedi's functions do this already; on a developer's own project, `branchNotices.ts` does. Leaving the group ends them.
- **Bell in the branch's bar** (2026-12-24): Instant (the default), Once a day or Off, for that branch only. Saved as `notificationFrequency` on the person's subscription to the message, through `/api/branch-follow`. Once a day holds push and email for Freedi's daily summary; the notice inside the app still comes at once. A developer's own project has no daily summary, so there it only stops the push.
- Freedi's notices and pushes link to `/q/<id>` and `/statement/<id>`; both lead to the right group or branch.

## 11. Editing a message (2026-12-24)

- **Who:** only the writer, of their own message, at any time. Not admins, not anyone else.
- **Where:** group chats (`/g/[id]`) and reply branches (`/g/[id]/b/[message]`). Not the `/q` question pages.
- **How:** the "Edit" pencil next to a message (or in the reaction bar on touch) puts the text in the composer under an "Editing message" bar. Save (the check button or Enter) writes it; ✕ or Esc cancels and empties the box. Empty text is refused.
- **Server:** form action `?/edit` on both pages → `editMessage()` in `lib/server/messageEdit.ts`. It re-checks that the message belongs to the group (or one of its branches), that the caller wrote it, and that they may still post there.
- **Data:** `statement` gets the new text; new optional field `editedAt` (ms, in `packages/shared-types`) is set, which shows a small "edited" label next to the time. `lastUpdate` is not used for this because replies and counters bump it too. If the message is the group's latest, `lastSubStatements[0]` is updated so the chat-list preview matches.
- Quotes (`replyTo`) in other messages keep the text as it was when they were written.

## 12. Deleting a message (2026-12-24)

- **Who / where:** as editing: only the writer, any time, in groups and branches, not `/q`.
- **How:** a trash button next to Edit (and in the reaction bar on touch) opens an in-app "Delete this message?" dialog (Delete / Cancel). Form action `?/delete` → `deleteMessage()` in `lib/server/messageEdit.ts`.
- **Soft delete:** the message stays in place for everyone as a greyed "This message was deleted", with no reactions, reply, edit, delete or branch-open button. Its reply branch stays; the branch screen shows the placeholder as its top message. Deleted messages cannot be edited or deleted again (409).
- **Data:** new optional `Statement.deletedAt` (ms; `hide` was not reused, it removes the message from the conversation entirely). The stored `statement` is emptied, and `reactions`, `editedAt` and `replyTo` are removed.
- **Copies of the text** are wiped too: `replyTo.statement` in messages that quoted it, the group's `lastSubStatements` entry (the chat list falls back to the description), and in-app notices (`text`, `parentStatement`). A push notification that was already delivered cannot be taken back.

## 13. Agree or disagree with a message (2026-12-24)

- **Who / where:** whoever may react, on any message in a group (Announcements too) or a branch, except their own and deleted ones. One vote each; the same choice again takes it back.
- **How:** "I agree" / "I disagree" on top of the reaction bar. Under a message that has votes, everyone sees the two numbers, live.
- **Numbers only.** The screen never says who voted. This is not secrecy: Freedi's rules let any signed-in person read a rating, so do not call it anonymous. The rating is stored without the voter's e-mail address.
- **Data:** an ordinary rating, `evaluations/{uid}--{messageId}` with 1 or -1. No new field. The counts are `evaluation.numberOfProEvaluators` and `numberOfConEvaluators` on the message, kept by Freedi's `newEvaluation` / `updateEvaluation` / `deleteEvaluation`; on a developer's own project `countVote` in `withoutFunctions.ts` does it.
- A vote is not a message: no unread count, no change of order in the chat list, no notice. (Freedi's rating notices are only for options.)
- `POST /g/[id]/vote` gets the vote itself, not a toggle, so a request that arrives twice changes nothing.
- Editing a message keeps its votes.

## 14. Invite links and QR codes (2026-12-24)

"Invite with a link or QR code" (community screen, group info) shows a QR code, the link, Share, Copy and, for admins, Reset.

- `/join/[token]` shows what the link is to. One press signs in with Google when needed and joins.
- **An invite is the approval.** It lets people straight in, also where joining needs an admin. An invite to a group joins its community and Announcements too, and approves requests that were waiting. A ban is never undone.
- **Who gets such a link** (`canInviteDirectly`): someone who could let people in anyway. A community admin always; a member only when everything the link opens is open. Others get the plain `/c/<id>` or `/g/<id>` link, where people ask to join.
- One link per community or group, with no end date, until an admin resets it. Then the old link and QR stop working.
- Stored in `chatInvites/{statementId}`: written and read only by the server, because the token is the permission. The older `/invite/[token]` is for private question pages.

## 15. Tagging a person with @ (2026-12-25)

- **Where:** groups, Announcements and reply branches, in new and edited messages. Typing `@` lists the group's members; the arrow keys, Enter, Tab or a tap choose one. A member's full name typed by hand tags too. Only members can be tagged, and there is no "everyone".
- **Data:** new optional field `Statement.mentions` (`{ uid, name }[]`, in `packages/shared-types`). The text keeps `@Name` as written. The server keeps only active members whose name is in the text (`checkMentions`). Deleting the message removes the field.
- **Notice:** the chat's server writes it on every project (`lib/server/mentions.ts`), at `inAppNotifications/<uid>_<message>_mention`, beside Freedi's own `<uid>_<message>`. The bell lists it, but counts it with the group's unread messages.
- **Push:** on the shared projects Freedi's functions already push every message to whoever wants all of them; those people get no second push. The chat pushes to the others.
- **Who is not told:** whoever silenced the group, snoozed it or paused everything. Quiet hours hold back the push, not the notice. Turning off a branch does not silence a tag in it.
- An edit tells only the people it adds.

## 16. What I hear from a group (2026-12-25)

- **Where:** Group info, for members. Three choices: all messages (the default), only when I am tagged, nothing. "Nothing" silences tags too.
- **Data:** the person's subscription to the group. All = `notificationFrequency: instant`; the other two = `none`, and the new optional field `notifyOnMentions` tells them apart. Freedi's functions send nothing for `none`, so they needed no change; the chat sends the tags (§15).
- The unread count, the badge and the order of the chat list are the same in all three.
- Above it: the account's pause, its push switch and quiet hours. Beside it: a reply branch keeps the choice made with its own bell.

## 17. Hiding a message (2026-12-28)

Stage 1 of the moderation tools, see the [PRD](../prd/14-moderation-tools.md) (in Hebrew). Reports are in §19, suspensions in §20.

- **Who:** a group's admin hides messages of members; a community's admin also those of admins, in every group of the community. Nobody hides or brings back their own message. A member who sends the request by hand is refused.
- **How:** "Hide" next to a message (or in the reaction bar on touch), with a reason. Everyone sees "This message was hidden by an admin" in its place; its reply branch stays open. Admins see "Bring back" there, which first shows them the text, the reason and who hid it.
- **The text leaves the message.** Whoever may read a group reads its messages straight from the database, so a mark alone would hide nothing. The text moves to `chatHidden/{messageId}`, which only the server reads and writes, and the message gets `hiddenAt` (this app's own field). Quotes, the group's `lastSubStatements` entry and in-app notices are emptied, as in a delete (§12).
- **Bringing back** uses the server's copy only, because a writer may change their own message document. The quotes come back; the chat list shows the message again only after the next one arrives.
- **The writer** gets a notice in the bell with the reason, without the admin's name.
- **After 30 days** the text cannot come back. It is erased the next time anybody hides a message; a TTL policy on `chatHidden.expiresAt` would do it on time.
- **The other admins** of the group and the community get a notice in the bell with the reason. Bringing the message back takes it away.
- `chatModerationLog` keeps who hid or restored what, when and why, without the text. Admins see the last 10 lines in the group info, under the reports, without what was done about themselves.
- **Later lines** of the message (§18) are emptied where they stand, not removed: Freedi's functions may tell the branch's followers about a paragraph that is made again. Bringing back fills them.
- **A writer who takes the mark off** in the database does not win: "Hide" works again, keeps the first text, and drops what they wrote since.
- **No other copy:** Freedi's functions keep the earlier text of a changed statement in its `statementHistory` for 90 days, but not of a hidden or deleted chat message (since 2026-12-28 on `freedi-test`). What was hidden or deleted before that goes when its 90 days are over.

## 18. A message of several lines (2026-12-28)

Stored as in every Freedi product: a title, and paragraphs under it.

- **The first line** is the message's `statement`. **Each later line** is a statement of type `paragraph` under the message, with an `order`. `description` holds the later lines joined by an empty line, exactly as Freedi's `fn_syncParagraphChildrenToDescription` joins them.
- **The chat shows** `statement` and the paragraphs. `description` is only a preview: Freedi's `updateParentWithLatestChildren` cuts it short when a paragraph or a reply is edited or deleted. So the server loads the paragraphs of messages that have a `description`, and an open conversation listens to them (`linesFrom` in `groups/messageText.ts`). Messages that Freedi's functions had already split show all their lines again.
- **The chat writes all three at once** (`server/messageBody.ts`), so Freedi's `splitStatementIntoParagraphs` has nothing left to split.
- **Editing** uses the paragraphs again that are there, and adds or removes only the difference. **Deleting** removes them. **Search** finds words in every line.
- **The chat list, quotes and Freedi's phone notifications** show the first line only.
- Empty lines between paragraphs are not kept. After 100 paragraphs, the rest of the lines share the last one.
- Paragraphs are not messages: they are not counted as replies or as unread.
- **Question pages (`/q`)** send the text whole and let Freedi's functions split it: they rate a piece of evidence by the text it was created with. The page puts the paragraphs back under their first line (`stores/messages.ts`), where they used to look like replies.
- **Direction:** each line goes by its own first word, as in the box where it was written: English on the left, Hebrew or Arabic on the right (`unicode-bidi: plaintext`). Links and tagged names do not count.

## 19. Reports (2026-12-28)

Stage 2 of the moderation tools (§17).

- **Who reports:** any member, a message of somebody else ("Report" next to it, or in the reaction bar on touch) or another member (tap them in the group info). With a reason, and a few words if they like. Whoever may hide a message sees "Hide" there instead of "Report"; a group's admin reports what a community's admin wrote.
- **Who sees it:** the group's admins and the community's, in the bell and under "Reports" in the group info. Never the person it is about, also when they are an admin. Admins see who reported; the writer is not told.
- **One row for each message or member**, with the number of reports. The same person counts once while it is open.
- **What an admin does:** goes to the message, hides it (§17), or closes the reports without action. Hiding a message anywhere closes its reports. Closing takes the notice away from every admin. If a new report came since the admin looked, closing is refused.
- **Stored** in `chatReports/{m_<message> | u_<group>_<member>}`, which only the server reads and writes. It has no copy of the message's text: admins see what the message says now, and whether it was edited since. Closing deletes the document; `chatModerationLog` keeps who closed it, when, and the reasons.
- **At most 20 reports a day** for each person (`chatReportCounts`).
- **When the only admin is reported,** nobody else can handle it. The person who reports is told so, and so is an only admin who reports somebody. The PRD wants these to reach the app team, but no address was chosen yet.
- No phone notification: only the bell and a pop-up inside the app.

## 20. Suspending a member (2026-12-28)

Stage 3 of the moderation tools (§17, §19).

- **What it stops:** writing in the group and its branches, editing, reacting, voting and inviting. Reading, reporting and deleting one's own messages stay. The server checks each of them, not only the buttons.
- **How long:** an hour, 24 hours or 7 days, with a reason. It ends by itself, or an admin ends it early.
- **Who:** a group's admin suspends members, in that group. A community's admin also suspends group admins, and may choose all the groups of the community. Nobody suspends a community admin (dismiss them first), or ends their own suspension.
- **Where:** tap a member in the group info, or "Suspend" in a report. Suspending closes the reports about the member; reports of their messages stay open, to be hidden or not.
- **What they see:** until when and why, in place of the message box, also when it begins or ends while the page is open. They are not told who did it. The rest of the group is not told. The other admins of the group and the community get a notice, and see it in the member list and under "What admins did".
- **Stored** in `chatSuspensions/{uid}--{group or community}`, which only the server reads and writes. Not in the membership record: a member may change most of their own, and leaving and joining again would undo it.
- **Known limits:** Freedi's rules know nothing of it, so somebody technical could still write straight to the database. A suspended group admin can still use the admin tools, but cannot write.

## 21. Removing a member for good (2026-12-29)

The step after stage 3 of the moderation tools (§20). The PRD accepts it without details, so what it left open is marked **[guess]**.

- **What it stops:** reading, writing, editing, deleting, reacting, voting and inviting, in the group or in the whole community. The person cannot join again: not with the Join button, an invite link or a request, and not by leaving first. It has no end, until an admin undoes it.
- **Who:** the same as suspending: a group's admin removes members, from that group. A community's admin also removes group admins, and may choose the whole community with all its groups, also those made later. Nobody removes a community admin (dismiss them first). **[guess]**
- **Where:** tap a member in the group info. In Announcements it is always from the whole community, because everybody in the community is there. Removing closes the reports about the member.
- **Undoing:** under "Removed members" in the group info. They get back every role and notification setting they had, also as an admin. **[guess]** Only a community's admin undoes a removal from the whole community, or of someone who was an admin. Someone who left the community meanwhile may join again instead.
- **What they see:** that an admin removed them and why, in place of the messages and the Join button, and a notice in the bell. Not who did it. The rest of the group is not told; the other admins are, as with a suspension. **[guess]**
- **Their messages stay.** An admin hides them one by one (§17). Decided by Barak, 2026-12-29.
- **Stored** as the role `banned` in the membership, which the server and Freedi's rules already respected, and in `chatRemovals/{uid}--{group or community}`, which only the server reads and writes. The record has the reason and what to give back, and it refuses the person at the door also when their membership is gone.
- **Known limit:** the database rules let anybody signed in read a group that is open to all, and any member of the community read a group that has no approval of its own. The chat refuses a removed person there, but somebody technical could still read straight from the database. Closing this needs a change of Freedi's rules.
