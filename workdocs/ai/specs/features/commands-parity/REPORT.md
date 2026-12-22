# Commands parity report

**Base commit:** 01f5fe31a8aad6c0791c771194b0d1cbf5a5d0a1

## Playbook

`feature`, spec route. The plan and checks existed; this run rebased them on today's code, split the slices
and wrote this report and both prompts. The owner confirmed on 2026-12-21 that the API slices are part of
the delivery.

## Recommended options applied, not individually confirmed

OD-1 aliases in `en` and `pt`; OD-2 stop writing `command/dispatch`, `command/result` and `command/error`; OD-3
`fflate` for the export; OD-4 defer agent-scoped shadowing; OD-5 no settings section; OD-6 120 s for
`compact`; OD-7 `harness-session-<id>.zip`.

## Drift

| The spec said | The code says | Change |
| --- | --- | --- |
| a disabled plugin answers 409 | `CommandDisabledError` is 403, and 404 once the plugin's commands are removed; 409 is a command with no handler | Surface, C3, Coverage |
| the line route answers 200 | the same route answers 201 today, and its tests expect it | 200 for `{ line }`, 201 kept for the legacy body |
| the catalogue is invalidated on `plugins/changed` | the channel is `plugin.catalog`, served by `GET /catalog/stream`; the client has no subscriber | hop 2 |
| old command events project as before | no projection reads them | Changes underneath |
| the transcript projection puts the row on screen | the screen is built by `sessionTranscript` and `agentChatMessagesFromUI`, and the chat stream is open only during a turn | hop 6, C20 and new C43 |
| every session has a catalogue | a new conversation exists on the server only after its first send, so the route answers 404 | AC 39, C41 |
| `dummy.echo` has a valid command name | the dot is outside the name rule | door 2: derived `dummy-echo` |
| compaction calls the LLM | `BasicCompactionService` does not | reason of OD-6 only; the 120 s stay |
| exports go in `src/ui/agent/public-api.ts` | the barrel is `src/ui/agent/index.ts` | placement |
| add the glob `../ui/agent/**/*.spec.ts` | it brings 41 failures of other components (`BUG-22-12-2026-11`), and `angular.json` needs the entry too | explicit folders in both files |
| `Run fe` takes `src/ui/...` paths | the runner needs `../ui/...` | checks |
| the frontend `tsc` line filters TS6059 | plain `tsc -p` passes since `rootDir` landed | Build line |

## Decision

**Data shape.** One catalogue row type on both sides (`CommandDescriptor` in `src/shared/commands`), one pure
function that resolves a row to `popupSelect | action | leadingInput | execute`, and one menu state in the
workspace chat: `closed | menu | popup(row) | claimed(row)`. The invocation is a pair of events folded by
`commandId`.

- `DECISION FLAGGED FOR REVIEW: only the `{ line }` body has the new response and settles handler errors with 200 vs changing the legacy routes too` - `POST /commands/:id/dispatch` has consumers and tests outside this task. Both paths write the new events.
- `DECISION FLAGGED FOR REVIEW: the server derives a missing `name` from the contribution id (`dummy-echo`) vs hiding such commands from the menu` - AC 12 lists plugin rows. When two rows derive the same name, the first by plugin id keeps it and the other stays reachable by id only.
- `DECISION FLAGGED FOR REVIEW: `AgentCommandTransport` lives beside its token in `src/ui/agent/tokens` vs in `src/shared/commands`` - it carries staged browser files; the wire types stay in `src/shared/commands`.
- `DECISION FLAGGED FOR REVIEW: a dispatch sends `{ id }` of an uploaded attachment (door 6) vs file bytes` - `AttachmentService.composeUserMessage` already turns ids into ordered blocks, with an owner check.
- `DECISION FLAGGED FOR REVIEW: Feedback accepted bare from the menu opens the dialog, and Space after `/feedback` claims it vs a chip in both cases` - AC 18 and AC 29 contradicted each other; dsh does this.
- `DECISION FLAGGED FOR REVIEW: the claim chip is its own component, in the `chatComposerTop` slot vs text inside the textarea` - a textarea cannot hold a chip.
- `DECISION FLAGGED FOR REVIEW: `/feedback` sets `recordInput: false` vs storing the remark twice` - dsh keeps the text only in `feedback/record`; the row shows that linked event.
- `DECISION FLAGGED FOR REVIEW: the Permission popup lists the four composer modes and `/permission <preset>` takes the three server presets vs one vocabulary` - AC 16 and AC 31 say so. See question 2.
- `DECISION FLAGGED FOR REVIEW: `/model <id>` updates the session's provider and model on the server, and the client then selects that model vs a client-only change` - a handler cannot write the selector. The current provider wins when two offer the same id.
- `DECISION FLAGGED FOR REVIEW: a command sent while a turn runs is dispatched at once vs queued like a message` - the queue sends its text to the model. `/compact` answers its unavailable text.
- `DECISION FLAGGED FOR REVIEW: any compaction that changes nothing answers `No compactable history yet.` vs a second text for "would not save tokens"` - the service returns the same kept result for both.
- `DECISION FLAGGED FOR REVIEW: the export holds the attachments its events reference vs every attachment of the owner` - attachments belong to a user, not a session. Messages sent today store no attachment reference, so theirs cannot be exported.
- `DECISION FLAGGED FOR REVIEW: subagent children are the sessions named by the `subagent/child` events vs every child session` - forks and rewinds are children too.

