# Review of track I: the live conversation

Reviewer of the orchestrated delivery, clean-context run, read-only on code. Prompt page
`prompts/cli-track-i-review.md` (page_id `01a2a2a6-a037-7730-9651-14efa320da74`, not truncated,
2974 chars). Reviewed: `git show` of the four track I commits only — `59b3ca62` (feat: the process
that stays open), `a7a173b1` (test: the kept conversation in the built server), `e68d263f`
(docs: how a CLI answers, its profiles and its quota), `10bedd13` (docs: the report). The range
`59b3ca62~1..10bedd13` holds exactly these four commits; the later commits of track J on the
branch and every uncommitted file were left untouched. Read whole before the review: `plan.md`,
`checks.md`, `guide.md`, `IMPLEMENTER-PROMPT-I.md`, `REPORT-I.md`, `REVIEW-F.md`, `REVIEW-G.md`,
the root `AGENTS.md`, `plugins/providers/AGENTS.md`. Skills loaded: `code-reviewer` (with
`rules/universal.md` and `languages/typescript.md`), `security-check`, `typescript`, and the
repository `harness-plugin` ("Rules of the server side" included).

Sensitive-data scan of the whole four-commit diff ran first: every hit is a code identifier, a doc
line or the inert fixture `the-login-token-of-the-user` (stored by the test itself in the fake
encrypted store, asserted absent from every answer and event). No credential, key, connection
string, infrastructure detail or PII; nothing to trace in history; no `secret-allowlist.md`
exists and none is needed. Commit subjects are `DECAF-895 …`, no attribution line. All 26 files
of the range are inside the track's allowed areas.

## Checks re-proven (every one the report closes)

Unit (`cd plugins/providers && env -u CLAUDE_CONFIG_DIR NODE_OPTIONS=--experimental-vm-modules
npx jest tests/unit/cli --verbose` → `Test Suites: 9 passed, 9 total`, `Tests: 103 passed,
103 total` — the total REPORT-I gives). The gate tests of track G (`gate.test.ts`) run in the
same suite: green. "Fails if false" says what breaks when the claim is false.

- **C34** ✓ `falls back to one process for the message` — exactly two starts, contents
  `[["hello"],["hello"]]`, one answer, `nativeId` stored; a kept process killed between messages
  is replaced with `resume: "n-1"` and only `"again"`. A double answer, a lost message or a
  third start fails the test. Would fail if false: yes.
- **C35** ✓ `never repeats after output` — four death shapes (after text, after reasoning, after
  a tool asked through `canUseTool`, after a hook-only decision) each reject with `noFallback`
  and exactly one start per message; `processes.size` 0 at the end. Would fail: yes.
- **C37** ✓ `ends an idle process and resumes` — fake timers: alive at 10 min − 1 s, gone at
  +1 s (`processes.size` 0), next message starts a process of its own with `resume`. Boundary
  exact. Would fail: yes.
- **C39** ✓ `uses the new choice in the next message` — same process for the unchanged choice, a
  new one (`model: "haiku"`, then `effort: "high"`) with `resume` each time; the approval mode
  changes verdict deny→allow **in the same process** (`started` stays 3). Would fail: yes.
- **C40** ✓ `keeps five processes at most` — five conversations kept, the idle-oldest evicted for
  a sixth; then five **busy** ones: `processes.size` 5, the seventh answered by a process of its
  own that already exited, and after all answers the size is 5 again. Would fail: yes.
- **C66 (live half)** ✓ `two calls at once start one process` — one start, contents
  `["hello","hello"]`, both answers. Would fail: yes.
- **C46** ✓ `refuses a repeated login` — 409 naming the profile, `started` empty. Would fail: yes.
- **C47** ✓ `a conversation keeps its profile` — `CLAUDE_CONFIG_DIR` undefined for the old
  conversation and the folder of the new default for a new one; each stored row keeps its
  profile. Would fail: yes.
- **C48** ✓ `never runs on another login` — 409 "is signed out" with the name, no start, no
  process. Would fail: yes.
- **C72** ✓ `moves the conversation of a removed profile` — process ended with the folder
  (`processes.size` 0), next message: no `resume`, fenced `[user] hello / [assistant] one`, row
  on the default profile. Would fail: yes.
- **C67** ✓ `logs the life of a process without its content: the fallback` — the warn line
  carries only cli, conversation and reason; the log contains neither the program's failure words
  nor the prompt. Would fail: yes.
- Way `live` ✓ no replacement on failure except to rebuild a lost session (three starts, the
  last without `resume`); quota ✓ asked through the conversation process, also with an expired
  login that only a conversation may start (`started` stays 1).
