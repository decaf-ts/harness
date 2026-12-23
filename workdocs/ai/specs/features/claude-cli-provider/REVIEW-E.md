# Review of track E: the base of the CLIs

Reviewer of the orchestrated delivery, 2026-12-23. Working folder
`/home/demerson/development/pdm/harness/.claude/worktrees/usage-and-claude-cli`, branch `spec/usage-and-claude-cli`.
Reviewed the seven commits of this track, each read whole with `git show` (never the range as a whole, which carries the
sibling spec):

| Commit | What it brings |
| --- | --- |
| `0812697a` | `noFallback` mark in `LlmRoutingService.executeWithFallback`, `LLM_STREAM_CHANNEL` export, C36 test |
| `eeb6400c` | `src/cli/shared` models and contracts, `processes.ts`, `environment.ts`, `executable.ts`, first REPORT-E |
| `b6aebd1b` | `CliDriver` contract, Claude driver folder (status real, models/usage/turn `501`), `drivers.ts`, `not-made.ts` |
| `917d0388` | `CliService`, settings checks (`cliChange`), three controllers, model merge, secrets naming, `cliBundle`, providers tabs UI |
| `49822b2a` | `cli-provider.base.test.ts`, fake `claude` (`.cjs` + installer `.ts`) |
| `da37d3ff` | unit tests (`environment`, `processes`, `service`, `support.ts` bench), plugin AGENTS.md/README |
| `a2780c54` | `stale.reason` (`renewal` / `unanswered`), 503 on `unanswered` in `ready()`, tests |

Skills loaded: global `code-reviewer` (with `rules/universal.md` and `languages/typescript.md`), global `typescript`;
from the repository, `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md`. Read whole:
`plan.md`, `checks.md`, `guide.md`, `texts.md`, `IMPLEMENTER-PROMPT-E.md`, `REPORT-E.md`, root `AGENTS.md`,
`plugins/providers/AGENTS.md`.

## Sensitive data

None found. The diff was scanned line by line for credentials, tokens, keys, connection strings, infrastructure
details and PII: every hit is an identifier, a field name, a JSDoc line or a test fixture with an obviously fake value
(`the-secret-value-of-the-user`, `person@example.test`, `fake-access`, `token-of-the-user`). No real value, so no
history check was due. `workdocs/ai/project/secret-allowlist.md` does not exist.

## Checks re-proven (the Run lines of checks.md)

Each command below was run by this review in the working folder, at the head `a2780c54` plus the other tracks' commits
(`fdf28b2d`). The report's numbers reproduce.

**Run cli** — `cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli --verbose`

```
Test Suites: 3 passed, 3 total
Tests:       37 passed, 37 total
Time:        3.081 s
```

- ✓ C5 cleans the environment of the program (real output: `✓ C5 cleans the environment of the program`)
- ✓ C64 another program needs only its driver (`✓ C64 another program needs only its driver (81 ms)` in the report; passed again here)
- ✓ C67 logs the life of a process without its content (real output: `✓ C67 logs the life of a process without its content (67 ms)`)

**Run core** — `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/ai/routing-no-fallback.test.ts --verbose`

```
Test Suites: 1 passed, 1 total
Tests:       1 passed, 1 total
Time:        0.652 s
```

- ✓ C36 stops the chain at a marked error (real output: `✓ C36 stops the chain at a marked error (23 ms)`)

**Run server** — under `flock /tmp/claude-1000/s/125786440501/scratchpad/build.lock`:
`npm run build && npm --prefix plugins/providers run build && npm --prefix plugins/usage run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/cli-provider --verbose`

```
✓ C1 finds the program and its login (4283 ms)
✓ C2 refuses a command that cannot run (2740 ms)
✓ C3 starts off and isolated, and keeps what is saved (4435 ms)
✓ C4 keeps a secret variable in the encrypted store (4664 ms)
✓ C6 off means no process and no model: the CLI (2604 ms)
✓ C6 off means no process and no model: the plugin (2705 ms)
✓ C6 off means no process and no model: the server (2692 ms)
✓ C60 refuses a caller without the token (2614 ms)
✓ C61 answers 404 for what does not exist (2500 ms)
Test Suites: 1 passed, 1 total
Tests:       9 passed, 9 total
```