- `DECISION FLAGGED FOR REVIEW: `/feedback <text>` answers one line vs adding dsh's `Anonymous user: {userId}.`` - AC 28 fixes the answer, and the harness has no such id.

## Questions for the owner

1. **Installing `fflate`.** It is not in `node_modules`, and delegates do not install packages. Who installs it,
   and may the implementer do it? `node_modules/@decaf-ts` holds 29 symlinks that an install could replace. It
   blocks the export (C33, C36), the API structure check (C45) and, through step 8 of the live scenario, the
   end of S6 (C49).
2. **Permission.** The four modes of the composer do not reach the server (`TICKET-20-12-2026-03`), so choosing
   one in the new popup changes the label and not what the agent may do; `/permission read-only` does change
   it. Is that acceptable until the ticket is done? The build does not wait.

## Throughput

- **Blocking first steps:** S1 (the `src/shared/commands` contract and the registry); `fflate` before the export
  half of S3, and so before S6 can close.
- **Independent workstreams:** after S1, lane API (S2, S3) and lane client (S4, S5) share no file. S6 waits for both.
- **Shared mutable state:** `REPORT.md` and `checks.md` (each lane edits only its own lines), and the files below.
- **Smallest safe decomposition:** two implementers, one per lane, with S1 done by the API lane first. One
  implementer in the order S1 to S6 also works; it is slower, not riskier.

## Slices

The slice ids are those of `checks.md`. `plan.md` groups its criteria under S1 to S5 in another order: join by AC
number, never by S number.

| Slice | Group | Content | Checks | Needs |
| --- | --- | --- | --- | --- |
| S1 | API | shared contract, parser, line dispatch, events, session catalogue, command projection | C1-C10, C20, C34, C37, C39; the integration proof of C1 runs `/goal` and closes with S2 | nothing |
| S2 | API | built-in bundle and the seven grammars | C25-C28, C30-C32, C35, C38 | S1 |
| S3 | API | feedback route, export | C33, C36, C40, C45 | S2, `fflate` |
| S4 | client | menu, matching, keys, `+`, directory, transport | C11-C14 | S1 |
| S5 | client | popup select, chip, dialog, outcomes, transcript row, export download | C16-C19, C21-C24, C29, C41-C44 | S4 |
| S6 | client | dsh comparison, structure, docs, live scenario | C15, C46-C49 | S3, S5 |

What the client slices give without the API slices, should the order change:

| Slice | Without the API |
| --- | --- |
| S4 | the menu opens and filters, but `GET /commands` lists only plugin commands, without names or hints; File, Model and Permission are client rows and show |
| S5 | File, the Model popup and the Permission popup work. Goal, Plan, Feedback, Compact, Export, typed commands and the transcript row do not |
| S6 | cannot pass |

## Shared files

