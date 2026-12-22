# Implementation report — commands-parity, lane API

Workdir: `/home/demerson/development/pdm/harness`, branch `spec/terminal-plugin-owned-ui`.
Lane: API (S1, S2, S3). S4, S5 and S6 belong to the client lane.

## Commits

| Slice | Commit | Subject |
| --- | --- | --- |
| spec setup | `08b2a1d` | `DECAF-895 docs(commands): record commands-parity spec, state entries and goal ticket` |
| S1 | `0911637` | `DECAF-895 feat(commands): S1 shared contract, line dispatch and command projection` |
| S2 | `fb2047e` | `DECAF-895 feat(commands): S2 built-in bundle and first-party command grammars` |
| S3 | `0c4b98a` | `DECAF-895 feat(commands): S3 feedback route and optional session export` |

## What was built

### Spec setup (`08b2a1d`)

- Copied AD-044 and AD-045 from `REPORT.md` `## State entries` into `workdocs/ai/specs/STATE.md`. `validate_plan.py` gives 0 errors (0 warnings).
- Committed the `commands-parity` spec folder (plan.md, checks.md, REPORT.md, prompts, evidence/structure.py, evidence/baseline/tsconfig.json) and `TICKET-22-12-2026-04-active-goals-never-start-their-rounds.md`.
- Did not install or copy `fflate` into the checkout; the owner approved its presence in chat and `fflate` 0.8.4 is in `node_modules` (integrity `sha512-31zLjOeUJqsPvFbeH42HtJbWsD1yuoqmx8qkBr34rC7FbWbN8R8wdFydoXLcT2zM+LjOdXZxUQ6e7lcub5vuoQ==`, MIT, no dependencies).

### S1 — shared contract, parser, line dispatch, events, catalogue, projection

- `src/shared/commands/{types,builtin,parse-command,index}.ts`; re-exported from `src/shared/index.ts`.
  - `CommandDescriptor` moved to the shared wire type (door 2 shape plus optional palette fields on the global route), re-exported from `src/plugins/commands/types.ts`.
  - `parseCommand` keeps the separator and lowercases the name; `resolveCommand` makes exact names win over `en`/`pt` aliases (`compactar` -> `harness.command.compact`).
  - `registerCommandEventTypes()` registers `command/run`, `command/done`, `feedback/record` as log-only types (no `messageRole`).
- `CommandRegistry` stores `recordInput` and `timeoutMs` execution options; `CommandValidationError` added to `src/plugins/commands/errors.ts`.
- `CommandDispatcherService`:
  - `list()` keeps the palette descriptors (adds `name`, `definitionId?`, `input?`).
  - `listForSession()` returns the door-2 wire shape sorted by `name`, without handler metadata and without disabled-plugin commands; unknown session is 404.
  - `executeLine(sessionId, line, attachments)` validates the line/bounds/attachment shape (400, appends nothing), resolves the command or alias (404/403/409, appends nothing), awaits `command/run`, refuses undeclared attachments with `{ kind: 'error', text: 'This command does not accept attachments.' }`, runs the handler under its bounded timeout, filters `sourceEventSeq` (kept only for an existing non-`command/*` event of the same session), and awaits `command/done`. A thrown handler error settles as error twice-paired and answers 200; a timeout writes `command/done` as error and answers 504.
  - `dispatch()` keeps its responses, error classes and 500/503/504 answers while writing the paired `command/run` / `command/done` events. Legacy non-`CommandResult` values wrap as `{ kind: 'success', text: <redacted JSON, max 8000 chars> }`.
- `SessionsController`: `GET /sessions/:id/commands`; `POST /sessions/:id/commands` accepts `{ line, attachments? }` (HTTP 200) and keeps the legacy `{ commandId, args }` body (201).
- `projectSessionCommands(events)` in `src/shared/session/projections.ts` folds the pair into `{ commandId, name, definitionId?, rawInput?, status, text?, linkedEvent?, seq, ts }`.

### S2 — built-in bundle and the seven grammars

