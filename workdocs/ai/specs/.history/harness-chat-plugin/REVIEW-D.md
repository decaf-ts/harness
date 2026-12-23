# Review D - harness chat plugin, batch D (S5; C25-C35; three notes of REVIEW-C)

**APPROVED**

Range: `git diff -M 373a02fc..25fb55f0`, at head `25fb55f0`, clean tree before this file. No refusing finding.
No sensitive data found in the added lines. The look was not seen in a browser: the owner checks it.

## Runs

| Run | Result | Against the baseline |
| --- | --- | --- |
| `tsc` x3 (`./node_modules/.bin`) | exit 0 | same |
| `eslint` of the `Build:` line, with `plugins/chat` | 0 errors, 1 warning (`src/ui/gen-ui/schedule-data.ts`) | same |
| `npm run test:frontend` | 302 files (2 failed), 3944 tests (4 failed), 3 unhandled errors | the 4 baseline tests; the 3 errors are `BUG-23-12-2026-17` (`plugins/core`, not touched here) |
| jest `structure\|frontend\|ui` | 73 suites (1 failed), 504 tests (1 failed) | the baseline one (`usage plugin structure > C48`) |
| `ng build` of the client, to the job temporary folder | exit 0 | - |
| temporary probe spec (deleted after the run) | 2 tests passed | - |

The live suite was not run: no check of C25-C35 names it.

The probes tried: leaving the chat and entering again (`/context` removed, then registered once; empty draft;
file settings read again); a failed command giving the draft back; a double click answering an approval once;
`queued`, `noProvider`, `contextReading` and `sessionId` changing after the first render.

## Split, compared with the screen at `373a02fc`

- Template: the only differences are the member paths (`atFile.`, `slash.`, `host().`) and the two places now
  projected. Controller method bodies match the old ones; `handleSend` + `route` keep the same branches.
- `@` availability: `loadFileSettings` returning `null` ends in the same state as the old "plugin off" path.
- Effects: the two page effects are in the binding, which is created and refreshed before the chat. Each effect
  reads the same signals as before, through `computed` members of the host.
- Lifecycle: `page.init()` still runs before the chat's `ngOnInit`; the resize observer and the scroll listener
  attach to the same `section` and transcript, and are removed on destroy.
- `display: contents` host: `section[data-testid="workspace-chat"]` keeps the same containing block; no selector
  by structure in `global.scss` or the e2e files names the old parent.
- Approval: PIN/token form, busy flag, click on the card and the typed text across a poll are unchanged.
- The three notes of REVIEW-C are closed (lint pattern, C24 `diffCount`, role and name of the tool blocks).

## Findings

Blocker: none. Major: none.

## Notes

- `plugins/chat/src/ui/components/chat/chat.component.ts:308` - the comment "Chips of a conversation without a
  session belong to the open workspace." now sits on the composer insert effect; its effect moved to the binding
  (`plugins/workspaces/src/ui/components/chat/chat.component.ts:173`). Fix: delete the line. Not fixed here: the
  dispatch is read-only.
- `plugins/chat/src/ui/components/chat/README.md:60` - "## Turn activity" starts mid-sentence with "the workspace
  service:". Line 142 still names `@harness/agent` for `buildCommandMenuRows`. Batch E can fix both.
- `plugins/chat/src/ui/services/slash.controller.ts:158` - with two chats alive, `/context` stays bound to the
  first and goes away with it. The old screen did the same, and two live chats are out of scope.
- `tests/unit/structure/chat-move.test.ts:88` - C15 now counts the whole slash controller for the screen, so a
  `data-testid` text in a `querySelector` counts as a hook. The threshold is a little weaker than before.
- Quality scripts: score 55/100, `REQUEST CHANGES`, 0 critical (quality checker run on
  `plugins/chat/src/ui/services` only). Structural heuristics; none refuses.

## Flagged decisions of batch D

| Decision | Verdict |
| --- | --- |
| `catalogScope` and `loadFileSettings` in the host; no `access` argument | Sound. AC 24 forbids the other way. |
| The chat draws the missing-provider message | Sound. Both members are in the host of door 3; C32 sees it through the binding. |
| Screen integration tests stay in the binding spec | Sound. They assert `WorkspaceService`. |
| C13 and C15 count the screen over both folders | Sound (see the C15 note). |
| `CHAT_WIDTH_STORAGE_KEY` exported by the chat only | Sound. `tsc` finds no other user. |
| The chat still takes preferences, composer insert and others from `@harness/ui` | Sound for this delivery. A second page must provide them; "any page" is not free of `@harness/ui`. |
| Theme names and `harness.workspace.*` keys kept | Sound. Moved, not rewritten. |

## Checks

| Check | State | Would the test fail if the claim were false? |
| --- | --- | --- |
| C25 | proven | Yes: scans every file under `plugins/chat/src` for the three names. |
| C26 | proven | Yes: real render, no `WorkspaceService`, one `sendMessage` with "hello". |
| C27 | proven | Yes: allow, deny with text, text kept across a new request object. |
| C28 | proven | Yes: `token` and `pin`, one call with the typed text. |
| C29 | proven | Yes: 8 actions, once each with arguments. Gestures are emitted by the child components, not clicked. |
| C30 | proven | Yes: arrows, Enter and Escape on both menus. |
| C31 | proven | Yes: model, permission, feedback, skill, typed command. |
| C32 | proven | Yes: footer, both composer seats, message and navigation. The branch seat is in the older C33 footer test. |
| C33 | proven | Yes: stored width read by a new instance, default for an unusable value. |
| C34 | proven | Yes: `@uislot` on `main`, old class named nowhere. |
| C35 | proven | Yes: 832 and 229 lines, a spec beside each controller. |

Tokens of this review: not available.

VERDICT D: APPROVED
