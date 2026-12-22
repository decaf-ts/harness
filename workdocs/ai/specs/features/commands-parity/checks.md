# Commands parity checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p src/frontend/tsconfig.app.json --noEmit; npx tsc -p src/frontend/tsconfig.spec.json --noEmit; npx eslint --no-error-on-unmatched-pattern src/shared/commands src/shared/session/projections.ts src/core/session/feedback.ts src/plugins/commands src/plugins/builtin src/server/services src/server/controllers/sessions.controller.ts src/ui/agent src/ui/harness/workspaces src/frontend/src/app/transport src/frontend/src/app/services
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/shared/commands/parse-command.test.ts tests/unit/server/command-dispatcher-service.test.ts tests/unit/core/session/command-projection.test.ts tests/unit/plugins/builtin/commands-bundle.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/session-commands.test.ts tests/integration/server/session-export.test.ts tests/integration/server/session-feedback.test.ts --runInBand --verbose
Run legacy: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/task-routing-commands.test.ts tests/unit/plugins/profiles.test.ts --runInBand --verbose
Run fe: NO_COLOR=1 npm run test:frontend -- '../ui/agent/components/chat-slash-commands/*.spec.ts' '../ui/agent/components/chat-composer/*.spec.ts' '../ui/agent/components/harness-command-popup-select/*.spec.ts' '../ui/agent/components/harness-feedback-dialog/*.spec.ts' '../ui/agent/components/harness-command-claim-chip/*.spec.ts' '../ui/agent/services/harness-command-directory.service.spec.ts' '../ui/harness/workspaces/harness-workspace-chat/*.spec.ts' '../ui/harness/workspaces/workspace.service.spec.ts' 'src/app/transport/harness-agent-command.transport.spec.ts'
Plan: workdocs/ai/specs/features/commands-parity/plan.md

49 checks in 6 slices · 6 one-way doors · 0 open, of which 0 block

The slices here are the delivery slices; the plan groups its criteria under other S numbers. Test titles start with the check id. S1 to S3 are the API group, S4 to S6 the client group. The ids of C1 to
C38 are the ones of the approved checks; C39 to C49 were added in the rebase.

## Checks

### S1 - Host command registry parity (API)

**C1** - `/goal ship it` runs `goal` with `rawInput` `" ship it"`; `/goal` gives `""`, `/goal   x` gives `"   x"`, `/GOAL x` resolves to `goal`; no `user/message` and no turn are appended (AC 1)
Proof: run unit | ✓ C1 parseCommand keeps the separator and lowercases the name
Proof: run integration | ✓ C1 a command line runs the handler without a model turn

**C2** - `hello`, `/`, `/9x` and `/a/b` each return 400 `CommandValidationError` and append no event (AC 2)
Proof: run unit | ✓ C2 parseCommand rejects non-command lines
Proof: run integration | ✓ C2 an invalid line returns 400 and appends nothing

**C3** - An unknown name returns 404 `UnknownCommandError`, a line for a command still registered by a disabled plugin 403, one with no handler 409, and none of them appends anything (AC 3)
Proof: run integration | ✓ C3 an unknown command returns 404 and appends nothing
Proof: run unit | ✓ C3 a disabled plugin gives 403 and a missing handler 409 on a line

**C4** - A run appends `command/run` before the handler and `command/done` after, sharing one `commandId`; a throwing or aborted handler settles `{ kind: 'error' }` with a redacted message (AC 4)
Proof: run unit | ✓ C4 command run and done pair by commandId and a throw settles as error

**C5** - With `recordInput: false`, `command/run` has no `rawInput` (AC 5)
Proof: run unit | ✓ C5 recordInput false omits rawInput

**C6** - `sourceEventSeq` persists only when it names an existing non-`command/*` event of the same session; a missing seq, another session's seq and a `command/run` seq are dropped (AC 6)
Proof: run unit | ✓ C6 sourceEventSeq is kept only for an existing domain event

**C7** - Attachments sent to a command without `input.attachments: true` settle `{ kind: 'error', text: 'This command does not accept attachments.' }` before the handler and write no attachment (AC 7)
Proof: run unit | ✓ C7 undeclared attachments settle as error before the handler

