# Review of track K: the approval mode of the chat goes to the program

Reviewer of the orchestrated delivery, clean-context run, read-only on code. Prompt page
`prompts/cli-track-k-review.md` (page_id `01a2a2bf-2933-7980-94f5-287eede3862f`, not truncated,
2848 chars). Reviewed: `git show` of the three track K commits only — `78af3e67` (feat: the
approval mode of the chat goes to the program), `7062de62` (docs: what each mode lets the program
do), `742357c6` (docs: the report). The range base is `78af3e67~1` = `0195cc81`; the uncommitted
files of the other tracks (voice, usage-accounts, `environment.ts`) were left untouched. Read
whole before the review: `IMPLEMENTER-PROMPT-K.md`, `REPORT-K.md`, `plan.md`, `checks.md`,
`REPORT-G.md`, `REVIEW-G.md`, `REVIEW-I.md`, the root `AGENTS.md` (binding decision 15),
`plugins/providers/AGENTS.md`, `src/backend/core/interaction/PermissionPresetService.ts`. Skills
loaded: `code-reviewer` (with `rules/universal.md` and `languages/typescript.md`),
`security-check`, `typescript`.

## Sensitive data

Scan of the whole three-commit diff ran first: no credential, token, key, connection string,
infrastructure detail or PII — the only fixtures are the pre-existing `FAKE_LOGIN` /
`FAKE_USAGE` of `tests/integration/server/fixtures/fake-claude` and fake store values asserted
absent from answers. No `secret-allowlist.md` exists and none is needed; nothing to trace in
history. Commit subjects are `DECAF-895 …`, no attribution line. All 19 changed files are inside
the track's allowed areas (`permission.ts` is the new decision file the prompt asked for);
`src/frontend/src/environments/environment.ts` shows modified in the worktree and is committed by
nobody — correct.

## Checks re-proven (item 5), with no `CLAUDE_CONFIG_DIR`

Unit (`cd plugins/providers && env -u CLAUDE_CONFIG_DIR NODE_OPTIONS=--experimental-vm-modules
npx jest tests/unit/cli --verbose`): `Test Suites: 9 passed, 9 total`, `Tests: 108 passed,
108 total`, 5.026 s — the totals REPORT-K gives. The gate code is one `createCliGate` used by
both paths: `turn.ts` builds a `ClaudeProcess` and calls the same `answer`, so the turn and the
kept process share `sources` (the mode → options mapping), the `PreToolUse` hook and
`canUseTool`; the gate suite proves the decision, the turn suite proves it through `way: turn`,
the live suite through the kept process. "Fails if false" says what breaks when the claim is
false.

- **C22** ✓ `asks for a write outside the workspace` — for presets `ask`, `workspace-write`,
  `auto`: 4 write tools × inside + outside → `ask` (an `allow` or a `deny` fails the
  classification), the exact reason `Write while the sandbox mode is "workspace-write": …`, the
  four link shapes `ask`; then for `ask`, `workspace-write`, `danger-full-access`: relative, `~`,
  `..`-after-link, empty and missing path → `deny` (an `ask` fails). ✓ `… the mode of each preset`
  — the five presets map to `read-only`/`ask`/`edits`/`auto`/`full` by rule; unselected full →
  `ask` even on the web (`approval: "never"`), unselected `workspace-write` → `edits` on the web,
  `ask` elsewhere, `read-only` stays `read-only`; two none-of-the-five rules take `ask`. A
  different mapping fails. Fails if false: yes.
- **C23** ✓ `asks for every command` — `Bash`, `PowerShell`, `Monitor` in `read-only`, `ask`,
  `workspace-write`, `auto` ask with the exact reason naming the sandbox mode and `ls`;
  `danger-full-access` allows. Fails if false: yes.
- **C24** ✓ `denies when nobody can answer` — each of the three services missing or throwing
  denies the command and the write. Fails if false: yes.
- **C25** ✓ `asks for a tool that is not known to only read` — `mcp__x__y`, `Agent`, `Skill`,
  `SomethingNew` ask in the four confined presets; every `READ_TOOLS` name allows. Fails if
  false: yes.
- **C26** ✓ `never writes the data of the harness` — now also with `danger-full-access`: data
  writes (plain, through a link, dangling) deny in all five, `forbids` answers "is data of the
  harness", and a `..`-after-link path answers "absolute file path" from `forbids` too. The old
  code allowed them in full: this assertion fails on `78af3e67~1`. Fails if false: yes.
- **C27** ✓ `isolated takes nothing from Claude Code` — unchanged from track G, still green in
  the same suite.