- The changed files of other suites re-ran green in the same pass: `models` (default restored
  when the CLI is turned on), `quota` (off starts nothing; the failure reason is logged),
  `service` (on before asking an unanswered or signed-out program), `processes` (models of an
  expired login are 409 while off), `turn` (way `turn` per message).

Server (the three builds under `flock /tmp/claude-1000/s/125786440501/scratchpad/build.lock`,
then `env -u CLAUDE_CONFIG_DIR NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks
--max-old-space-size=12288" npx jest tests/integration/server/cli-provider --verbose` →
`Test Suites: 6 passed, 6 total`, `Tests: 30 passed, 30 total`, 36.5 s):

- **C33** ✓ `answers two messages with one process` (4465 ms) — the count of processes is real:
  `processes()` filters `fake.calls()`, and every start of the program is logged by the wrapper
  in `fake-calls.jsonl`; `isRunning(pid)` proves it alive; `received()` is exactly
  `["hello","again"]`. A second process, a lost or doubled message fails. Would fail: yes.
- **C38** ✓ ×4 `ends the process with its owner` — archive (plain and with `stopActivity`), CLI
  off, plugin off, server stop; each on an **answered** process and on one still **starting**
  (`stall` never answers the SDK start). `dies(pid)` polls `isRunning` for 15 s — a process left
  alive times the test out. Would fail: yes.
- **C49** ✓ `removes a profile that is free: not one that is answering` — 409 while the message
  runs, 200 after the cancel, then the process of the folder is gone. Would fail: yes.
- **C50** ✓ `keeps a login token in the encrypted store: the program of a conversation gets it`
  — the program received `CLAUDE_CODE_OAUTH_TOKEN` (the fixture value) with the profile folder,
  and no event payload contains it. Would fail: yes.
- The other four suites of the group (base, models, turn, profiles) re-ran green in the same
  pass: track I did not break what tracks E–H closed.

Gates of `checks.md`:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, clean |
| frontend `npx tsc -p tsconfig.app.json --noEmit` (non-TS6059) | 0 errors |
| `npm --prefix plugins/providers run typecheck` | exit 0, clean |
| `npx eslint` on the 13 track I files | no issues |
| `npx jest tests/unit/structure/providers-ownership.test.ts` | `Tests: 2 passed, 2 total` |

## Cases nobody named (probes with the fake, run and then deleted)

All six green (`env -u CLAUDE_CONFIG_DIR … npx jest tests/unit/cli/probes-review-i.test.ts
--testTimeout=15000 --runInBand` → `Tests: 6 passed, 6 total`); the file was removed after the
run. P5 needed one fix of the probe itself (the first fake ignored `abortController`, which the
real SDK honours; the product closed the message and the process correctly once the fake
aborted like the SDK).

1. **A profile signed in again with another account, then signed out (criterion 39 point).** A
   conversation on profile `work` with a kept process: the folder signed in again with a third
   account — the next message took the same process (one start, `["hello","again"]`, same
   `CLAUDE_CONFIG_DIR`); the login file removed — the next message refused 409 with
   `the profile "work" is signed out`, and no start happened.
2. **Two sixth conversations at once.** Five kept, then two more in `Promise.all`: both
   answered, `processes.size` 5, exactly the two idle-oldest evicted and dead, the other three
   alive — the synchronous take-the-place section of `hold` holds under the race.