**C8** - `GET /sessions/:id/commands` returns descriptors sorted by `name` with `input`, no handler, no disabled-plugin commands; unknown session gives 404 (AC 8)
Proof: run integration | ✓ C8 the session catalogue lists effective descriptors sorted by name

**C9** - `/compactar` resolves to `compact` through `definitionId`; a registered `compactar` command wins over the alias (AC 9)
Proof: run unit | ✓ C9 aliases resolve by definitionId and exact names win

**C10** - A legacy handler result is wrapped as `success` with redacted JSON capped at 8000 chars; `dummy.echo` still dispatches through the legacy `{ commandId, args }` body, whose response and error statuses do not change (AC 10)
Proof: run unit | ✓ C10 legacy handler results are wrapped as success
Proof: run integration | ✓ C10 the legacy commandId body still dispatches dummy.echo

**C20** - A `command/done` success folds with its `command/run` into one entry of `projectSessionCommands`; with `sourceEventSeq` the entry carries the linked event (AC 20)
Proof: run unit | ✓ C20 the command projection folds one row and links sourceEventSeq

**C34** - A line of 8001 chars or 11 attachments returns 400 and appends nothing; 8000 chars and 10 attachments are accepted (AC 34)
Proof: run integration | ✓ C34 command bounds reject 8001 chars and 11 attachments

**C37** - A handler past its bound settles `command/done` as error with 504; default 10 s, cap 30 s, `compact` 120 s (AC 37)
Proof: run unit | ✓ C37 handler timeouts settle as error at the declared bound

**C39** - The existing dispatch surface keeps working: list, dispatch from a session and from `/commands/:id/dispatch`, unknown and unhandled commands, a disabled plugin (403 or 404) and its return on enable (AC 10, regression)
Proof: run legacy | ✓ SCENARIO 6 - dispatches dummy.echo
Proof: run legacy | ✓ SCENARIO 7 - hides and rejects dummy.echo
Proof: run legacy | ✓ SCENARIO 14 - redacts a thrown CommandError

### S2 - First-party commands (API)

**C25** - `/goal` grammar: bare shows goal or usage; `<objective>` creates; `edit <objective>` edits; `pause`/`resume`/`clear` call `GoalService`; `pause after verification` creates that objective; `pause` with no goal errors with no mutation (AC 25)
Proof: run unit | ✓ C25 goal grammar maps each input to its GoalService call

**C26** - `/goal <objective>` with attachments appends one user message with the blocks in order and `Reference attachments for the goal objective.`; `/goal pause` with attachments errors before mutation (AC 26)
Proof: run unit | ✓ C26 goal attachments become one user followup only on create or edit

**C27** - `/compact` on idle reports replaced count and estimated tokens; `/compact x`, empty history and a busy agent return the three dsh messages verbatim (AC 27)
Proof: run unit | ✓ C27 compact reports savings and returns the dsh usage and unavailable texts

**C28** - `/feedback <text>` appends `feedback/record` with trimmed text and `source: 'command'` and answers `Feedback recorded for session {sessionId}`; whitespace gives the usage error; `/feedback /plan felt slow` records the literal (AC 28)
Proof: run unit | ✓ C28 feedback records the literal trimmed remark

**C30** - `/plan` toggles plan mode; `/plan on` and `/plan off` set it (AC 30)
Proof: run unit | ✓ C30 plan toggles and sets plan mode

**C31** - `/permission <preset>` applies it; an unknown preset errors listing the valid ids (AC 31)
Proof: run unit | ✓ C31 permission applies a preset and rejects unknown ids

**C32** - `/model <id>` selects the model; an unknown id errors (AC 32)
Proof: run unit | ✓ C32 model selects a known id and rejects unknown ids

**C35** - `/feedback key sk-abc1234567890abcdef` stores and returns the redacted marker, never the key, in `command/run`, `command/done` and `feedback/record` (AC 35)
Proof: run unit | ✓ C35 secrets are redacted from command input and result

**C38** - `deriveMessages` output contains no `command/run`, `command/done` or `feedback/record` content (AC 38)
Proof: run unit | ✓ C38 command and feedback events never reach the model request

