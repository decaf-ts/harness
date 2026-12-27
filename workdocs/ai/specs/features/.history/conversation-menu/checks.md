# The menu of a conversation offers every action: checks

Build: `npm run lint`; `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p src/frontend/tsconfig.app.json --noEmit`; `npx tsc -p src/frontend/tsconfig.spec.json --noEmit`; `npx tsc -p src/frontend/src/app/plugins/tsconfig.browser-app.json --noEmit`
Run server: `npx vitest run tests/integration/server/conversation-delete.test.ts tests/integration/server/conversation-marks.test.ts --reporter=verbose`
Run core: `npx vitest run tests/unit/core/workspace tests/unit/core/session tests/unit/core/schedule tests/unit/plugins/workspaces tests/unit/structure/session-owners.test.ts --reporter=verbose`
Run screen: `npm run test:frontend -- '../../../plugins/core/src/ui/components/menu/**/*.spec.ts' '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/conversation-menu/plan.md`

25 checks in 6 slices · 6 one-way doors · 0 open

## Checks

### S1 - pins and unread

**C1** - Unread is kept over a restart, once; an unknown conversation is `404`, an archived one `409` (AC 1)
Proof: run server | ✓ keeps unread over a restart and refuses an unknown or archived conversation

**C2** - Archive takes a conversation out of unread (AC 2)
Proof: run core | ✓ archive takes the unread mark away

**C3** - A pin or a mark made by one client reaches another through the updates entry, and a baseline has it (AC 3, 4)
Proof: run server | ✓ tells the other page of a pin and of a mark

**C4** - The list loads pins and marks with the calls of today, and follows a notice (AC 3, 4, 21)
Proof: run screen | ✓ loads pins and unread marks from the baseline and follows a notice

### S2 - rename and fork

**C5** - A title is cleaned, kept, told, and stays; an empty one is `400` (AC 5)
Proof: run server | ✓ renames with a cleaned title and refuses an empty one

**C6** - A fork with no message ends at the last turn that ended; `409` with none; with a message as today (AC 6)
Proof: run server | ✓ forks after the last finished turn

### S3 - delete, in the server

**C7** - Off, absent, failing or in an older row: `403`, and every file of the data folder is the same (AC 7)
Proof: run server | ✓ refuses while the setting is off and changes no file

**C8** - A device is refused with the setting on (AC 8)
Proof: run server | ✓ refuses a device

**C9** - Something that runs: `409` with the activity; then stopped, awaited and deleted (AC 9)
Proof: run server | ✓ says what runs, then stops it and deletes

**C10** - After a delete no file of the data folder, the session folder or the attachments names the conversation, but the ones the plan keeps (AC 10)
Proof: run server | ✓ leaves nothing of the conversation but what the plan keeps

**C11** - A fork, a rewind and a shared attachment stay whole and can be read (AC 10)
Proof: run server | ✓ keeps the forks and the attachments they cite

**C12** - Delegated conversations go, at two levels (AC 10)
Proof: run server | ✓ removes what the conversation delegated

**C13** - A session folder behind a link is not followed (AC 10)
Proof: run server | ✓ follows no link

**C14** - A late event, schedule or message is `404` and nothing comes back (AC 11)
Proof: run server | ✓ a late event does not bring it back

**C15** - A failure at each step leaves it archived, and a second delete finishes, also after a restart (AC 12)
Proof: run server | ✓ finishes after a failure at every step

**C16** - Every stored model that names a conversation says who removes it or why it stays (AC 10)
Proof: run core | ✓ every model that names a conversation has an owner for its removal

**C17** - Nothing but `SessionDeletionService` removes an event, and nothing changes one (AC 13)
Proof: run core | ✓ only the deletion service removes events

### S4 - the key of a row

**C18** - The key is drawn, said and does what a click does, at the level of the focus; with a modifier, a disabled row or a search field it does nothing (AC 14, 15)
Proof: run screen | ✓ runs the row of its key at the level of the focus

### S5 - the rows

**C19** - The rows, their order and keys, for an active and for an archived conversation (AC 16)
Proof: run screen | ✓ shows every row in order, and four for an archived conversation

**C20** - Open in: the window by its address, the applications, a refusal said, only the window without the plugin (AC 17)
Proof: run screen | ✓ opens in a window or in an application

**C21** - Rename: selected text, Enter, Escape, refusal beside the field, focus back (AC 18)
Proof: run screen | ✓ renames from the menu and gives the focus back

**C22** - Fork opens the fork, Export saves the file, a failure is said (AC 19)
Proof: run screen | ✓ forks and exports from the menu

**C23** - Opening marks as read; marking the open one keeps the mark (AC 20)
Proof: run screen | ✓ marks as read when it is opened

### S6 - delete, on the screen

**C24** - The row follows the setting with no reload; the question names the conversation, starts on Cancel, says what stops, and stays on a refusal (AC 22, 23, 24)
Proof: run screen | ✓ asks before it deletes, and only while the setting is on

**C25** - A page that shows the deleted conversation goes to a new one and forgets its draft, queue and side panel tabs (AC 24)
Proof: run screen | ✓ leaves a conversation deleted elsewhere

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| rows (8) | Open in C20 · Pin C19 · Unread C23 · Rename C21 · Fork C22 · Export C22 · Archive C19 · Delete C24 | - |
| `POST /workspaces/sessions/:sessionId/unread`, `/read` statuses (4) | 200 C1 · 401 C1 · 404 C1 · 409 C1 | - |
| `GET /workspaces/baseline` statuses (2) | 200 C3 · 401 C3 | - |
| `PATCH /sessions/:id` statuses (4) | 200 C5 · 400 C5 · 401 C5 · 404 C5 | - |
| `POST /sessions/:id/fork` statuses (5) | 200 C6 · 400 C6 · 401 C6 · 404 C6 · 409 C6 | - |
| `DELETE /sessions/:id` statuses (5) | 200 C9 · 401 C7 · 403 C7 C8 · 404 C14 · 409 C9 | - |
| `GET /workspace-settings` statuses (2) | 200 C7 · 401 C7 | - |
| `PUT /workspace-settings` statuses (3) | 200 C7 · 400 C7 · 401 C7 | - |
| doors (6) | 1 C9 · 2 C1 C3 · 3 C7 · 4 C10 C16 · 5 C17 · 6 C18 | - |
| title rule, AC 5 (3 examples) | control characters C5 · 300 letters C5 · spaces C5 | - |
| fork rule, AC 6 (3 examples) | turn runs C6 · nothing ended C6 · message id C6 | - |
| attachments, AC 10 (3 examples) | cited by a fork C11 · only here C10 · same bytes C11 | - |
| key rule, AC 15 (4 examples) | modifier C18 · disabled C18 · search C18 · no keys C18 | - |
| steps that may fail (5) | stop C15 · owners C15 · events C15 · row C15 · marks C15 | - |

## Swept

- validation: C5, C7
- failure modes: C15, C20, C22
- idempotency: C1, C15
- authorization: C7, C8
- concurrency: C9, C14: an event during a delete, two deletes at once
- data lifecycle: C10, C11, C16
- dependency failure: C15, an owner that fails; C20, the plugin that is off
- state transitions: C2, C9, C15
- observability: C10: one log line with the id and the counts, never the title nor the text

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none; no browser in this flow, the owner tries the rows of "What the owner must try" in the reports