| File | Slice | Change | Also changed by |
| --- | --- | --- | --- |
| `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.{ts,html,spec.ts}` | S4, S5 | menu, popup, chip, send routing | workspace-files-tab-parity; live message ids (uncommitted when this was written) |
| `src/ui/harness/workspaces/harness-workspace-chat/{theme.ts,README.md}` | S4, S5 | new slots | workspace-files-tab-parity |
| `src/ui/harness/workspaces/workspace.service.ts` | S5 | append the command row after a dispatch | workspace-files-tab-parity; live message ids |
| `src/ui/agent/types.ts`, `src/ui/agent/services/AgentChatService.ts` | S5 | the command row | live message ids |
| `src/ui/agent/tokens/agent-chat.tokens.ts`, `src/ui/agent/index.ts` | S4, S5 | token, exports | skills-parity |
| `src/ui/agent/components/{chat-composer,chat-slash-commands}/*.spec.ts` | S4 | repair 5 stale assertions | whoever takes `BUG-22-12-2026-11` |
| `src/frontend/tsconfig.spec.json`, `src/frontend/angular.json` | S4, S5 | spec folders | the other three specs; frontend test globs |
| `src/frontend/src/app/services/harness-api.client.ts`, `src/frontend/src/app/app.config.ts` | S4, S5 | session routes, provider | skills-parity (token provider) |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` | S4, S5 | `component.agent.slash_commands`, `harness.commands` | the other three specs; browser |
| `src/shared/index.ts` | S1 | one export line | skills-parity |
| `src/plugins/builtin/profiles.ts` | S2 | the bundle | hooks-parity and skills-parity work in the same folder (`base.bundle.ts`) |
| `package.json`, `package-lock.json` | S3 | `fflate` | hooks-parity (`build:plugins`) |
| `PARITY.md`, `README.md`, `workdocs/5-HowToUse.md` | S6 | docs | every spec and task |

Order between specs: only slice W of skills-parity waits for this spec (it uses
`DcfHarnessCommandDirectoryService`) and must land with or right after S5. skills-parity AC 13 sends an unknown `/name` as plain text while AC 24 here
refuses it in the composer. Both hold if the composer refuses and the server passes the text through; until
skills-parity supplies its rows, a typed `/skill-name` is refused in the composer. Let one spec finish
`harness-workspace-chat` before workspace-files-tab-parity starts on it.

## State entries

For `workdocs/ai/specs/STATE.md`, which this planner may not edit. `plan.md` cites AD-044 and AD-045, so
`validate_plan.py` reports 2 errors until those two rows are there; with them it passes (checked on a copy).
If the numbers change, change them in `plan.md` `## Differences from the source` too.

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-040 | A slash command writes `command/run { commandId, name, definitionId?, rawInput? }` and `command/done { commandId, result }`; `command/dispatch`, `command/result` and `command/error` are no longer written | one foldable pair per invocation; spec `commands-parity` door 1 | active | 2026-12-21 |
| AD-041 | `CommandDescriptor` carries `name`, `definitionId?` and `input?: { hint, attachments? }`; a missing `name` is derived from the contribution id; first-party ids are `harness.command.<name>` | stable names and identities for menu, aliases and claims; spec `commands-parity` doors 2 and 5 | active | 2026-12-21 |
| AD-042 | `feedback/record { category?, description?, source: 'command' \| 'dialog' }` with the seven dsh categories, never sent to the model | one taxonomy for every feedback surface; spec `commands-parity` door 3 | active | 2026-12-21 |
| AD-043 | The session export is a ZIP with `session.jsonl`, `subagents/<id>.jsonl` and `attachments/<sha256>`, built with `fflate` | dsh archive with attachments; spec `commands-parity` door 4 and OD-3 | active | 2026-12-21 |
| AD-044 | Command aliases ship in `en` and `pt`, not `zh` | the harness ships those two locales; spec `commands-parity` OD-1, recommended option applied on the approval "commands-parity, hooks-parity, skills-parity e workspace-files-tab-parity pode aprovar", not confirmed individually | active | 2026-12-21 |
| AD-045 | The export file is `harness-session-<id>.zip`, not `dsh-session-<id>.zip` | product name; spec `commands-parity` OD-7, applied the same way as AD-044 | active | 2026-12-21 |
| AD-046 | A command line references attachments as `{ id }` of `POST /attachments` | one upload path with one owner check; spec `commands-parity` door 6 | active | 2026-12-21 |

## Baseline gates

