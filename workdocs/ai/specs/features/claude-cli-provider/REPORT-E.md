# Report of track E: the base of the CLIs

Closed: C1, C2, C3, C4, C5, C36, C60 (all nine routes), C61 (the eight routes with an id), C64, C67 (start, end and
failure of a process). C6 in the parts that exist. Nothing is half done.

## What changed

- **Core.** `LlmRoutingService.executeWithFallback` throws an error marked `noFallback: true` at once. `LLM_STREAM_CHANNEL` is exported
  by `src/backend/core/llm/public.ts`.
- **`plugins/providers/src/cli/shared`**: `CliProvider`, `CliProfile`, `CliSession` (door 4), `CliMcpServer`, `CliVariable`, tables, contracts.
- **`plugins/providers/src/cli/backend`**: `CliDriver` (door 2), `CliService` (`harness-cli`), `CliProcesses`, `findExecutable`,
  `inheritedEnvironment`, `cliChange` (the checks of `PUT`), the list of drivers, and the Claude driver with its state.
- **`cliBundle`**, second entry of the plugin (door 6): three models, three controllers, the service. Turning the plugin off waits
  for the processes to end.
- `package.json`: the Agent SDK as optional peer (door 5). `tsconfig.json`: `src/cli/ui` is out of the server build.
- `AGENTS.md` and `README.md` of the plugin.
- **The fake program**: `tests/integration/server/fixtures/fake-claude.cjs` (what it answers) and `fake-claude.ts` (`installFakeClaude`).

## Proofs

Run server (build of the root and of the plugin first, 9 passed):

```
✓ C1 finds the program and its login (4614 ms)
✓ C2 refuses a command that cannot run (2847 ms)
✓ C3 starts off and isolated, and keeps what is saved (4581 ms)
✓ C4 keeps a secret variable in the encrypted store (4579 ms)
✓ C6 off means no process and no model: the CLI (2681 ms)
✓ C6 off means no process and no model: the plugin (2979 ms)
✓ C6 off means no process and no model: the server (2775 ms)
✓ C60 refuses a caller without the token (2678 ms)
✓ C61 answers 404 for what does not exist (2611 ms)
```

Run cli (3 files, 36 passed) and run core:

```
✓ C5 cleans the environment of the program
✓ C64 another program needs only its driver (81 ms)
✓ C67 logs the life of a process without its content (71 ms)
✓ C36 stops the chain at a marked error (32 ms)
```

C36 was seen failing before the change (`Tests: 1 failed, 20 passed, 21 total`: the second provider was called).

| Gate | Result |
| --- | --- |
| `plugins/providers`, whole, `--testTimeout=60000` | `Tests: 291 passed, 291 total` |
| `tests/unit/structure`, `core/ai`, `core/llm`, `plugins/ai-bundles`, `plugins/required-fields` | `Tests: 1 failed, 261 passed, 262 total` |
| `npx tsc -p tsconfig.json --noEmit`, typecheck of the plugin | clean |
| `npx eslint` on what changed | clean |

The failure is `agents-module-map.test.ts`: the root `AGENTS.md` does not list `plugins/usage`, a plugin of the other spec.

**Baseline** (before any change): `plugins/providers` `Tests: 12 failed, 231 passed, 243 total`, all in `providers-service.test.ts`, and
`8 failed` when that file ran alone. They are the 5 s limit of a test at load 14: with 60 s none fails.
`tests/unit/core/ai` and `providers-ownership`: `34 passed`.

## Deviations and difficulties

- **The adapter seam of `guide.md` does not work.** `LlmSelector.createProviderService` uses a registered adapter only when the provider has an
  address, and `isConfigured` needs `baseUrl` or `service`. The contribution carries `service: <class>` instead.
- C6 "no model" is proved with the real selector and a fake driver (`tests/unit/cli/service.test.ts`), as the Claude driver gives no models yet. The server
  test proves the processes, and that `claude-cli` is not offered.
- `plugins/providers/tests/unit/bundle.test.ts` is outside the list: it asserted a single bundle.
- The SDK is not a dev dependency of the plugin, because nothing may be installed here.
- Windows (`taskkill`, `.cmd`, PowerShell command) is written and not run on Windows.
- Nothing of this track has a screen.

## Decisions

- DECISION FLAGGED FOR REVIEW: `GET /cli` and `GET /cli/:id` start `--version` and `auth status` also while the CLI is off vs nothing at all while off -
  criterion 1 and check C1 want the version and the login of a CLI that is off, and the screen needs them before the switch. Each process ends before the answer.