- **C28** ✓ `not isolated uses the settings of Claude Code` — the three sources, no
  `settings`/`mcpServers`, and with `ask` the hook now answers `permissionDecision: "ask"` for
  `Bash` (was `{}`): a program allow rule can no longer run it silently. ✓ `… the program mode of
  each mode of the chat` — both isolated states, six rows: `ask`→`default`+hook `ask`,
  `workspace-write`→`acceptEdits`+no decision, `auto`→`auto`, `danger-full-access`→
  `bypassPermissions`+`allowDangerouslySkipPermissions: true`, `read-only`→`default`+`ask`, and
  unselected full → `default`+`ask`+no skip flag; the data write is `deny` in every row. Any
  missing `permissionMode`, a skip flag where it does not belong, or a silent tool in `ask`
  fails. Fails if false: yes.
- **C39** ✓ `uses the new choice in the next message` — the base test now ends with the mode
  change taking a new process (`started` 4, `permissionMode: "bypassPermissions"`, `resume:
  "n-1"`). ✓ `… the program mode of each mode, kept` — 5 modes × isolated on/off, ten starts: the
  right `permissionMode`, no stray skip flag, the hook answers `ask` exactly in `ask`/`read-only`,
  two contents each. ✓ `… a mode that gets narrower while answering` — hook decisions
  `[undefined, "ask"]`, `canUseTool` → `deny`, the broker asked once, `setPermissionMode` saw
  `["default"]`, the process ends and the next message takes a new one in `bypassPermissions`
  with `resume`. If a narrower mode did not hold for the next tool, the second decision would be
  `undefined` and the process would survive. Fails if false: yes.
- **C68** ✓ `asks for every write in read-only` — inside the workspace, exact reason with the
  mode. Fails if false: yes.
- **C70** ✓ `full access never asks` — write outside, a write to `.claude/settings.json`, a
  command and an unknown tool all allow; the data write denies. ✓ `… narrowed while a write is
  being checked` — the preset flips to `ask` inside `isSandboxData`: the verdict is `ask`, not
  `allow`, which pins the order (path checks first, the mode read last). Fails if false: yes.

Built server (the three builds under `flock /tmp/claude-1000/s/125786440501/scratchpad/
build.lock` printed `BUILDS-OK`, then `env -u CLAUDE_CONFIG_DIR … npx jest
tests/integration/server/cli-provider --verbose`): `Test Suites: 6 passed, 6 total`,
`Tests: 31 passed, 31 total`, 35.793 s — including **C28** ✓ `the mode of the chat reaches the
program` (3597 ms): a `danger-full-access` default nobody chose runs `--permission-mode default`
with no `dangerously-skip-permissions`; selecting `edits` then `agent` gives `acceptEdits` then
`default`; the assertion `flags.filter(… dangerously-skip …)` is `[]`, so nobody-chose and the
two narrower modes never hand the program the bypass flag. A wider flag anywhere fails.

Gates of `checks.md` and the report:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, clean |
| `npm --prefix plugins/providers run typecheck` | clean |
| `npx eslint src/cli/backend tests/unit/cli ../../tests/integration/server/cli-provider.turn.test.ts` | exit 0 |
| frontend `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts'` | `Test Files 5 passed (5)`, `Tests 64 passed (64)`, including the en/pt parity test |

The `auto` fallback and the `defaultMode` claims were re-proven from the installed SDK
(`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`): `Options.permissionMode` says the
program picks `permissions.defaultMode` from its settings **when omitted** — the harness always
passes it, so the person's `defaultMode` never wins (the comment in `sources()` is true);
`bypassPermissions` "requires `allowDangerouslySkipPermissions`"; `auto` "prompting through
`canUseTool` when it cannot decide", with `ModelInfo.supportsAutoMode` the declared gap.
`setPermissionMode` exists on `Query` (sdk.d.ts:2987).

## The mode table (item 6), from the code and the tests above

What the program receives (isolated on and off differ only in the setting sources; the mode
options are the same both ways, proven by the C28 rows in both states):

| Chat mode | Preset | `permissionMode` | `allowDangerouslySkipPermissions` | `settingSources` | Hook | `canUseTool` |
| --- | --- | --- | --- | --- | --- | --- |
| Use agent permissions | `ask` | `default` | – | `[]` / user+project+local | `ask` per tool | gate per tool |
| Accept edits | `workspace-write` | `acceptEdits` | – | `[]` / user+project+local | `{}` (program decides) | gate when the program prompts |
| Auto-approve | `auto` | `auto` (`default` where unavailable — sdk.d.ts + docs) | – | `[]` / user+project+local | `{}` | gate when the classifier cannot decide |
| Bypass permissions | `danger-full-access` | `bypassPermissions` | `true` | `[]` / user+project+local | `{}` | bypassed |
| read-only | `read-only` | `default` | – | `[]` / user+project+local | `ask` per tool | gate per tool |