| Gate | Result | Time |
| --- | --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 | 6 s |
| `npx tsc -p src/frontend/tsconfig.app.json --noEmit` | exit 0 | 4 s |
| `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | exit 0 | 5 s |
| `npx eslint` on the touched paths that exist | exit 0 | 4 s |
| `npx jest tests/unit/server/command-dispatcher-service.test.ts` | 18 passed | 2 s |
| `npx jest tests/integration/server/task-routing-commands.test.ts` | 16 passed | 8 s |
| `npx jest` on dispatcher, profiles, projections, compaction, goal, plan and structure unit tests | 16 suites, 111 passed | 10 s |
| nine frontend spec files, with `evidence/baseline/tsconfig.json` | 185 passed, 10 failed | 40 s |

The typecheck, lint and integration runs were made at `cd6a57e` to `8180231`; the unit and frontend runs at the
base commit. Neighbours' uncommitted files were in the checkout. The full suite was not measured.

The 10 failures exist before this work (stale palette assertions, `BUG-22-12-2026-11`):

- `chat-slash-commands`: "highlights an option on mouse move", "keeps one state class over its base slot in computed style with core.css loaded"
- `chat-composer`: "renders every theme slot and every union key with its fallback", "shows a visible focus outline and a 24 by 24 target on every interactive element", "keeps one state class over its base slot in computed style with core.css loaded"
- `chat-attachment-input`: "keeps one state class ...", "shows a visible focus outline ..."
- `agent-chat`: "keeps one state class ...", "renders the empty transcript state before any message", "shows a visible focus indicator ..."

S4 repairs the first five, because those two files join the default run. The other five stay.

## Findings outside the scope

- `TICKET-22-12-2026-04-active-goals-never-start-their-rounds.md`: nothing runs the goal driver, so `/goal <objective>`
  records a goal and the agent does not start on it by itself.
- `README.md` and `workdocs/5-HowToUse.md` ("Slash commands") promise that `/skill-name` invokes a skill from the
  composer. skills-parity builds that.

## Complexity

- Score: 8
- Justification: 49 checks, 6 one-way doors, 2 lanes over server, plugins and client, new durable events and a new dependency; about 30 source files, beyond one 150k-token run.

## Regression test

required: the existing `task-routing-commands.test.ts` and `command-dispatcher-service.test.ts` guard the present dispatch routes (C39; their event-name assertions change with door 1), the existing agent-chat popover test guards the other consumer of the menu (C48), and `workspace.service.spec.ts` runs in the `fe` group.

## Tokens

- planner: not available
- implementer (API lane): not available
- implementer (client lane): not available
- implementer (client lane, S6): not available

## Implementation — API lane

S1 (`0911637`), S2 (`fb2047e`) and S3 (`0c4b98a`) are committed on `spec/terminal-plugin-owned-ui`.
The full lane report with proof output, deviations, flagged decisions and documented symbols is in
`evidence/API-REPORT.md`.

- S1: shared `src/shared/commands` contract and parser, `command/run` + `command/done` lifecycle,
  `POST /sessions/:id/commands { line }`, `GET /sessions/:id/commands`, `projectSessionCommands`.
- S2: built-in `commands` bundle for `web`/`desktop` with the seven first-party handlers, `feedback/record`
  and `recordFeedback`.
- S3: `POST /sessions/:id/feedback` and `GET /sessions/:id/export`. Per the owner's amendment of
  2026-12-22, `fflate` is an optional peer dependency loaded lazily; without it export answers 501
  `SessionExportUnavailableError` and `/export` shows the install message. `plan.md` door 4 and OD-3
  and `evidence/structure.py` were updated to match.
- Remaining: S4–S6 (client lane). The full Build line currently fails only in the client lane's
  uncommitted files (see `evidence/API-REPORT.md`).

## Implementation — client lane

S4 (`45430a5`) and S5 (`39bddf1`) are committed on `spec/terminal-plugin-owned-ui`. The full lane
report with reference map, proof output, deviations, flagged decisions and documented symbols is in
`evidence/CLIENT-REPORT.md`.

- S4: command menu model and component, composer slash-menu combobox contract, directory service and
  `AgentCommandTransport` (HTTP transport, session catalogue with `GET /commands` fallback, export
  download with bearer token, catalog stream), i18n keys.
- S5: popup select, feedback dialog, claim chip, workspace-chat dispatch kinds and Send routing,
  command transcript rows with linked-event presentations, `/model` mirroring and `/export` download.
- Remaining: S6 (live scenario, dsh comparison, docs, `Walked:` line) - closed in `## Implementation — S6` below.

## Implementation — S6 (live, docs)

S6 is committed on `spec/terminal-plugin-owned-ui`. The full live evidence is in
`evidence/live-commands-{main,keyboard,shots}.json` and the screenshots in `evidence/`.

