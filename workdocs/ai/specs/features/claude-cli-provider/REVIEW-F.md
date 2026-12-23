# Review of track F: models and quota

Reviewer of the orchestrated delivery, clean-context run, read-only on code. Prompt page
`prompts/cli-track-f-review.md` (page_id `01a2a288-6fd3-7670-84a7-0212e758d9bf`, not truncated).
Reviewed: `git show` of the two track F commits, `eee53746` (feat: the models and the quota of a CLI)
and `d5947356` (test: the models and the quota in the built server, with the report) — the two that
`git log -- REPORT-F.md` shows; nothing else, uncommitted files left untouched. Read whole: plan.md,
checks.md, guide.md, IMPLEMENTER-PROMPT-F.md, REPORT-F.md, REPORT-E.md, root AGENTS.md,
plugins/providers/AGENTS.md, harness-plugin SKILL.md + references/persistence.md. Skills loaded:
`code-reviewer` (+ universal and TypeScript rules), `security-check`, `typescript`.
Sensitive-data scan of the whole diff ran first: no credential, token, key, connection string,
infrastructure detail or PII in any added line; no `secret-allowlist.md` exists; no history check
needed. Commit messages are `DECAF-895 …`, subject only, no attribution line. All changed files are
inside the track's allowed list.

## Checks re-proven (every one the report closes)

Unit (`cd plugins/providers && env -u CLAUDE_CONFIG_DIR NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli/models.test.ts tests/unit/cli/quota.test.ts tests/unit/cli/service.test.ts --verbose` → `Tests: 38 passed, 38 total`):

- **C8** ✓ `a new fetch keeps order and switches` — `toEqual([["b",false],["a",true],["c",true]])` fails if mergeModels lost a place or a switch. Would fail if the claim were false.
- **C10** ✓ `offers the levels of each model` — also asserts the start options (`pathToClaudeCodeExecutable`, `settingSources: []`, `strictMcpConfig: true`) and `effortsOf` for a model with and without levels. Would fail.
- **C11** ✓ `a failed fetch changes nothing` — failing and empty fetches both answer 503 and `row.models` stays `toEqual(stored)`. Would fail.
- `takes back a saved default of a CLI after a restart` ✓ — snapshot undefined before `restart()`, set after. Would fail if restoreDefault did not reselect.
- **C12** ✓ `reads the windows of the plan` — exact `windows` array; second read with `utilization: null` and `seven_day: null` answers `[]` (a null number never becomes 0%). Would fail.
- **C14** ✓ `reuses the quota for five minutes` — asked counts 1 → (refresh) 2 → (at exactly 5 min) 3, with `Date.now` mocked. Boundary exact. Would fail.
- **C15** ✓ `gives the last quota when the program fails` — real `/bin/sleep` process, fake timers advanced 30 s, answer `{status:"unavailable",…,stale:true}` and `isRunning(pid) === false` (process gone); then last good answer as `{…good, stale:true}` for a failing question and for `rate_limits: null` with limits available. Would hang or fail.
- **C16** ✓ `a login without a plan has no quota` — `unsupported`, no windows. Would fail.
- **C17** ✓ `leaves an expired login to the next conversation` — after `expireLogin`: state says `stale, reason:"renewal"`, models.fetch returns the stored models, quota `read(true)` returns `{…good, stale:true}`, and `fake.calls()` is empty and `query` never called (nothing starts). Would fail.
- **C66 (quota half)** ✓ `two calls at once start one process` — `asked` 1, one `query` call. Would fail.

Server (root, providers and usage builds under the flock, then `env -u CLAUDE_CONFIG_DIR … npx jest tests/integration/server/cli-provider.models.test.ts tests/integration/server/cli-provider.base.test.ts --verbose` → `Tests: 13 passed, 13 total`):