**Build gates** — `npx tsc -p tsconfig.json --noEmit` exit 0; `npm --prefix plugins/providers run typecheck` exit 0;
`npx eslint plugins/providers/src/cli plugins/providers/src/ui/components/tabs` → `ESLint: No issues found`.

No full suite was run (rule of the track); no browser, no install, no real provider, no real `claude`.

## Would each test fail if its claim were false?

Every test of this track's checks was opened and read whole (`tests/unit/core/ai/routing-no-fallback.test.ts`,
`plugins/providers/tests/unit/cli/{environment,processes,service}.test.ts`,
`tests/integration/server/cli-provider.base.test.ts`).

- **C36** asserts `called` is `["first"]` and the marked error comes out as it is; an ordinary error must reach
  `["first","second"]`. If the chain ignored the mark, the first assertion fails. It would also catch the opposite
  mistake (a marked error swallowed and wrapped): `ending` is compared to the thrown object itself.
- **C5** asserts none of the 12 account, 8 model, harness and `CLAUDECODE` names is in the environment of the fake,
  that no value equal to a dropped key survives under another name, and that a user-set variable does pass. A leak of
  any name fails the `toEqual([])`; a user variable swallowed fails the `toMatchObject`.
- **C67** compares the whole log to an exact array of `{message, meta}` lines: CLI, conversation and reason only. One
  logged argument, variable value or output line breaks the `toEqual`.
- **C64** drives a driver that is not Claude through `list`, `update` (models offered), `quota.read` and
  `conversations.turn`, then scans every `.ts` of `src/cli` for the word `claude` and accepts only `backend/drivers.ts`.
  A second hard-coded program fails either half.
- **C1** matches the whole `GET /cli` body (installed, version `9.8.7`, account, plan, off), then the signed-out view
  without `account`, then — with an empty `PATH` — the exact three-field summary and `fake.calls()` empty: a process
  started for an uninstalled CLI makes the last assertion fail.
- **C2** tries a folder, a missing path, a non-executable file, a relative path and an unknown name; each must answer
  `400` and leave the old command in place. Refusal to save a good empty command fails the last line.
- **C3** reads the defaults of a new row, saves seven fields one `PUT` at a time (all at once), restarts the server and
  reads them back; it also asserts the three generated CRUD routes answer `404` (`@expose("never")` holds).
- **C4** round-trips a secret through a restart, sends it back without a value (kept), asserts the secret is in no
  answer, in no file under the data folder, and is in the environment of every fake call; a secret without a stored
  value must answer `400`.
- **C6** starts the CLI on with a hanging fake that spawns a child of its own, then turns the CLI off, the plugin off
  and the server down; the four pids must all be dead and `claude-cli` must be out of `GET /ai/providers`. One
  surviving process group fails `isRunning`.
- **C60** asks all nine routes without a token: every answer must be `401`, and the list with the token `200`.
- **C61** asks the eight routes with an id for an unknown CLI: every answer `404`, list `200`.

All of them test behaviour through the real surface (HTTP against the built server, the service over the RAM adapter,
real child processes), not implementation constants. No test mirrors internals instead of behaviour, none was
weakened, none is deletion-only. The continuation tests added in `a2780c54` fail on the previous code (the report saw
the renewal `warn` path fail before; the 503 test needs `reason`, which the previous contracts lack).

The report's `not made yet` parts answer `501` through `notMade`, and the report names the stories that close them:
models and quota (S2/S3 tracks), conversation (S4/S5), profiles (S6). C6's "no model" half is proven with the real
selector and a fake driver, as the report says, because the Claude driver gives no models yet; C7 (S2) closes it.

## Cases nobody named (probes of this review)

Ran against the freshly built `plugins/providers/lib/esm` (`node`, script outside the repository):

1. **Profile wins over the user's own variables of the same name.** With `variables` carrying `CLAUDE_CONFIG_DIR` and
   `CLAUDE_CODE_OAUTH_TOKEN` and a profile that has a folder and a token, `claudeEnvironment` returns the profile's
   folder and token (they are spread last). Result: PASS. The login a conversation runs on is the profile's, whatever
   the settings carry — the safe direction.
2. **A repeated id inside one `models` request is refused.** `orderModels` with `[b, a, b]` throws
   `ProviderValidationError 400`: `"b" is not a model of this CLI, or is repeated`. Result: PASS. The service test only
   tried an unknown id; the repeated one is covered by the same guard.