### S3 - Feedback route and export (API)

**C33** - `GET /sessions/:id/export` answers `application/zip` named `harness-session-<id>.zip` that holds `session.jsonl` redacted, one `subagents/<id>.jsonl` per subagent child (no fork or rewind child) and the attachments; unknown session gives 404 (AC 33)
Proof: run integration | ✓ C33 export returns a zip with the session subagents and attachments

**C36** - An export over 200 MiB returns 413 before any byte; archive entry names are fixed or sha256, and a crafted attachment name `../x` never appears as an entry (AC 36)
Proof: run integration | ✓ C36 export enforces the cap and confines entry names

**C40** - `POST /sessions/:id/feedback` returns 201 with `{ seq }`, 400 for an unknown category or a description over 8000 chars, 404 for an unknown session, and appends no `command/*` event (AC 29)
Proof: run integration | ✓ C40 the feedback route returns 201 400 and 404

**C45** - The API files are exactly where the plan puts them
Proof: python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py api

### S4 - Command menu appearance and navigation (client)

**C11** - Typing `/` at draft start and pressing `+` each open the same `role="listbox"` menu; `/` mid-text does not (AC 11)
Proof: run fe | ✓ C11 slash at start and the plus button open the same menu

**C12** - With an empty query the menu shows `Add` (File, Goal, Plan, Feedback) then `Commands` (Compact, Permission, Model, Export), then plugin rows by name; each row has glyph, localized title, description, and `/name` alias when the title differs (AC 12)
Proof: run fe | ✓ C12 empty query shows the Add and Commands sections in dsh order

**C13** - A non-empty query drops headings and keeps ordered case-insensitive subsequence matches with prefixes first: `co` puts Compact first, `cpt` matches Compact, `xyz` shows `No matching commands` (AC 13)
Proof: run fe | ✓ C13 fuzzy subsequence matching ranks prefixes first

**C14** - ArrowDown/ArrowUp wrap, Enter and Tab accept, Escape and Shift+Tab close and refocus the composer, `aria-activedescendant` names the highlighted option (AC 14)
Proof: run fe | ✓ C14 menu keys move accept and close with aria-activedescendant

### S5 - Dispatch kinds and outcomes (client)

**C16** - Accepting Model or Permission opens the popup select with focused search, local filtering and the highlight on the current value; accepting an option applies it and keeps the draft (AC 16)
Proof: run fe | ✓ C16 popup select filters and opens on the current value

**C17** - Accepting File opens the attachment picker; accepting Plan dispatches `plan` and toasts `Plan mode on` or `Plan mode off` (AC 17)
Proof: run fe | ✓ C17 File opens the picker and Plan toggles plan mode

**C18** - Accepting Goal, or Space after `/goal` or `/feedback`, puts a claim chip with the input hint in the draft; Send dispatches the line, not a message (AC 18)
Proof: run fe | ✓ C18 leadingInput rows claim the draft and Send dispatches

**C19** - Accepting Compact or Export dispatches at once and clears the trigger token (AC 19)
Proof: run fe | ✓ C19 execute rows dispatch immediately

**C21** - An error outcome or failed request shows a toast and keeps draft, claim and attachment cards (AC 21)
Proof: run fe | ✓ C21 an error keeps the draft claim and attachments

**C22** - Sending attachments with an undeclared command shows `This command does not accept attachments.` and issues no request (AC 22)
Proof: run fe | ✓ C22 undeclared attachments are refused before dispatch

**C23** - A fully typed `/compact` sent from the composer dispatches a command and posts no message (AC 23)
Proof: run fe | ✓ C23 a typed command line is dispatched not sent as a message

**C24** - Sending `/nope` shows `Unknown command: /nope`, keeps the draft and posts no message (AC 24)
Proof: run fe | ✓ C24 an unknown typed command is never downgraded to a prompt

**C29** - Accepting Feedback bare, or sending a bare `/feedback`, opens the dialog with 7 categories and an optional description; submitting calls the feedback route once, shows a toast and adds no command row (AC 29)
Proof: run fe | ✓ C29 bare feedback opens the dialog and submits