- **C7** ✓ `offers every model the first time` (3044 ms) — models in `PUT` answer and in `GET /ai/providers`, refetch 200. Would fail.
- **C9** ✓ `hides a model that is off` (3198 ms) — `offered().models` is `["small"]`. Would fail.
- **C13** ✓ `asks the program without a message` (3162 ms) — no `user` message in `fake-input.jsonl`, exactly one `get_usage` with `skip_behaviors: true`, and no `HARNESS_*`/`X__Y` variable in the process environment. Would fail.
- **C62** ✓ `answers 409 when the program cannot be asked` (5195 ms) — signed out and not installed each give 409 on both routes. Would fail.
- Track E base file after the same build: its 9 tests pass, including C1/C6/C60/C61 — this track did not break the base.

Both runs made with no `CLAUDE_CONFIG_DIR` in the environment, as the report prescribes. The report's
own 87-test unit line includes the files of tracks G and H; this review re-proved only track F's files.

## Two cases nobody named (probes, run outside the repository, both green)

1. **The quota of one profile is never the quota of another.** Bench with the claude driver: `read("claude")` (terminal) answered 25%; profile `work` created, signed in with the fake's `auth login` in its folder, answered 90%; cached re-reads answered 25% and 90% again, and the stored default stayed `terminal`. The `cliProfileKey` cache key and the account-change drop keep the answers apart.
2. **A fetch of models and a quota read at once for one profile never overlap.** Both asked in `Promise.all` with a concurrency counter inside the fake answers: `max` concurrency 1 (the shared `ask.<profile>` lock serializes them), three `query` calls in total (one from `update on`, then one per question), both answers correct.

## Deep look (page item 6)

- **Expired login that can be renewed (criterion 52):** `renewalPending` is checked before any start (`claudeStatus`, and quota/models go through `ready`); on renewal the quota gives the last answer as `stale` and starts nothing (C17, proven); the kept answer survives because `remember` merges the last known account into the stale status.
- **A message to a model by the quota or the models:** `askClaude` feeds the SDK an async iterable that yields nothing until close (`silence`); C13 proves the program received no user message.
- **A process left alive after a timeout or a stop:** the 30 s race, `asked.close()` and `processes.end` in `finally`; C15 proves the real child is gone; every start goes through `CliProcesses`, which ends groups on CLI off, plugin off and server stop.
- **Two questions at once for one profile:** probe 2 above.
- **Quota of one profile given for another:** probe 1 above.
- **A null number turned into 0%:** `window()` skips a non-number `utilization` and clamps to 0–100 (C12).
- **Stored order or switch lost after a fetch:** `mergeModels` keeps stored place and switch, adds new ones at the end on, drops only what the CLI no longer announces (C8).
- **A model still offered after the CLI or the plugin goes off, also after a restart:** `offer` registers only `row.on` rows with enabled models, every write re-offers, `dispose` withdraws all and drops the quota cache, and `restoreDefault` reselects only a saved default that names an offered CLI (proved by the restart test).

The SDK contract was checked against `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`: `supportedModels(): Promise<ModelInfo[]>` (`value`, `displayName`, `supportedEffortLevels`) and `usage_EXPERIMENTAL…({skipBehaviors})` with `rate_limits_available`, `five_hour`, `seven_day`, `model_scoped[].display_name`, `utilization: number | null`, `resets_at: string | null` — the code in `claude/models.ts` and `claude/usage.ts` matches, including the `rate_limits_available: true` with `rate_limits: null` failure (503).

## DECISION FLAGGED FOR REVIEW, judged against the plan