- **Docs.** `PARITY.md` moves `command/*` and `feedback/*` out of the dropped row, adds
  `feedback/message-feedback` to the dropped row, and maps `interaction/commands`,
  `client/ui-commands`, `client/ui-input-trigger`, `goal/command-goal`, `compaction/command-compact`,
  `feedback/command-feedback`, `client/ui-message-feedback`, `session-query/session-log-export`,
  `interaction/permission-presets`, `client/ui-permission-presets` and `client/ui-model-selection`.
  `README.md` and `workdocs/5-HowToUse.md` replace the old "Slash commands" paragraph with the
  command menu, skills rows and host-command precedence (`e5b863dd`). `AGENTS.md` module map notes
  the command plane (`78356ee3`). `DESIGN.md` is unchanged: no token or menu rule changed.
  `checks.md` `**Walked:**` is filled; `STATE.md` AD-044 (en/pt aliases) and AD-045
  (`harness-session-<id>.zip`) are present and match the implementation.
- **Live scenario (C15, C49).** Scratch copy of HEAD, `build-scripts --dev`, mock LLM on
  `127.0.0.1:4871`, `ng serve` on `127.0.0.1:4872`, fresh `HARNESS__HOME`/`PERSISTENCE__ROOT`,
  one registered workspace. All nine steps of `IMPLEMENTER-PROMPT.md` hold, wide 1440x900 and
  390x844, light and dark, including the keyboard-only steps 1, 2 and 6 (focus never on `body`).
  C15 accessibility snapshot matches the dsh structure: `listbox`, `Add` and `Commands` section
  texts, option names/descriptions in snapshot order, followed by the `Skills` section added by
  skills-parity W (`genui` is its one user-invocable skill in this scratch home). Deviation
  flagged: the listbox accessible name is the existing localized "Slash commands" instead of the
  snapshot's "Trigger suggestions"; i18n `en.json`/`pt.json` were dirty from a neighbour task, so
  the label key was not changed.
- **`/export`.** With `fflate` (present in the scratch `node_modules`): choosing Export downloads
  `harness-session-<id>.zip` holding `session.jsonl` (15 lines = 15 events). Without `fflate`
  (second scratch copy with a `node_modules` shadow without `fflate`): `GET /sessions/:id/export`
  answers 501 `SessionExportUnavailableError` and `/export` shows the install toast; screenshot
  `evidence/after-export-missing-fflate-wide-light.png`.
- **Live finding fixed (`8fbc672`).** The composer's hidden attachment trigger was still visible
  next to the `+` button: `className="hidden"` was appended to the component's inner
  `inline-flex` root and lost to it. The input now sits in a `hidden` wrapper (and the workspace
  spec asserts the wrapper class); all 32 after screenshots were retaken on the fixed build.
- **Regression gates.** `structure.py api`, `structure.py client`, C47 listing (9 spec files), C48
  baseline (`agent-chat` spec, 43 tests) and the `check_proofs.py commands-parity` run pass.
- **`DECISION FLAGGED FOR REVIEW: baseline tsconfig path mappings updated for plugin-owned UI`** -
  `evidence/baseline/tsconfig.json` gained `@decaf-ts/harness-files/ui`,
  `@decaf-ts/harness-webhook/ui` and `@decaf-ts/harness-hooks/ui`, matching the current
  `src/frontend/tsconfig.json`; without them C48 failed before running on the plugins' UI entries
  added after the baseline was written (`CLIENT-REPORT.md` had recorded the earlier blocked state).
- **Screenshots (uncommitted).** AFTER: `evidence/after-{menu,fuzzy,empty-query,popup,chip,dialog,transcript-row,error-toast}-{wide,390}-{light,dark}.png`
  plus `after-export-missing-fflate-wide-light.png`. BEFORE (base revision `c4c5f21e`, built
  in its own scratch copy): `evidence/before-{menu,composer}-{wide,390}-{light,dark}.png` show the
  workspace chat with `/` typed and the composer row with the attach button and no command menu or
  `+` button. The other states (fuzzy query, empty query, popup, chip, dialog, transcript row,
  error toast) did not exist at the base revision and have no BEFORE.
- **Quality checklist.** states/feedback: empty query, popup no-results, error toast, refused
  compact, feedback toast verified live; accessibility: listbox/option roles, `aria-selected`,
  `aria-activedescendant`, focus kept in textarea, dialog search autofocus, keyboard walk verified
  live; contrast/light/dark: token pairs and `.dcf-palette-dark` verified in screenshots; reduced
  motion: no new animations; kit findings: none new (the attachment trigger wrapper is a local
  layout fix, not a kit defect). The composer `+` button and the skill rows from W were also
  covered by the live menu walk.