- `src/plugins/builtin/commands.bundle.ts` registers the seven first-party `command` contributions (`harness.command.{goal,plan,feedback,compact,permission,model,export}`) and handlers through `ctx.effect`; added to the `web` and `desktop` profiles (`BUILTIN_BUNDLES`, `BUILTIN_BUNDLE_ORDER`).
- `src/plugins/commands/handlers/goal.command.ts`: dsh `/goal` grammar (show/create/edit/pause/resume/clear; control words only as the whole input; `GoalError` becomes an error result without ids/revisions, `GOAL_STATE_CORRUPT` is rethrown). Attachments are checked before mutation and append one `user/message` composed by `AttachmentService.composeUserMessage` with `Reference attachments for the goal objective.`.
- `src/plugins/commands/handlers/session.commands.ts`: plan (toggle/on/off, `Plan mode on`/`Plan mode off`), permission (`PermissionPresetService` select/current), model (`LlmSelector.providers()` validation, current provider wins, `updateSession`, `Model: <provider>/<model>`), compact (`CompactionService.compact({ reason: 'manual' })`, `coveredMessageCount` and token savings, `sourceEventSeq` = compaction event, dsh usage/unavailable texts, 120 s bound), feedback (`recordInput: false`, dsh texts), export (see S3 behavior below).
- `src/core/session/feedback.ts`: `recordFeedback` trims and redacts, validates the category/source, appends `feedback/record { category?, description?, source }` and returns the event `seq`.

### S3 — feedback route and optional export

- `POST /sessions/:id/feedback` returns 201 `{ seq }`, 400 for an unknown category, non-string description or description over 8000 chars, 404 for an unknown session, and appends no `command/*` event. It records `source: 'dialog'`.
- `SessionExportService` builds the ZIP with `fflate`: `session.jsonl` (events redacted through `redactDeep`), `subagents/<id>.jsonl` per `subagent/child` child (forks and rewinds excluded), `attachments/<sha256>` for attachment references in the exported events, read through `AttachmentService` with the caller's context, deduplicated by content hash, entry names fixed or sha256 only. The uncompressed total is summed before the first ZIP byte; over 200 MiB answers 413 (`SessionExportTooLargeError`). `GET /sessions/:id/export` answers `application/zip` named `harness-session-<id>.zip`; unknown session is 404.
- `fflate` is an optional **peerDependency** (owner amendment 2026-12-22), marked optional in `peerDependenciesMeta`, plus a devDependency for the harness tests; never in `dependencies`. `src/core/session/export.ts` loads it with a dynamic `import("fflate")` (no top-level `fflate` import anywhere in `src/`). Without the package, `GET /sessions/:id/export` answers 501 `SessionExportUnavailableError` (`HarnessError`) with `SESSION_EXPORT_UNAVAILABLE_MESSAGE` telling the user to install the optional `fflate` package; the `/export` chat command returns that same message as an error result. With the package, `/export` returns `Session log download requested: /sessions/<id>/export` and the route serves the archive.
- `src/server/module.ts` provides `SessionExportService` (`sessions: requireService("harness-sessions")`, `attachments: tryService("harness-attachments")`); `SessionsController` injects it and `@Service("harness-sessions")`.
- Tests: `tests/integration/server/session-export.test.ts` (C33, C36), `tests/integration/server/session-feedback.test.ts` (C40), `tests/integration/server/session-export-missing.test.ts` (missing package + boot without it).

## Proof results (real output)