3. **Quota through the kept process while it is busy.** With a message being answered, a
   `refresh: true` quota read answered through the conversation's process (`plan:
   "from-the-conversation"`), no new start, and the busy message finished normally after.
4. **Options parity, turn vs kept process.** The options each path gives the SDK for the same
   first message are identical modulo the bench root (`permissionMode`, preset `systemPrompt`,
   `settingSources: []`, `strictMcpConfig`, `skills`, `settings`, `mcpServers`,
   `pathToClaudeCodeExecutable`, `cwd`, `env`, `includePartialMessages`, `model`), and both
   carry `canUseTool`, the `PreToolUse` hook, `spawnClaudeCodeProcess` and the abort controller.
   The gate of a kept process is the gate of the turn: one `createCliGate` per message, same
   code (`ClaudeProcess.answer`), only `last` differs.
5. **The CLI turned off while a message is being answered.** The message rejected with
   `stopped: true`, the process and its place were gone, and the next message started a process
   of its own with `resume: "n-1"`.
6. **A message queued behind another with a different mark.** Sent while the first was still
   answering: it took the kept process without the mark comparison (one start,
   `["hello","again"]`, both answers correct) — the flagged "queued" decision, proven sound.

## Deep look (page item 6), each hazard traced in the code and covered by a run

- **The end of the idle time meeting a new message:** the idle timer is cleared in `turnOf`
  before any await; `close` removes the entry from the map synchronously, so a message arriving
  during a close opens a fresh process that resumes; `release` arms the timer only when no
  message is left and the entry is still the one in the map (C37; P5's next message resumed).
- **A stop, an archive, the CLI or the plugin off, or a profile removed while starting:**
  `close` awaits `opening.then(c => c.close(reason))`; `ClaudeProcess.close` sets `over`,
  stops the current answer, ends the input and the query, and the spawn callback ends a child
  that appears after the close; `answer` re-checks `stopped` before and after building the
  options. C38 ×4 with `stall`, C49, and `CliProfiles.remove` calling `closeProfile` first.
- **The limit of 5 with two starts at once:** from the size check to `live.set` there is no
  await; each new entry has `messages` incremented synchronously by its own `turnOf`, so a
  racing hold never evicts the other's fresh process (P2).
- **A child of the program left alive:** every start goes through `CliProcesses` (the only
  spawner), each process leads its own group (`detached` + `process.kill(-pid)`), SIGTERM then
  SIGKILL after 2 s (C32 of track G unchanged; C49's `dies(pid)`; `LEAVE_AFTER_MS` bounded).
- **A message answered twice or lost after the replacement by `turn`:** the failed process is
  closed before the replacement; the dead generator cannot yield again; the replacement is the
  one `driver.turn` of the same request (C34: contents and stored session exactly once; the
  lost-session retry without `resume` is `claudeTurn`'s own second attempt, C21 of track G).
- **An answer of one message given to the next one:** a queued message (the process busy) can
  only be behind the message the process is producing, so the mark comparison is skipped for it
  alone (C66; P6); every other reuse compares `signature` and `mark`, and a mismatch closes and
  resumes in a new process.
- **The gate of an earlier message used by a later one:** `canUseTool` and the hook read
  `this.current`, and the messages of a conversation are serialized by the `tail` promise, so
  `current` is the message being answered; the sandbox mode is read again at each call (C39's
  deny→allow in one process). A tool decision that straggles past its message is decided by the
  newest gate of the conversation — see note 1.
- **A conversation that goes on with the login of another account:** the profile is re-asked at
  every message (`requireUsable`: signed out and repeated refused, C48/C46); a re-login with a
  third account leaves the signature unchanged, so the kept process continues on the login it
  started with until it ends (P1) — criterion 39 is about signed-out profiles and is not
  broken; see the judged decisions.
- **Expired login (criterion 52):** `renewalPending` still gates every start that is not a
  conversation; the quota of a live profile is asked through its process, so no second login
  races the renewal (unit `asks the quota through the process of a conversation`, with an
  expired login and `refresh: true`).

## DECISION FLAGGED FOR REVIEW, judged against the plan

1. **A new model, level or setting ends the process and opens one that resumes** vs
   `setModel`/`applyFlagSettings` in flight — **sound**: AC 33 asks only that the next message
   uses the new choice (C39 proves it does), and one rule for everything the process was started
   with is simpler and does not depend on how the program applies a level alive.
2. **Way `live` does not replace a failed process, except to rebuild a lost session** vs
   replacing as `auto` does — **acceptable**: AC 29 does not name the way, `texts.md` gives the
   replacement to "Automatic" only, the README documents it, and the lost-session exception is
   proven (`does not replace a process that stays when the way is live…`).
3. **The archive is heard on `workspace/session-archived`** vs the guide's
   `workspace/session-stop` — **sound**: both channels exist (`WorkspaceRegistry.ts:77,88`) and
   the archived one is the one the archive dispatches; C38 proves both archive forms end the
   process. The guide only helps.
4. **The event bus taken by name, registered with the first process** vs `ctx.bus` in
   `cli/backend/index.ts` — **sound for this track's file list**: `index.ts` is outside it;
   the registration is idempotent (`unwatch ??=`) and removed when the plugin ends
   (`end(undefined)`).
5. **`gone` and `usage` on `CliConversation` in `CliDriver.ts`, outside the list** vs a second
   contract — **sound**: a dead process must be replaced and a living one asked for quota;
   splitting the contract would duplicate the one seam the plan defines (door 2). The file is
   the driver contract the prompt's list centres on.
6. **A tool asked after its message ended is decided by that message's gate** vs refused —
   **acceptable**: it keeps the gate answers of track G's tests true, and while another message
   runs the newest gate of the same conversation decides, with the mode read again at each call;
   note 1 records the residue.
7. **A queued message takes its process without comparing the mark** vs a new process —
   **sound, proven by probe 6**: it cannot have an answer the process is still producing.
8. **A kept process keeps the `CLAUDE.md` and the settings of the computer it read at its
   start** vs reading at each message — **sound and documented** (README: a change to the files
   of Claude Code is read by the next process); the signature includes everything the process
   was started with, so a settings change that matters takes a new process.
9. **The quota of an off CLI is `stale`/`unavailable` (200) also when signed out; `409` still
   for a program that is not installed** vs `409` for both — **sound**: knowing "signed out"
   needs a process (AC 6 forbids one while off), the surface keeps 409 for what cannot be asked
   at all, and C13/C62 were updated to turn the CLI on first.
10. **`cli-provider.models.test.ts` and `cli-provider.turn.test.ts`, outside the list, changed**
    vs leaving them red — **acceptable**: the changes follow from the off-rules above (turn on
    before asking; way `turn` for the per-message suite), and a red suite would block every
    later gate.
11. **The last point — a profile signed in again with another account while a process of it is
    kept: is criterion 39 broken?** **No, with proof.** Criterion 39 (AC 39): "IF the profile of
    a conversation is signed out THEN the turn SHALL fail with its name, and never run on
    another login." In this scenario the profile is not signed out, so the criterion's condition
    is false. Proof: probe 1 — after the folder is signed in again with a third account, the
    next message is answered by the **same process** with the same `CLAUDE_CONFIG_DIR` (the
    login the conversation started with, never another profile's login), and when the profile is
    signed out the next message refuses 409 with its name and starts nothing (`started` stays
    1). The residue — the conversation runs on the earlier account for at most 10 idle minutes —
    is what the report flags, and the owner sees it.

## Quality Gate scripts (supporting evidence)

`pr_analyzer` (range `59b3ca62~1..10bedd13`): 26 files, +1729/−369, complexity Very Complex.
`code_quality_checker` over `src/cli`: structural counts of whole files (long files, method
counts — the shape the earlier tracks left). `review_report_generator`: **score 45, verdict
BLOCK** on one "critical".

The "critical" is a false positive, examined: `hardcoded_secrets` in
`tests/integration/server/cli-provider.live.test.ts` is `const TOKEN =
"the-login-token-of-the-user"` — a placeholder the test invents, stores in the fake encrypted
store and asserts to be **absent** from every answer and event; it authenticates nothing. The
high "csharp_blocking_async" on `live.ts` is a C# heuristic over TypeScript async generators —
no blocking call exists. The mediums are `any` casts and `pid!` in test files, each guarded one
line away. The score is overruled by the manual scan; nothing in it survived as a finding.

## Findings

**Refusing findings:** none. Every check the report closes was re-proven green with real
process counts, all five gates are clean, the sensitive-data scan is empty, and nothing went
outside the track's scope.

**Notes (reported, not refusing):**

1. A tool decision that arrives after its message ended is decided by the **newest** message's
   gate when a later message of the same conversation is in flight. The mode is read again at
   the call, so the verdict matches the current mode, and the approval question names the same
   conversation — the only difference is which message's `gate`/`forbids` closures answer.
   Static reading plus C39/P6; flagged decision 6 covers it.
2. The kept process continues on the profile's earlier login for up to 10 idle minutes after a
   re-login with another account (flagged by the report, judged above). The owner may want the
   signature to include the account, at the cost of a status question per message.
3. `hidden()` leaves user values shorter than 8 characters as they are (`MIN_SECRET`, commented
   "a shorter one may be a switch") — the same note REVIEW-G made; unchanged here.
4. C18, C41 and C58 are correctly reported as walks for the owner (no-browser decision); the
   C41 table gives the exact steps and what each proves.
5. `## Regression test` in `REPORT.md`: the section does not exist. This delivery is a feature
   under an approved spec whose own contract (each `it` opens with its check id) defines the
   tests, and every one of them was re-run green above — the reason a regression section would
   cite holds by evidence, so it is a note, not a refusal.
6. The implementer's token report is present and says the harness exposes none — the correct
   form, not a missing report.

**DOC FIXED:** none — every new or changed symbol of the four commits carries a current doc
comment (`ClaudeProcess` with `gone`/`send`/`answer`/`usage`/`close`, `claudeOpen`,
`claudeQuery`, `ClaudeFailure`, `hidden`, `claudeQuota`, `claudeUsage`, the `ClaudeDriver`
constructor, `CliConversation`, `CliDriver.open`, `CliConversations` with `end`/`closeProfile`/
`quota`, `CliProfiles.remove`, `CliQuota` and `read`, `CliModels.fetch`/`restoreDefault`,
`CliService.update`/`journal`); `claudeTurn`'s doc matches its new body, and the README/AGENTS
texts match the behaviour proven above.

## Tokens

Not available: the harness exposes no token counts for this run.

APPROVED

STATUS: DONE