**C41** - In a conversation with no server session the menu lists `GET /commands` and creates nothing; a dispatch creates the session, then posts the line (AC 39)
Proof: run fe | ✓ C41 a new conversation lists commands and creates the session on dispatch

**C42** - While a turn runs, a sent `/compact` is dispatched at once and never enters the message queue (AC 23)
Proof: run fe | ✓ C42 a command sent during a turn is dispatched not queued

**C43** - After a dispatch in an idle session the conversation shows one row with `/name`, the raw input and the result, without a reload; a linked `feedback/record` or `session/compacted` event is shown instead of `text`; reopening the session shows the same row (AC 20)
Proof: run fe | ✓ C43 a finished command shows one transcript row

**C44** - Accepting Export downloads the archive through the transport with the session token and the server's file name, and leaves one command row (AC 33)
Proof: run fe | ✓ C44 export downloads the archive

### S6 - Whole menu, structure and live scenario (client)

**C15** - The open menu matches the dsh structure in `/home/demerson/development/saaskit/harness/upstream/snapshots/web/lifecycle-chrome/command-menu.expected.md` (AC 15)
Proof: walk - open the workspace chat, type `/`, compare the accessibility tree and a light and dark screenshot against the snapshot

**C46** - The client files, class names, selectors, exports and styling follow the plugin and core UI rules
Proof: python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py client

**C47** - The default frontend run lists all nine client spec files of this spec
Proof: (cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) | grep -oE '(chat-slash-commands\.component|command-menu|chat-composer\.component|harness-command-popup-select\.component|harness-feedback-dialog\.component|harness-command-claim-chip\.component|harness-command-directory\.service|harness-workspace-chat\.component|harness-agent-command\.transport)\.spec\.ts' | sort -u | wc -l | grep -qx 9

**C48** - The other consumer of the menu and the composer, `DcfAgentChatComponent`, still opens the popover and inserts the chosen command (regression)
Proof: cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --ts-config ../../workdocs/ai/specs/features/commands-parity/evidence/baseline/tsconfig.json --include='../ui/agent/components/agent-chat/*.spec.ts' 2>&1 | grep -q '✓.*opens the slash-command popover and inserts the chosen command'