### Build line

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (`TSC_SERVER_EXIT=0`).
- `npx eslint --no-error-on-unmatched-pattern src/shared/commands src/shared/session/projections.ts src/core/session/feedback.ts src/core/session/export.ts src/plugins/commands src/plugins/builtin src/server/services src/server/controllers/sessions.controller.ts` -> exit 0 (`ESLint: No issues found`).
- The full `checks.md` Build line (`npx tsc -p src/frontend/...` and `npx eslint src/ui/agent src/ui/harness/workspaces src/frontend/src/app/services`) currently fails only in the client lane's uncommitted files, not in API files:
  - `src/frontend/tsconfig.app.json`: `error TS5103: Invalid value for '--ignoreDeprecations'` with the global `npx tsc` (5.8.3); with the local TypeScript 6.0.3 the remaining errors are in `src/frontend/src/app/pages/settings/providers-settings.component.ts`, `src/ui/harness/workspaces/harness-session-transcript.ts`, `src/ui/harness/workspaces/harness-workspace-chat/*` (uncommitted client-lane work: missing `@harness/agent` exports and `theme.command`).
  - `npx eslint src/ui/harness/workspaces src/frontend/src/app/services`: unused-vars in `src/frontend/src/app/services/harness-api.client.ts` and `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts` (client lane's uncommitted diff).
  - These are outside the API lane's files and are reported for rerun after the client lane commits.

### Run unit

```
✓ C20 the command projection folds one row and links sourceEventSeq
✓ C25 goal grammar maps each input to its GoalService call
✓ C26 goal attachments become one user followup only on create or edit
✓ C27 compact reports savings and returns the dsh usage and unavailable texts
✓ C28 feedback records the literal trimmed remark
✓ C30 plan toggles and sets plan mode
✓ C31 permission applies a preset and rejects unknown ids
✓ C32 model selects a known id and rejects unknown ids
✓ C35 secrets are redacted from command input and result
✓ C38 command and feedback events never reach the model request
...
✓ C3 a disabled plugin gives 403 and a missing handler 409 on a line
✓ C4 command run and done pair by commandId and a throw settles as error
✓ C5 recordInput false omits rawInput
✓ C6 sourceEventSeq is kept only for an existing domain event
✓ C7 undeclared attachments settle as error before the handler
✓ C10 legacy handler results are wrapped as success
✓ C37 handler timeouts settle as error at the declared bound
✓ C1 parseCommand keeps the separator and lowercases the name
✓ C2 parseCommand rejects non-command lines
✓ C9 aliases resolve by definitionId and exact names win
Tests:       38 passed, 38 total
```

### Run integration

```
PASS tests/integration/server/session-commands.test.ts
    ✓ C1 a command line runs the handler without a model turn
    ✓ C2 an invalid line returns 400 and appends nothing
    ✓ C3 an unknown command returns 404 and appends nothing
    ✓ C8 the session catalogue lists effective descriptors sorted by name
    ✓ C10 the legacy commandId body still dispatches dummy.echo
    ✓ C34 command bounds reject 8001 chars and 11 attachments
PASS tests/integration/server/session-export.test.ts
    ✓ C33 export returns a zip with the session subagents and attachments
    ✓ C36 export enforces the cap and confines entry names
PASS tests/integration/server/session-feedback.test.ts
    ✓ C40 the feedback route returns 201 400 and 404
Tests:       9 passed, 9 total
```

### Missing-package proof (separate command)

`tests/integration/server/session-export-missing.test.ts` mocks `fflate` to throw at require time and boots the harness:

```
    ✓ boots without the optional fflate package
    ✓ answers 501 on export and a clear /export message when fflate is missing
Tests:       2 passed, 2 total
```

### Run legacy

```
✓ SCENARIO 6 - dispatches dummy.echo from a session and from the command endpoint, records events, and rejects unknown/unhandled commands
✓ SCENARIO 7 - hides and rejects dummy.echo while the dummy plugin is disabled, then restores it on enable
✓ SCENARIO 14 - redacts a thrown CommandError from the HTTP 500 body and the persisted command/done event
...
Tests:       21 passed, 21 total
```

### C45 structure gate

```
$ python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py api
STRUCTURE_API_EXIT=0
```

### Plan validation

```
validate_plan: 0 error(s), 0 warning(s) in .../commands-parity/plan.md
```

## Deviations and flagged decisions

- `DECISION FLAGGED FOR REVIEW: fflate as optional peerDependency vs a runtime dependency — owner decision in chat on 2026-12-22`; `plan.md` door 4, the Export dependency assumption and OD-3 were amended to record it. `package.json` carries `fflate` in `peerDependencies`, `peerDependenciesMeta.fflate.optional: true`, and `devDependencies` (never `dependencies`). `package-lock.json` was edited by hand with the npm v3 shape for an optional peer (verified against a scratch `npm install --package-lock-only` probe): root `devDependencies`, root `peerDependencies`, root `peerDependenciesMeta`, and `node_modules/fflate` with `dev: true` and `license: MIT`.
- `DECISION FLAGGED FOR REVIEW: structure.py api gate updated to expect fflate in peerDependencies (optional in peerDependenciesMeta) and devDependencies, and reject it in dependencies — the original gate required it in dependencies, which contradicts the amended door 4/OD-3`.
- `DECISION FLAGGED FOR REVIEW: 501 SessionExportUnavailableError (HarnessError, code 501) vs an existing error class — no 501 class exists in src/shared/errors.ts; 501 Not Implemented is the closest fit for an optional capability missing. The message names `fflate` and tells the user to install it; the `/export` command returns the same message as an error result (the command stays offered, per the owner's "not offered or clear message" choice). With `fflate` present it returns `Session log download requested: /sessions/<id>/export`.
- `DECISION FLAGGED FOR REVIEW: added src/core/session/export.ts (not in the Files to change list) — shares SESSION_EXPORT_UNAVAILABLE_MESSAGE and loadFflate between the server export service and the plugin /export handler; src/plugins cannot import src/server and this keeps no top-level fflate import in src. Exports: SESSION_EXPORT_UNAVAILABLE_MESSAGE, FflateModule, loadFflate.
- `DECISION FLAGGED FOR REVIEW: tests/integration/server/session-export-missing.test.ts is an extra test file — proves boot without fflate and the 501/`/export` message; it is not in checks.md's Run integration list, so it was run explicitly and its output is recorded above.
- `DECISION FLAGGED FOR REVIEW: package-lock.json was staged through an index blob built from HEAD + only the fflate lines — the working tree had a neighbour's uncommitted plugins/files peerDependencies change; HEAD's lock contains only the fflate lines and the neighbour's change remains uncommitted in the working tree.`
- `npx tsc` resolved global TypeScript 5.8.3 in this shell (`npx tsc --version` -> 5.8.3) while `node_modules/typescript` is 6.0.3; server typecheck was run with `./node_modules/.bin/tsc` (6.0.3). The frontend spec/app checks in the Build line were run with the local 6.0.3 binary and failed only in neighbour files (above).
- Legacy note: `POST /sessions/:id/fork` answers 200 (AD-017), not 201; the export test asserts 200.

## Documented symbols (JSDoc updated/added in this change)

- `src/shared/commands/types.ts`: `COMMAND_RUN_EVENT`, `COMMAND_DONE_EVENT`, `FEEDBACK_RECORD_EVENT`, `CommandDefinitionId`, `CommandId`, `CommandInputDescriptor`, `CommandResultSuccess`, `CommandResultError`, `CommandResult`, `CommandExecution`, `CommandSubmitAttachment`, `CommandDescriptor`, `CommandRunPayload`, `CommandDonePayload`, `FeedbackCategory`, `FEEDBACK_CATEGORIES`, `FeedbackRecord`, `isFeedbackCategory`, `registerCommandEventTypes`.
- `src/shared/commands/builtin.ts`: `BUILTIN_COMMAND_DEFINITION_IDS`, `BuiltinCommandName`, `BUILTIN_COMMAND_NAMES`, `builtinCommandTokens`, `BUILTIN_COMMAND_ALIASES`, `builtinCommandName`, `builtinCommandDefinitionId`, `isBuiltinCommandDescriptor`.
- `src/shared/commands/parse-command.ts`: `ParsedCommand`, `parseCommand`, `resolveCommand`.
- `src/shared/session/projections.ts`: `SessionCommandStatus`, `SessionCommandProjection`, `projectSessionCommands`.
- `src/plugins/commands/types.ts`: `CommandInvocation`, `CommandHandler`, `CommandRegistration`, `CommandDispatchRequest`, `CommandDispatchResult` (re-exported shared types unchanged).
- `src/plugins/commands/errors.ts`: `CommandValidationError`.
- `src/plugins/commands/CommandRegistry.ts`: updated `register`, `entries` docs for `recordInput`/`timeoutMs`.
- `src/server/services/CommandDispatcherService.ts`: class doc, `CommandDispatcherDependencies`, `list`, `listForSession`, `executeLine`, `dispatch`.
- `src/server/services/SessionExportService.ts`: `SESSION_EXPORT_MAX_BYTES`, `SESSION_EXPORT_LOG_FILENAME`, `sessionExportFilename`, `SessionExportDependencies`, `SessionExportArchive`, `SessionExportService`, `exportSession`.
- `src/server/controllers/sessions.controller.ts`: `listCommands`, `dispatchCommand`, `exportSession`, `recordSessionFeedback`.
- `src/core/session/feedback.ts`: `FeedbackSessionLog`, `recordFeedback`.
- `src/core/session/export.ts`: `SESSION_EXPORT_UNAVAILABLE_MESSAGE`, `FflateModule`, `loadFflate`.
- `src/plugins/commands/handlers/goal.command.ts`: `GOAL_USAGE`, `GoalCommand`, `parseGoalCommand`, `GoalCommandGoals`, `GoalCommandAttachments`, `GoalCommandDependencies`, `createGoalCommandHandler`.
- `src/plugins/commands/handlers/session.commands.ts`: `PlanCommandDependencies`, `createPlanCommandHandler`, `PermissionCommandDependencies`, `createPermissionCommandHandler`, `ModelCommandDependencies`, `createModelCommandHandler`, `CompactCommandDependencies`, `createCompactCommandHandler`, `FeedbackCommandDependencies`, `createFeedbackCommandHandler`, `createExportCommandHandler`.
- `src/plugins/builtin/commands.bundle.ts`: `commandsBundle`.

## Steps left

- None for the API lane: S1, S2 and S3 are committed and their proofs pass.
- Client lane: S4, S5 and the S6 docs/live scenario. The client-lane uncommitted work currently breaks the frontend Build line (listed above).
- No `.aiignore` or `.env.*` file was read.

## Tokens

- implementer (API lane): not available

STATUS: DONE
