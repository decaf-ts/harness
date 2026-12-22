# Review — commands-parity S1–S6 and skills-parity slice W (C13, C15)

Head reviewed: `1bc49275` (`docs(commands): write the S6 final report`), read from a
`git archive` copy under the reviewer scratchpad with linked `node_modules`, own
`HARNESS__HOME`/`HOME`/`PERSISTENCE__ROOT`, mock LLM, ports 4881/4882. Neighbours
committed to the branch while the review ran (first `980b64eb`); they are not part
of this review. Cleanup done: servers killed by PID, scratch copy removed with
`rimraf`.

## Structure and proofs

- `python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py api` -> exit 0.
- `python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py client` -> exit 0.
  Its demands match the prompt's tree, class/selector/theme names and `fflate`
  peer/dev rule.
- `python3 .../spec-lean/scripts/check_proofs.py commands-parity` -> 59 pass, 0 fail
  (exit 1 only because the shared tree is dirty from neighbour tasks and the
  untracked evidence PNGs: `hooks-parity` docs, `api.pid`, workspace-files proofs).
- Unit suite (`parse-command`, `command-dispatcher-service`, `command-projection`,
  `commands-bundle`): 4 suites, 38 passed.
- Integration (`session-commands`, `session-export`, `session-feedback`): 3 suites,
  9 passed. Extra `session-export-missing.test.ts`: 2 passed.
- Legacy (`task-routing-commands`, `profiles`): 2 suites, 21 passed. Event-name
  assertions changed to `command/run`/`command/done`; responses, statuses and
  redaction claims kept, including the `result.text` JSON shape.
- Skills slice W: `skills-host-command.test.ts` [C13] -> 1 passed.
- C47: default `ng test --list-tests` lists all 9 spec files.
- C48: baseline `agent-chat` spec -> 43 passed.
- `fe` run (nine spec files): 10 test files (command-menu.spec.ts included), 128 passed.
- Typecheck with the project binary `./node_modules/.bin/tsc` (6.0.3):
  `tsconfig.json`, `src/frontend/tsconfig.app.json`, `src/frontend/tsconfig.spec.json`
  all exit 0. `npx tsc` resolves global 5.8.3 here and fails TS5103 on
  `ignoreDeprecations` (environment note, same as API-REPORT).
- `npx eslint` on the checks.md path set: exit 1, one error —
  `src/frontend/src/app/services/harness-api.client.ts:2612 'payloadAnswer' is
  assigned a value but never used`. Present at the base commit
  (`git show 01f5fe31:src/frontend/src/app/services/harness-api.client.ts` line 2428,
  from `8cf81bde`), untouched by this task; pre-existing, note N1.

## Live scenario at the head (wide 1440x900 light, plus 390x844 dark menu)

Own server (mock LLM) and `ng serve` from the scratch copy; API base injected in
the scratch `index.html` only. Captures: `evidence/review-head-{menu-wide-light,
menu-390-dark,dialog-wide-light,popup-wide-light,transcript-row-wide-light}.png`.

1. `/` opens `listbox "Slash commands"` with Add (File, Goal, Plan, Feedback),
   Commands (Compact, Permission, Model, Export), Skills (genui), each with its
   glyph; option texts/order match the dsh snapshot (`command-menu.expected.md`).
   `GET /sessions` count unchanged while typing (`/` and in a fresh conversation).
   Deviation: accessible name is the localized "Slash commands", not dsh's
   "Trigger suggestions" (flagged in the reports) — note N4.
2. Escape closes and refocuses the textarea; `+` opens the same menu. `/cpt` ->
   Compact only, no headings. `/xyz` -> "No matching commands".
3. Goal picked from the menu claims the draft; `ship it` + Send creates one
   success row (no assistant turn) and survives reload.
4. `/plan` twice -> `Plan mode on`, `Plan mode off`.
5. Feedback picked bare opens the dialog with 7 categories; submit shows
   `Thanks for your feedback`, no row. `/feedback key sk-abc1234567890abcdef` ->
   row + `feedback/record description: "key [REDACTED]"`; the key is in no event.
6. Model and Permission popups open focused on the current value, filter, apply
   (deepseek-flash, Bypass permissions) and keep the `keep me` draft.
7. Attachment (`note.txt`) + `/compact` -> `This command does not accept
   attachments.`, draft and card kept. `/nope` via Send -> `Unknown command: /nope`,
   draft kept. See F1 for Enter.
8. Export from the menu downloads `harness-session-agent-chat-…-1.zip` holding
   `session.jsonl` (15 events), and adds its row.
9. Keyboard only: `+` reached by one Tab from the textarea, Enter opens the menu
   and returns focus to the textarea, ArrowDown moves the highlight with
   `aria-activedescendant` on the focused textarea naming an existing option id,
   Enter on Model opens the combobox popup focused with an existing
   `aria-activedescendant`, typing `gpt` filters to 2 options, Enter picks
   `gpt-5-mini` and returns focus to the textarea. Focus never on `body`.

API probes on the live server: `{}` -> 400 ValidationError; `{ line: 123 }` -> 400;
8001 chars -> 400 and 8000 -> 200; 11 attachments -> 400; `/nope` -> 404; feedback
unknown category / 8001 chars -> 400 and 201 with redacted description; disabled
plugin hiding/403 covered by C8 and SCENARIO 7. Export/secret/entry-name/subagent
claims pass by test; archive redaction and cap read in `SessionExportService`.

## Findings — refusing

### F1 (Major) Enter on a typed unknown command is swallowed while the menu shows "No matching commands"