- DECISION FLAGGED FOR REVIEW: `bundle.test.ts` changed outside the list vs leaving it red - door 6 makes two bundles.
- DECISION FLAGGED FOR REVIEW: a part that is not made answers `ProvidersError` 501 vs `HarnessError` - a value import of the harness does not
  resolve from a built plugin.
- DECISION FLAGGED FOR REVIEW: the default profile is the field `CliProvider.profile` vs `isDefault` on each `CliProfile` - one field cannot have two defaults. The view still answers `isDefault`.
- DECISION FLAGGED FOR REVIEW: `timeLimit` in minutes, 30 by default, 1 to 1440 vs milliseconds - the plan gives no unit, and a person types it.
- DECISION FLAGGED FOR REVIEW: the time a login has left counts as expired from 5 minutes before its end vs at the end - the program may renew it a little earlier, and the
  renewal is what must not race.
- DECISION FLAGGED FOR REVIEW: a failed first fetch leaves the CLI on, with the reason only in the log vs refusing the switch - criterion 11 is about the fetch route, which gives the reason.
- DECISION FLAGGED FOR REVIEW: a model the CLI no longer announces leaves the list vs staying in it, off - criterion 8 does not say.
- DECISION FLAGGED FOR REVIEW: the interfaces have no `I` prefix, against the global `typescript` skill - the plan names `CliDriver`, and the repository uses none.

## For other tracks

Nobody has to edit `CliService.ts`, `CliDriver.ts`, `processes.ts`, `cli/index.ts` or `backend/index.ts`: everything below is already wired.

| Track | Files to fill |
| --- | --- |
| models and quota | `backend/claude/models.ts`, `claude/usage.ts`, `services/CliModels.ts`, `services/CliQuota.ts`, `model-list.ts`, `http/CliModelsController.ts` |
| conversation | `backend/claude/turn.ts`, `claude/ClaudeDriver.ts` (to add `open`), `services/CliConversations.ts`, `CliLlmService.ts`, new files such as `CliGate.ts`, `messages.ts` |
| profiles | `services/CliProfiles.ts`, `http/CliProfilesController.ts` |

What each one finds:

- **All.** `host.config(cli, profile)` gives what a driver needs, with secrets in it: never log it. `host.save(cli, (row) => fields)` writes the row of a CLI and offers
  its models again. `host.alone(key, work)` runs the writes of one row in order; do not nest it for the same row. Start every process with
  `config.processes`: `run` for a question, `start` for one that stays (the SDK takes it in `spawnClaudeCodeProcess`), `end` or `endAll({ conversation })` to stop.
  Environment of a start: `claudeEnvironment(config)`.
- **Tests.** Unit: `openBench()` in `plugins/providers/tests/unit/cli/support.ts`; `bench.install()` puts the fake on `PATH`. Server: copy the start of
  `cli-provider.base.test.ts` into a file of your own; always give `PATH`, because `cleanEnvironment` keeps the one of this computer and
  `~/.local/bin/claude` is real. The fake learns a command in `answers` of `fake-claude.cjs`. It is one file for three tracks: small commits.
- **Models.** The merge of C8 is made (`mergeModels`), with no test of its id. `CliModels.fetch` answers the stored list when the login waits to be renewed. A saved
  default of `claude-cli` is read by `providersBundle` before `cliBundle` offers it, so it does not come back by itself after a restart: look at
  `LlmSelector.loadDefaultSelection`. A selector bound to `claude-cli` when the CLI goes off stays bound; `conversations.turn` refuses it.
- **Quota.** `renewalPending(config)` (`claude/status.ts`) says when nothing may start; `ready()` already gives `status.stale`. C17 is proved here only for the state, without its id.
- **Conversation.** `CliConversations.turn` answers only a request without a `sessionId`; one with it is `501` until there are a workspace and a gate. `end(cli, reason)` is called when the
  CLI or the plugin goes off and when the server stops. Mark an error with `noFallback = true` after output; it must be a `BaseError`, or the loop wraps it and the mark is lost.
  `resolveConfig` of the service needs no key.
- **Profiles.** `login()` gives folder and token (secret `cliSecretName(cli, profile, "token")`). `remember()` keeps account, organization and plan, which criterion 37 compares.
  The key of a row is `<cli>.<profile>`; the id in the routes and the folder is `profile`.