1. Quota answers the last one as `stale`/`unavailable` (200) when the program does not tell its login, vs the 503 — **sound**: criterion 15 prescribes exactly this for a program that fails to answer, and the surface table lists no 503 for `GET /cli/:id/usage`.
2. One assertion of track E's `service.test.ts` changed — **acceptable**: it follows from decision 1; leaving it red would block the gate for a correct behaviour change.
3. `CliService.attach`/`dispose` changed — **sound**: REPORT-E handed the saved default to this track, and an in-memory cache must not outlive the plugin.
4. Quota cache in memory only, dropped when the account changes — **sound**: matches `harness-plugin/persistence` ("caches in use: memory of the server"); criterion 14 asks only for 5-minute reuse.
5. A fetch that announces no model is a failure — **sound**: protects the stored list and the user's switches, in the spirit of criterion 11.
6. Quota always asked with a process of its own, vs through a live conversation process — **acceptable for now**: the renewal race the guide warns about cannot happen (`renewalPending` gates every start), and no seam exists yet; the owner may want the seam when track G lands.
7. Models and quota asked without the settings of Claude Code also when `isolated` is off — **sound**: criteria 23/24 govern turns, and the guide's quota section prescribes a temporary folder with no settings.
8. `unauthorized` never answered — **fine**: the contract keeps the status; the program gives no sign for it.

## Quality Gate scripts (supporting evidence)

`pr_analyzer` (range eee53746~1..d5947356 — it also holds the two agentic commits of another track, whose findings are excluded here): complexity 6/Complex, 17 files, +1051/−39; one "critical" hardcoded_secrets, three medium. `code_quality_checker` over `src/cli/backend`, `tests/unit/cli`, `tests/integration/server`: structural smells only (long files, method counts — pre-existing shape, not introduced by this diff). `review_report_generator`: score 65, verdict BLOCK because of the "critical".

The "critical" is a false positive, examined: `plugins/providers/tests/unit/cli/fake-query.ts`, `expireLogin` writes `refreshToken: "not-a-token"` with `expiresAt: 1` — an inert placeholder in a test fixture, consumed only by `renewalPending`'s type checks; it authenticates nothing and exposes nothing. The medium findings are `!` assertions in test files and the fake program's `console.log`, which is its stdout protocol. The score does not change the manual verdict.

## Findings

**Refusing findings:** none. Every check the report closes was re-proven green, both gates are clean, no sensitive data, nothing outside the track's scope.

**Notes (reported, not refusing):**

1. `GET /cli/:id/usage` and `POST /cli/:id/models` on a CLI whose switch is **off** start processes: `ready()` (`CliService.ts:405-419`) checks only installation and login, never `row.on`, so a quota or models request while off runs `--version`/`auth status` and, with no fresh cache, a `get_usage`/`supportedModels` process of its own. Criterion 6 says "WHILE the CLI is off, no `claude` process SHALL exist"; REPORT-E's flagged decision and `plugins/providers/AGENTS.md` sanction only the version and login asks while off, and the screen does show quota for an off CLI, so the owner must choose: gate the two routes when `row.on` is false, or extend the off-state exception. Static reading of the code, no run proof — a note by the review rules.
2. A saved default that names a CLI is restored only at `attach` (boot). Turning the CLI on mid-session (`update on:true` → `offer`) never re-reads it, so the user's default stays unapplied until the next restart (`CliModels.ts`, `restoreDefault` called only from `attach`). Minor UX gap, no data loss.
3. `CliQuota.read` swallows the failure reason (`.catch(() => this.stale(key))`): a process failure logs its reason, but an SDK-level failure such as `Claude Code gave no quota` (`claude/usage.ts`) reaches nothing — no log line, and the caller sees only `stale: true`. The inline comment "the reason is in the log of the process" does not hold for that case. Minor silent-failure note.
4. C18 correctly reported as not run: it is a walk with the owner, per the no-browser decision.

**DOC FIXED:** none — every new or changed symbol of the two commits carries a current doc comment; nothing stale found.

## Gates

| Gate | Result |
| --- | --- |
| `npm --prefix plugins/providers run typecheck` | clean (exit 0) |
| `npx tsc -p tsconfig.json --noEmit` | clean (exit 0) |
| `npx eslint` on the 12 track F files | `ESLint: No issues found` |

## Tokens

Not available: the harness exposes no token counts for this run.

APPROVED

STATUS: DONE