3. **A provider key value under a name nobody knows does not pass.** `inheritedEnvironment` with
   `credentialEnvNames` naming `PROVIDER_KEY` drops `APP_CONFIG` when it holds the same value; a plain variable stays.
   Result: PASS. (This behaviour was named by C5's `SAME_KEY_OTHER_NAME`; the probe re-proves the value-based rule in
   isolation.)

## Security look (rule 6 of the track)

- **Child environment.** `inheritedEnvironment` drops `X__Y`, `HARNESS_*`, `ENCRYPTION_KEY`, the names the selector
  calls credentials (a `*_API_KEY` fallback when nobody names them) and any variable whose value equals a dropped key's
  value; `claudeEnvironment` then drops the 12 account and 8 model variables plus `CLAUDECODE`. Proven by C5 and by
  probe 3. User variables may re-introduce any of those names by choice (C5's second half asserts it) — the design of
  criterion 5.
- **A secret in an answer, a log or the saved row.** Secret variables are stored only in the encrypted store
  (`cliSecretName`, a reserved `HARNESS_PROVIDER_CLI_` prefix the providers plugin cannot collide with as a key), the
  row keeps name and `secret` only, `get()`/`list()` never carry a value, the process log has CLI, conversation and
  reason only (C67's exact log), and `run()` discards stderr. `renewalPending` reads the login file and looks only at
  `expiresAt` and the presence of `refreshToken`, never the token. C4 proves the round trip.
- **A command path that comes from a request.** `PUT` validates through `findExecutable` with the user's variables
  merged over `process.env`: the command must be an absolute path to an executable file, or a name found on `PATH` or
  in the usual install folders (C2). Profile folders are built from stored row ids, never from request text
  (`CliProfiles.login`); `remove` is `501` for now.
- **Two starts at the same time.** `status()` deduplicates concurrent asks by CLI, profile and row version (the test
  "asks the program once for two questions at once" asserts `asked === 1`); row writes are serialised through
  `alone()`; `CliProcesses.start` is synchronous over its `live` set. Quota and models dedup is a later track's check
  (C66).
- **A process left alive when the plugin or the server stops, also while starting.** `dispose()` closes
  `CliProcesses` first (further `start`s answer `409`), then ends the conversations, then waits; `stop()` signals the
  whole process group (`SIGTERM`, `SIGKILL` after 2 s, a final `SIGKILL` on the group when the leader exits), and
  `ended` settles on `error` with no pid as well. C6 proves it with a hanging fake that has a child of its own, for
  the CLI off, the plugin off and the server stop; the unit test proves it for a program that ignores `SIGTERM`.
- `start()` spawns `detached` on POSIX with its own group; on Windows `taskkill /T /F` — written, not run on Windows
  (the report says so; see notes).

## Decisions judged against the plan

1. **`GET /cli` and `GET /cli/:id` ask `--version` and `auth status` also while the CLI is off** vs nothing while off —
   consistent with the plan: criterion 1 is unconditional, and the screen (criteria 44, 47) needs version and login
   before the switch. Each question runs and ends before its answer (`run()` awaits close). `plugins/providers/AGENTS.md`
   documents it. Accepted.
2. **`bundle.test.ts` changed outside the listed files** vs leaving it red — door 6 (`bundles = [providersBundle,
   cliBundle]`) makes the old single-bundle assertion false forever; the change is the smallest one that keeps the
   suite true. Accepted.
3. **A part not made answers `ProvidersError` 501** vs `HarnessError` — a value import of `@decaf-ts/harness` does not
   resolve from a built plugin (the plugin's AGENTS.md documents the `import type` rule); `ProvidersError` is a
   `BaseError` subclass from the plugin's `src/shared/errors.ts`, which is what the repository conventions require.
   Accepted.
4. **The default profile is the field `CliProvider.profile`** vs `isDefault` on each `CliProfile` — the plan's one-way
   constraint is "one default `CliProfile` per CLI"; one field enforces it structurally where a flag could be set on
   two rows. The view still answers `isDefault`. Accepted.
5. **`timeLimit` in minutes, 30 by default, 1 to 1440** vs milliseconds — the plan gives no unit; a person types it
   (criterion 46), and `config()` converts (`* 60_000`). Bounded and validated (`min`/`max` on the model, integer
   check in `cliChange`). Accepted.
6. **A login counts as expired from 5 minutes before its end** (`RENEWAL_MARGIN_MS`) vs at the end — the guide's trap
   (a check that races a conversation signs the user out) is about starting nothing near the renewal; the margin only
   widens the guard in the safe direction (it starts nothing, it never starts earlier). Accepted.
7. **A failed first fetch leaves the CLI on, with the reason only in the log** vs refusing the switch — criterion 11
   binds the fetch route (`POST /models`, later track), which answers the reason; refusing the switch would leave the
   CLI unusable on a flaky program. The test "stays on when its models cannot be fetched" proves the choice, and the
   continuation logs the renewal case. Accepted.
8. **A model the CLI no longer announces leaves the list** vs staying, off — criterion 8 is silent; `mergeModels`
   keeps every stored one the CLI still announces, in place, with its switch, and adds new ones at the end (C8's
   shape). Accepted.
9. **Interfaces without an `I` prefix**, against the global `typescript` skill — the repository's own convention wins:
   the plan names `CliDriver`, and the core and plugin code use bare names (`LlmRequest`, `CliStatus`,
   `ProviderModelRecord`). Accepted.

No decision needs to go back to the owner.

## Quality Gate scripts (supporting evidence)

`pr_analyzer.py --base d3e6cf10 --head a2780c54` reports 184 files / +10663 −2627, complexity 8 (Very Complex) — the
range carries the sibling usage-accounts spec too; the track-E-only diff is 64 files, +4349 −12.
`review_report_generator.py` prints **BLOCK, score 0/100**, on 4 critical "hardcoded secret" findings — all four are
test files, and the values are the fake fixtures named above (`the-secret-value-of-the-user`, `fake-access`,
`person@example.test`); one of the four flagged files (`usage-accounts.history.test.ts`) is not even of this track.
Read in full by this review: no real credential. Per the universal false-positive rule (tests hardcode expectations),
these are notes, not Blockers. `code_quality_checker.py` on `plugins/providers/src/cli`: average score 97.2, grade A;
its structural mediums (`any` in the decaf contextual args, the justified `eslint-disable require-yield` of
`claudeTurn`) and the god-class hit on `LlmRoutingService` (pre-existing, 2 lines changed) are notes.

## Notes (not refusing)

1. **REPORT-E "What changed" omits the providers tabs UI inside `917d0388`** (`src/ui/components/tabs/*`,
   `ProvidersTabsLayoutModel`, `slots.ts`, `plugin.ts`, i18n `byKey`). The commit carries them; the usage spec's tab
   rides on them, and `tabs.component.spec.ts` landed with `9eef6e46`. Report completeness only.
2. **`PARITY.md` and the root `AGENTS.md` module map are not yet updated.** REPORT-E hands both forward with the exact
   text; mid-delivery, other tracks are landing in the same files. The maintenance rule is not lost — it rides with
   the closing commit of the spec.
3. **`CliService.update` stores a new secret before the row write.** A write failure after `variablesOf` succeeded
   would leave a stored secret whose variable is not in the row (the `dropped` cleanup runs only after a successful
   save). The window is narrow — everything is validated before the store — and the next save or removal cleans it.
   No run proof; note by the rules.
4. **Windows paths are written and unproven** (`taskkill`, `.cmd` quoting, PowerShell sign-in command). The report
   says it; nothing in this repository can run them.
5. **The baseline claim of the report** (12 failed / 231 passed at the base commit, all in `providers-service.test.ts`)
   was not re-proven by this review — it needs a checkout of the base commit and a full plugin run. Nothing at the
   head depends on it: every Run-line proof passes at the head.
6. **The untracked `tmp-reviewer-probe.test.ts` the continuation mentions is gone**; the folder holds only the three
   suites of this track. The other uncommitted files belong to other tracks and were left as found (never restored,
   reset, stashed, cleaned or committed).
7. The scripts' BLOCK verdict and the score: supporting evidence only, superseded by the manual read above; the
   findings behind it are the false positives of the notes.

## Tokens

Not available: the harness exposes none to this run.

APPROVED

STATUS: DONE