- **Screen.** Labels under `harness.ai.cli.*` and help under `harness.ai.cli.help.*`: `command`, `isolated`, `way`, `mcpServers`, `environment`, `timeLimit`. `mcpServers` and
  `environment` are lists of objects, declared as `textarea`: they need a control that edits a list. The C64 test reads `src/cli/**/*.ts`, `ui` included, for the name of the program:
  put it in the JSON of the texts or take it from `label`.
- **Usage accounts (C59).** `Service.get("harness-cli")`: `list()` gives the ones that are on, `quota.read(id)` the windows.

For the root `AGENTS.md`, module map, line of `providers/`: add "and the CLIs installed on this computer (`src/cli`, `/cli` routes)".

For `PARITY.md`: "The CLI providers of the owner's DSH (`providers/cli/`) are ported to `plugins/providers/src/cli`, reorganised around one contract (`CliDriver`) and one entry
(`CliService`); today only Claude Code. Not ported: the copy of the login of the computer, the session registry in the settings (a table replaces it). Core: `LlmRoutingService` stops
at an error marked `noFallback`."

## Documented symbols

`CliProvider`, `CliProfile`, `CliSession`, `CliMcpServer`, `CliVariable`, the contracts of `shared/contracts.ts`, `CliDriver`, `CliConfig`, `CliRequest`, `CliChunk`, `CliConversation`, `CliService`,
`CliModels`, `CliQuota`, `CliConversations`, `CliProfiles`, `CliProcesses`, `findExecutable`, `spawnCommand`, `inheritedEnvironment`, `cliChange`, `orderModels`, `mergeModels`, `cliSecretName`,
`cliProviderId`, `createCliLlmService`, `claudeEnvironment`, `claudeStatus`, `renewalPending`, `signInCommand`, the three controllers, `registerCliBackend`, `cliBundle`; changed:
`executeWithFallback` and the module comment of `llm/public.ts`.

## Continuation (second run, 2026-12-23)

The first run was stopped by its quota with one slice uncommitted: `CliStatus` gained `reason`
(`renewal`, the login expired and only a conversation may start the CLI; `unanswered`, the program
was asked and did not tell), so that the answers say why they are stale:

- `claude/status.ts`: `claudeStatus` returns `reason: "renewal"` when `renewalPending`, and
  `reason: "unanswered"` when the program printed no login it could read.
- `CliService.ask` falls back to the last known login with `reason: "unanswered"`; `ready()` now
  throws `ProvidersError` 503 (`CliUnansweredError`) for it: models and quota never start a program
  whose login is not known, and a conversation still may (`turn` reads no `ready`).
- `CliService.update` returns the fetch view with its `reason` and logs the renewal case instead of
  silently keeping the stored list.
- `CliDriver.status` and the contract of `shared/contracts.ts` document `reason`; `CliProfileView`
  carries it; the README says what `stale.reason` means.
- Tests: `processes.test.ts` proves that turning the CLI on with an expired login fetches nothing
  and starts no process; `service.test.ts` proves the 503 for models and quota on `unanswered`, and
  the last known login keeps `reason` through the merge.

### Proofs of the continuation

Run cli (`cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli --verbose`):

```
Test Suites: 3 passed, 3 total
Tests:       37 passed, 37 total
Time:        3.215 s
```

Run server (`npm run build`, then the two plugin builds, then `npx jest tests/integration/server/cli-provider --verbose`):

```
Test Suites: 1 passed, 1 total
Tests:       9 passed, 9 total
Time:        73.552 s
```

| Gate | Result |
| --- | --- |
| `npm --prefix plugins/providers run typecheck` | clean (exit 0) |
| `npx eslint` on the seven changed files | `ESLint: No issues found` |

### Difficulties of the continuation

- The worktree had lost `lib/types/` (a partial build of another session): the typecheck of the
  plugin failed with `TS2307: Cannot find module '@decaf-ts/harness/llm'`. Not a change of this
  track: the root was built again under the flock (`npm run build`, exit 0) and the gate went clean.
- `plugins/providers/tests/unit/tmp-reviewer-probe.test.ts` sits in the folder, untracked, and says
  of itself "deleted after the run, never committed": not of this track, left as found.
- Root typecheck and the core routing test were not run again: this slice touches no file of the
  root `src/`, and their files are as the first run left them.

## Tokens

Not available: the harness exposes none to this run.

STATUS: DONE