What the harness answers (the `unwritable` check — relative, `~`, `..`, a path that lands in the
data folder — runs before the mode in every cell; `forbids` refuses the same before the
program's rules, so the hook denies a data write even under `bypassPermissions`):

| Tool | ask / read-only | edits (acceptEdits) | auto | full (bypass) |
| --- | --- | --- | --- | --- |
| read (`Read`, `Glob`, `Grep`, `TodoWrite`, web ones) | gate allows (hook `ask` → gate) | program, no harness question | program | program |
| write inside the workspace | broker asks the person | program accepts | program classifier | program, nobody |
| write outside the workspace | broker asks | program prompts → broker asks | program classifier | program, nobody |
| write to the data folder | **denied without asking** | **denied without asking** | **denied without asking** | **denied without asking** (hook via `forbids`; turn C28 row) |
| command (`Bash`, `PowerShell`, `Monitor`) | broker asks, "without isolation" | program prompts → broker asks | classifier; unsure → broker asks | program, nobody |
| web tool (`WebFetch`, `WebSearch` — `READ_TOOLS`) | gate allows, no person | program | program | program |
| MCP tool (`mcp__x__y`) / unknown name | broker asks | program prompts → broker asks | classifier; unsure → broker asks | program, nobody |

Matches the table of the prompt row for row, including the owner's later refinements: `auto`
with the unavailable fallback in the README, and the data-write denial in the `full` row.

## Ways to a wider mode (item 7), each traced

- **A child conversation**: `effective()` keeps a child's own selection only when it is narrower
  or the origin is `fork`/`rewind`; otherwise the parent's. `cliPermission` consumes exactly that
  answer, and `apply()` re-applies the parent-capped sandbox before every tool. No way up.
- **A preset nobody chose**: `selected: false` → `ask`, except the workspace edits of the web
  surface (`humanWidening`), mirroring `PermissionPresetService.authorize` line for line; a full
  default gives `ask` even on the web because its `approval` is `never` (unit C22, server C28,
  probe P2).
- **A custom preset**: judged by rule; the two none-of-the-five shapes in the test take `ask`.
  Note 3 below covers the one wider fall-through.
- **`defaultMode` of the person's settings**: impossible — `permissionMode` is always passed and
  the SDK consults `defaultMode` only when omitted (types quoted above); `C27`/`C28` assert the
  option in both isolated states.
- **A mode changed in the middle of an answer**: narrower → hook reads `currentPermission`
  before each tool, `setPermissionMode` to the narrower one, `ask` for that tool, process ends
  after the answer (C39, and the gate's narrowed test pins the order). Wider → the hook decides
  nothing and the program stays where it started; the gate applies the wider chat mode, which is
  the chat's own choice — never wider than the chat. Probe P1: decisions `["ask", undefined,
  "allow"]`, `modes: []` (the program is never told a wider mode while it runs), the broker never
  asked, and the next message takes a new process in `bypassPermissions` with `resume`.
- **A resumed session that kept the mode of before**: the mode is in the process `signature` and
  re-sent as options on every resumed start (C39 `started[3]`, server C28 flags per start).
- **A kept process of the former mode**: narrowing ends it after the answer; widening replaces
  it at the next message (P1); a stale wider process cannot exist, because a wider `allowed`
  never matched the signature it was kept with.
- **The read-only mode**: gate asks every write (C68), hook asks every tool (C28 row), program in
  `default`. Also with `isolated` off (flagged decision 1).

No way to a mode wider than the chat was found. Probes run as
`tests/unit/cli/probes-review-k.test.ts` (3 passed), then deleted; `git status` on the plugin is
clean.

## plan.md / checks.md / help texts (item 8)

The docs commit changes exactly criteria 20, 21, 22, 24, 53 and 54 of `plan.md` (54 is named in
the prompt's own bullet) — each carrying "(owner, 2026-12-23)" — and exactly the checks C22, C23,
C25, C28 and C70 of `checks.md`; no other criterion or check line moved. The help of `isolated`
in `en.json`, `pt.json` and `texts.md` now says what is true and is proven by the tests: with
"Accept edits"/"Auto-approve" what Claude Code already allows runs without asking (hook `{}` →
program rules), with "Use agent permissions" everything beyond read still asks (hook `ask` →
broker). The two languages are byte-parity-tested (`has the same texts in Portuguese`, green).
The README table is the prompt's table plus the `auto` fallback, which the SDK docs support. AC 48
still asks the help to say "what Claude Code already allows runs without asking" — the qualified
text keeps that statement, scoped to the two modes where it is true; C53 passes. Note 5.

## DECISION FLAGGED FOR REVIEW, judged against the owner's decision (item 9)

1. `read-only` asks about every tool also with `isolated` off vs "as today" — **justified**: the
   letter would make `read-only` wider than `ask` (allow rules could run a write), against the
   owner's own words "ele tem que seguir as permissões do modo que está".
2. An unselected preset is `ask`, except the web workspace edits — **justified**: binding
   decision 15 verbatim ("a default … never skips a question"; the web starts in `edits`), and it
   mirrors `authorize`'s own two lines.
3. A preset that is none of the five takes the narrowest fit — **justified**, conservative; see
   note 3 for the one wider fall-through it keeps.
4. No harness question about `.claude`/`.mcp.json`/link-outside writes in `edits`/`auto` —
   **consistent with the owner's table** (those modes belong to the program); the isolated-off
   consequence is stated in the flag itself, so the owner sees it.
5. Relative/`~`/`..` denied in full too — **justified**: criterion 54 in every mode is the
   owner's line, and such a path could reach the data folder unseen; the narrowed test pins the
   order that makes it hold.
6. C39's test changed to a new process on a mode change — **required** by the prompt's own
   alternative ("end and resume as the model does today"), chosen because `bypassPermissions`
   needs its flag at the start; the report says which and why, as asked.
7. The report's `## For the owner` two points are **described right**: (a) criterion 54 is
   enforced on the file tools only — `unwritable` runs for `access: "write"`, and in `edits` the
   program runs `mkdir`/`rm`/`sed` in the workspace alone, in `auto` its classifier decides, in
   `full` everything runs — exactly what the code does; (b) with `isolated` off a
   `PermissionRequest` hook of the person runs beside `canUseTool` while allow rules cannot
   approve in `ask` — the first half is the honest not-proven item, covered by walk step 1; allow
   rules are held by the hook's `ask` decision at the unit level.

## Quality Gate scripts (supporting evidence)

`pr_analyzer` (range `78af3e67~1..742357c6`): 19 files, +653/−166, complexity 5 "Complex", zero
critical, zero high, two medium `csharp_null_forgiving` on test files (each `!` guarded one line
away — `asked.at(-1)!` after a push, `result!` after a defined check). `code_quality_checker`
over `src/cli` + `review_report_generator`: **score 90/100, verdict APPROVE**, 0 critical,
0 high, 2 medium. Nothing in the scripts' output survived as a finding.

## Findings

**Refusing findings:** none. Every check the report closes was re-proven green with the totals
above, all gates are clean, the sensitive-data scan is empty, the diff stays inside the track's
file list, and no path to a wider mode exists.

**Notes (reported, not refusing):**

1. Mid-answer widening leaves the kept process running in the program mode it started with until
   the next message (P1): safe direction — the program is never wider than the chat, the gate
   applies the wider chat mode, and the next message replaces the process. The one visible cost
   is that tools the program itself would have prompted keep prompting through the broker.
2. `permission()` calls `apply()` and then `effective()`, and `apply()` calls `effective()`
   again — the lineage walk runs twice per read. Bounded and correct; a note only.
3. An unselected auto-like custom default (sandbox confined, `approval: "ask"`, `allow: "all"`)
   on the web surface yields program `auto` — the same fall-through `authorize` has, so harness
   and CLI stay consistent, but no test pins this one combination (`cliPermission({sandbox:
   "workspace-write", approval: "ask", allow: "all"}, false, true)` → `auto`). The owner may want
   it pinned or narrowed.
4. The narrowing `setPermissionMode` is sent `void`-ed (`.catch` attached, comment justifies the
   ordering): if the program applies it after this tool's answer, this tool and the next ones
   still ask through the gate — the fallback is the safe one.
5. AC 48's unqualified sentence versus the now qualified help of `isolated`: the help still says
   what AC 48 asks, scoped to the two modes where it is true; the owner's decision supersedes the
   old wording, and C53 is green.
6. `## Regression test` in `REPORT.md`: the section does not exist. This delivery is a feature
   under an approved spec whose own contract (each `it` opens with its check id) defines the
   tests, and every one of them was re-run green above — a note, as in REVIEW-I.
7. The implementer's token report is present and says the harness exposes none — the correct
   form, not a missing one.

**DOC FIXED:** none — every new or changed symbol carries a current doc comment (`CliPermission`,
`CliPresetRule`, `cliPermission`, `isNarrower`, `PROGRAM_MODE`, `CliGate.permission`,
`CliToolCall.access` without `guarded`, `CliRequest.permission`/`currentPermission`,
`ClaudeProcess` with `moved` and the narrowed-mode summary, the `beforeTool` comment,
`CliConversations`), the plugin `AGENTS.md` and README match the proven behaviour, and the
removed `guarded` field left no stale mention (grep across `src/cli` is clean).

## Tokens

Not available: the harness exposes no token counts for this run.

APPROVED

STATUS: DONE