**C49** - The live scenario of `IMPLEMENTER-PROMPT.md` holds on the running application (AC 11 to 33)
Proof: walk - run the scenario in the workspace chat, light and dark, wide and 390 px

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /sessions/:id/commands` statuses (2) | 200 C8 · 404 C8 | - |
| `POST /sessions/:id/commands` statuses (6) | 200 C1 · 400 C2 C34 · 403 C3 (disabled plugin) · 404 C3 · 409 C3 (no handler) · 504 C37 | - |
| `GET /sessions/:id/export` statuses (3) | 200 C33 · 404 C33 · 413 C36 | - |
| `POST /sessions/:id/feedback` statuses (3) | 201 C40 · 400 C40 · 404 C40 | - |
| one-way doors (6) | 1 lifecycle events C4 · 2 descriptor shape C8 · 3 feedback event C28 C40 · 4 archive layout C33 · 5 definition ids C9 C12 · 6 attachment reference C7 C26 | - |
| menu rows (8) | File C17 · Goal C18 · Plan C17 · Feedback C18 C29 · Compact C19 · Permission C16 · Model C16 · Export C19 C44 | - |
| dispatch kinds (4) | popupSelect C16 · action C17 · leadingInput C18 · execute C19 | - |
| first-party commands (7) | goal C25 C26 · plan C30 · feedback C28 C29 · compact C27 · permission C31 · model C32 · export C33 C44 | - |
| goal sub-commands (6) | show C25 · create C25 · edit C25 · pause C25 · resume C25 · clear C25 | - |
| compact messages (3) | usage C27 · no history C27 · unavailable C27 | - |
| parse examples AC 1-2 (8) | `/goal ship it` C1 · `/goal` C1 · `/goal   x` C1 · `/GOAL x` C1 · `hello` C2 · `/` C2 · `/9x` C2 · `/a/b` C2 | - |
| menu keys (6) | ArrowDown C14 · ArrowUp C14 · Enter C14 · Tab C14 · Escape C14 · Shift+Tab C14 | - |
| feedback categories (7) | `task-result` C40 · `instruction-following` C40 · `product-interaction` C40 · `service-stability` C40 · `resource-cost` C40 · `security-privacy-permission` C40 · `other` C40 | - |
| transcript row states (4) | running C20 · success C43 · error C21 · linked event C43 | - |
| consumers of the menu and composer (2) | workspace chat C11 · agent chat C48 | - |
| bounds (3) | line length C34 · attachment count C34 · timeout C37 | - |
| startup config: commands bundle (2 assemblies) | server bootstrap C8 · test harness C1 | - |

## Swept

- validation: C2, C34, C40
- failure modes: C4, C21, C37
- idempotency: n/a - each run is a new `commandId`. A retry is a new invocation, as in dsh.
- authorization: existing - `RemoteMethodGuard` on `CommandsController` and `SessionsController`
  covers the new routes too
- concurrency: C27 - a compact while busy returns the unavailable message; C42 - a command during a turn
- data lifecycle: C33, C35
- dependency failure: C37 - an LLM-backed compact that hangs settles as error
- state transitions: C14, C18, C21, C30, C41
- observability: C4 - the paired `command/run`/`command/done` events are the trace. The touch
  point for the hooks spec.

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none - not built
- **Abandoned:** none
- **Walked:** 2026-12-22, scratch copy of HEAD on branch `spec/terminal-plugin-owned-ui` (`build-scripts --dev`, `node bin/server.cjs` with mock LLM on 127.0.0.1:4871, `ng serve` on 127.0.0.1:4872, fresh `HARNESS__HOME`/`PERSISTENCE__ROOT`, one registered workspace), Playwright walk (wide 1440x900 and 390x844, light and dark): steps 1-9 pass. Step 1 `/` and step 2 `+` open the same menu (`file,goal,plan,feedback,compact,permission,model,export` plus the user-invocable `genui` skill), each row has a glyph; `GET /sessions` stays empty while typing; C15 accessibility snapshot matched the dsh structure (`listbox`, `Add` then `Commands` section texts, option accessible names/descriptions in order, then the `Skills` section from skills-parity; the accessible name is the existing localized "Slash commands" instead of the snapshot's "Trigger suggestions"); `/cpt` gives only Compact with no headings, `/xyz` gives `No matching commands`; Step 3 Goal claim + `ship it` Send creates one success command row without an assistant turn and survives reload; Step 4 `/plan` twice shows `Plan mode on` then `Plan mode off`; Step 5 Feedback dialog submits one category with toast `Thanks for your feedback` and no row, `/feedback key sk-abc1234567890abcdef` shows the ack row `Feedback recorded for session <id>`, while the `feedback/record` event in `GET /sessions/:id/events` holds `description: "key [REDACTED]"` and no event holds the key; Step 6 Model and Permission popups focus search, show the current value selected, filter, apply and keep the `keep me` draft; Step 7 attachment + `/compact` refuses with `This command does not accept attachments.` keeping draft and card, `/nope` refuses with `Unknown command: /nope` keeping the draft; Step 8 Export downloads `harness-session-agent-chat-1797910967984-1.zip` holding `session.jsonl` (15 lines = 15 events); Step 9 keyboard-only opens the menu with `/`, closes on Escape, reaches `+` with Tab, opens both popups with ArrowDown/Enter, filters and applies by keyboard, focus is never on `body`. `/export` without `fflate` (second scratch server without the package) answers 501 `SessionExportUnavailableError` and the live `/export` shows the install toast. Live run finding fixed in `8fbc672`: the hidden attachment trigger stayed visible next to the composer `+`; it now sits in a `hidden` wrapper. Evidence: `evidence/after-{menu,fuzzy,empty-query,popup,chip,dialog,transcript-row,error-toast}-{wide,390}-{light,dark}.png`, `evidence/after-export-missing-fflate-wide-light.png`, `evidence/live-commands-{main,keyboard,shots}.json`, `evidence/live-export-download.zip`.