- Where: `src/ui/agent/components/chat-composer/chat-composer.component.ts:160`
  (intercepts `Enter` whenever `slashMenuOpen()`), `chat-slash-commands.component.ts:205-231`
  (`pickActive`/`selectActive` no-op on an empty filtered list),
  `harness-workspace-chat.component.ts:557` (`handleSlashPick`).
- Proof (live browser at head `1bc49275`, new conversation): click the composer,
  type `/nope`, press Enter. Snapshot after Enter:
  `- heading "No matching commands" [level=1]` and `- text: /nope` — no toast, no
  POST `/sessions/:id/commands` (network list shows none), draft stays. Clicking the
  Send button in the same state prints `Unknown command: /nope` and keeps the draft.
- Required: the Enter key (the composer's own hint is "Enter to send") must submit
  the draft when there is no highlighted candidate, so the refusal
  `Unknown command: /nope` appears — upstream dsh `controller.ts arbitrate('enter')`
  returns `'pass'` when `state.highlight === null`; the live scenario step 7 expects
  `Send /nope` to refuse with `Unknown command: /nope`. `Tab` on the same state is
  also swallowed instead of moving focus.
- Why the tests miss it: `C24` in `harness-workspace-chat.component.spec.ts:865`
  types `/nope ` (trailing space), which closes the menu and exercises the
  `handleSend` path only. No test presses Enter with `/xyz`/`/nope` (no matches).

## Notes (non-refusing)

- N1: pre-existing lint error in `harness-api.client.ts:2612` (base line 2428); the
  REPORT's "eslint exit 0" is not reproducible at this head. Out of scope; owner may
  file a BUG.
- N2: `npx tsc` picks global TypeScript 5.8.3 (fails TS5103 on the frontend
  tsconfigs); the project local 6.0.3 passes all three. The checks.md Build line
  written with `npx tsc` is environment-sensitive.
- N3: `sk-abc1234567890abcdef` appears in `tests/unit/plugins/builtin/commands-bundle.test.ts:491`,
  `tests/unit/server/command-dispatcher-service.test.ts:658` and `checks.md:90,224`.
  It is a synthetic redaction fixture, not a credential; `workdocs/ai/project/secret-allowlist.md`
  does not exist, so the owner may list it (path + test fixture).
- N4: menu listbox accessible name "Slash commands" vs the dsh snapshot's
  "Trigger suggestions"; flagged by the implementer, localized label is fine.
- N5: the REPORT/walk text says the `/feedback` row shows `key [REDACTED]`; live,
  the row shows the ack `Feedback recorded for session …` (as AC 28/dsh specify)
  while the redacted remark is in `feedback/record`. The linked-event rendering
  works when a result carries `sourceEventSeq` (C43 test), but the `/feedback`
  handler does not link its `feedback/record` seq. Decision wording imprecise, not
  a check failure.
- N6: `code_quality_checker.py` structural heuristics only: `CommandDispatcherService.ts`
  945 lines, `session.commands.ts` functions > 50 lines, etc. Supporting evidence,
  no proof of defect. The pr_analyzer run over `01f5fe31..HEAD` spans 1,178 files
  from all parallel tasks, so its score/verdict is not attributable to this task;
  its "sql injection"/"hardcoded secrets" hits are doc/spec placeholder matches.
- N7: historical harness-api/client and chat-composer docs/comments read; one stale
  doc fixed below.

## Flagged decisions (all judged sound)

- REPORT.md `## Decision`: line-only 200 vs legacy 201 (contract kept; tests pass);
  derived command name `dummy-echo` (reachable by id; C8 asserts it); transport
  beside token in `src/ui/agent/tokens` (wire types stay in shared); attachment ids
  on the wire with `AttachmentService` owner check (verified `findOwned`);
  bare Feedback opens dialog and Space after `/feedback` claims (matches dsh and
  live); claim chip as own component in `chatComposerTop` (textarea cannot hold a
  chip); `/feedback` `recordInput: false` (remark lives once in `feedback/record`);
  Permission popup four composer modes vs three server presets (owner accepted
  label-only until TICKET-20-12-2026-03; live shows label change); `/model` updates
  session row and mirrors on the client (live applied); command during a turn
  dispatched not queued (C42; no model text); empty compaction text (matches
  `BasicCompactionService`); export holds referenced attachments only; subagent
  children from `subagent/child` events only (fork excluded, C33); `/feedback`
  one-line ack (AC 28); baseline tsconfig plugin UI mappings (required for C48,
  matches frontend tsconfig).
- API-REPORT decisions: `fflate` optional peer + devDependency (owner decision),
  structure.py updated to match, 501 `SessionExportUnavailableError`,
  `src/core/session/export.ts` added for shared loader/message (keeps module
  boundaries), extra missing-fflate integration test (ran, 2 passed), package-lock
  staged without neighbour lines — all sound.
- CLIENT-REPORT decisions: S4/S5 split commits, claim chip/token uses `/<name>`,
  flat popup options, `/model` result mirrored by parsing `Model: p/m`, linked-event
  fallback to `text`, `AgentChatRole "command"` extension — all sound.

## Documentation fixed by reviewer

- DOC FIXED: `src/plugins/commands/CommandRegistry.ts:202` — `entries()` `@return`
  now lists `recordInput?` and `timeoutMs?` (commit `c6214fe`,
  `DECAF-895 docs(commands): document entries fields in CommandRegistry`); root
  `tsc --noEmit` and eslint on the file exit 0.

## Token report

- reviewer: not available

CHANGES REQUESTED
STATUS: DONE
