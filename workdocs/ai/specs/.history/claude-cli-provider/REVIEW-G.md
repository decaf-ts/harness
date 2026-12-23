# Review of track G: conversation by message

Reviewer of the orchestrated delivery, 2026-12-23. Scope: the commits of track G only — `d6835c97`
(core write rules), `3fa8cc3d` (turn and gate), `0aa0b831` (server test), `8f878192` (report) — read
whole as `git show` of each; the uncommitted files of the other tracks were left untouched. Read
whole before the review: `plan.md`, `checks.md`, `guide.md`, `IMPLEMENTER-PROMPT-G.md`,
`REPORT-G.md`, `REPORT-E.md`, the root `AGENTS.md`, `plugins/providers/AGENTS.md`,
`src/backend/core/AGENTS.md`. Skills loaded: `code-reviewer` (with `rules/universal.md` and
`languages/typescript.md`), `security-check`, `typescript`, and the repository `harness-plugin`.

## Verdict

No refusing finding. The delivery is approved; the notes below carry the two decisions that stay
with the owner.

## Checks proved again

Run cli (`cd plugins/providers && env -u CLAUDE_CONFIG_DIR NODE_OPTIONS=--experimental-vm-modules
npx jest tests/unit/cli --verbose`): `Test Suites: 8 passed, 8 total`, `Tests: 87 passed, 87 total`,
3.183 s — the same total REPORT-G gives. Each line below is the test of the check, re-run green;
"fails if false" says what in the test breaks when the claim is false.

- C19 streams the answer and its tokens — `turn.test.ts` asserts the exact chunk list
  (`reasoning-delta`, two `text-delta`, `usage` with the four token counts plus `totalTokens`) and
  the final `LlmResponse`; any missing or reordered part fails. Fails if false: yes.
- C20 resumes with only the new message — asserts `options.resume` on the second query and
  `content === "again"`; the first query has no `resume`. Unit and built server
  (`--resume=native-1` in the fake's argv, and `received()` exactly `["hello", "again"]`). Fails if
  false: yes.
- C21 rebuilds a lost session once — asserts three starts (fail, rebuild without `resume` with the
  fenced history, answer), the fenced text, the new stored `nativeId`; then that a failure after
  `text("partial")` throws with `noFallback`, and that two clean failures stop after the second
  start (6 starts total). Fails if false: yes.
- C22 asks for a write outside the workspace — inside `allow`, outside `ask` with the exact reason,
  four link shapes (`to-outside`, `to-outside/new`, `file-outside`, `dangling-outside`) `ask`,
  relative/`~`/`..`-after-link/empty and missing path `deny` without asking, and `.claude`,
  `.mcp.json`, `sub/.claude/hooks.json` `ask`. Fails if false: yes.
- C23 asks for every command — `Bash`, `PowerShell`, `Monitor` in `read-only` and
  `workspace-write`, with the exact reason that says the mode; `danger-full-access` allows. Fails if
  false: yes.
- C24 denies when nobody can answer — broker `false`, `{approved:false}`, a rejection, each service
  missing or throwing, and a stop while a person was being asked: every one denies. Fails if false:
  yes.
- C25 asks for a tool that is not known to only read — `mcp__x__y`, `Agent`, `Skill`,
  `SomethingNew` ask in both confined modes; every name of `READ_TOOLS` allows. Fails if false: yes.
- C26 never writes the data of the harness — `data/file`, `to-data/file`, `dangling-data` deny in
  both confined modes (an ask would fail the `did()` classification), `forbids` answers "is data of
  the harness", and `assertSandboxWrite` still refuses the same path. Fails if false: yes.
- C27 isolated takes nothing from Claude Code — `settingSources: []`, `strictMcpConfig: true`,
  `skills: []`, only the enabled MCP servers given, `CLAUDE.md` cut at exactly 64 KiB inside the
  system-preset `append`, the `PreToolUse` hook answers `ask` for `Read` and `Bash`, `canUseTool`
  allows `Read` and denies `Bash` and `AskUserQuestion`. Fails if false: yes.
- C28 not isolated uses the settings of Claude Code — `settingSources` the three sources,
  `strictMcpConfig` off, no `settings`/`mcpServers` options, no `append`, hook returns `{}`. Fails
  if false: yes.
- C71 shares the settings of the computer without its login — with a profile folder and `isolated`
  off, `settings` keeps hooks and permissions, drops `apiKeyHelper`, `forceLoginMethod`,
  `forceLoginOrgUUID`, `awsAuthRefresh`, `awsCredentialExport`, and filters `ANTHROPIC_API_KEY` and
  `CLAUDE_CODE_USE_BEDROCK` out of `env`; `mcpServers` come from `.claude.json` and nothing else of
  that file; `CLAUDE_CONFIG_DIR` is the profile folder. Fails if false: yes.
- C29 leaves out the prompt and tools of the harness — the whole serialized query contains none of
  five planted markers (system prompt, caller system, harness tool, skill catalog, latest reminder)
  and the prompt is exactly `hello`. Fails if false: yes.
- C69 tells the program what it did not see — after another provider answered, no `resume` and the
  fenced `[assistant] theirs`; after a compaction summary, no `resume`, the summary inside the
  fence, the harness prompt outside; after the CLI was told once, `resume` again. Fails if false:
  yes.
- C30 needs a workspace — rejects 409 with "needs a workspace", no query started, no process
  (`fake.calls()` empty). Fails if false: yes.
- C31 a request without a session has no tools — `tools: []`, BARE sources even with `isolated`
  off, `persistSession: false`, the caller system as `systemPrompt`, no `hooks`, `canUseTool`
  denies, and no `CliSession` row. Fails if false: yes.
- C32 a stop ends the whole process group — in the built server, the fake hangs and starts a child;
  after the cancel, both `pid` and child report not running within 10 s, `turn/end` arrives, and the
  program received the message once. Fails if false: yes (the `waitFor` on `isRunning` times out).
- C65 always runs the installed program — `pathToClaudeCodeExecutable` equals the fake's path on
  all four starts (two turns, a failed resume, a title request); without the SDK the turn rejects
  naming `@anthropic-ai/claude-agent-sdk` and the provider list still answers. Fails if false: yes.
- C68 asks for every write in read-only — inside the workspace, exact reason with the mode. Fails
  if false: yes.
- C70 full access never asks — a write outside, a write into the data folder, a command and an
  unknown tool all allow with zero broker calls. Fails if false: yes.
- C5 cleans the environment of the program (turn part) — `HARNESS__X`,
  `ANTHROPIC_API_KEY/BASE_URL/MODEL`, `CLAUDECODE` absent from the program env; a user-set
  `ANTHROPIC_DEFAULT_OPUS_MODEL` present. Fails if false: yes.
- C17 leaves an expired login to the next conversation (turn part) — with an expired login on disk,
  the turn starts the program once and `fake.calls()` (the auth questions) stays empty. Fails if
  false: yes.
- C64 another program needs only its driver (turn part) — the driver-word test of track E stays
  green in the same suite.
- C67 logs the life of a process without its content (turn part) — start/end lines carry only cli,
  conversation and reason; the shown failure carries `refused [hidden]`; the log contains neither
  prompt word nor the secret value. Fails if false: yes.
- stops the messages of a CLI that is turned off, and sends none again — the turn rejects with
  `noFallback` and "the CLI was turned off" after partial text, and the stored session keeps
  `nativeId` so the next message resumes. Fails if false: yes.

Run server (`flock`-build of the root, providers and usage, then
`env -u CLAUDE_CONFIG_DIR NODE_OPTIONS=... npx jest tests/integration/server/cli-provider
--verbose`): `Test Suites: 4 passed, 4 total`, `Tests: 22 passed, 22 total`, 35.5 s — C20
(3642 ms) and C32 (3553 ms) of this track included.

Gate of `checks.md`:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, clean |
| `npm --prefix plugins/providers run typecheck` | exit 0, clean |
| `npx eslint plugins/providers/src/cli plugins/providers/tests/unit/cli tests/integration/server/cli-provider.turn.test.ts` | No issues found |
| `npx jest tests/unit/core/tools/fs-sandbox.test.ts tests/unit/structure/providers-ownership.test.ts` | `Tests: 7 passed, 7 total` |

## The gate, against the SDK tool list

`node_modules/@anthropic-ai/claude-agent-sdk` 0.3.321, `BUILTIN_TOOL_NAMES` (`sdk.d.ts:216`) has 54
names. What `createCliGate().gate` answers:

- `danger-full-access`: allows every name, before any classification (C70).
- `read-only` and `workspace-write`:
  - `Read`, `Glob`, `Grep`, `TodoWrite`, `WebFetch`, `WebSearch` (`READ_TOOLS`) — allow without
    asking. All six exist in 0.3.321; `LS` does not, matching the flagged decision, and an older
    program that sends `LS` asks as an unknown name.
  - `Write`, `Edit`, `MultiEdit`, `NotebookEdit` — denied outright on the data of the harness
    (also through a dangling link into it); in `workspace-write` allowed inside the workspace except
    a path whose component is `.claude` or `.mcp.json`, which asks; everything else asks. The
    verdict follows where a link lands (`landing` follows up to 32 hops).
  - `Bash`, `PowerShell`, `Monitor` — ask, and the reason says the tool runs without isolation.
  - `AskUserQuestion` — denied in `canUseTool` before the gate, with the text of the DSH.
  - every other name, an MCP tool (`mcp__x__y`) and a name that does not exist yet — ask. The
    legacy aliases of the SDK (`KillBash`, `KillShell` → `TaskStop`) ask too; no alias of this SDK
    maps to a name of `READ_TOOLS`.
- Criteria: AC 20 (C22), 21 (C23), 22 (C24), 23 (C27, plus the hook that forces `ask` so no allow
  rule of the program skips `canUseTool`), 24 (C28), 53 (C25), 54 (C26) hold. One tension stays,
  by the owner's own word recorded in the guide: with `isolated` off, an allow rule of the user's
  settings runs a tool before `canUseTool`, so the letter of AC 53 gives way to AC 24. That is the
  documented choice, not a defect.

Ways round, each tried on the real code (temporary jest files, deleted after the run):

- A truthy broker answer that is not `true` (`{approved:"yes"}`, `"approved"`) does not approve —
  denied. Run: PASS.
- A link that stays inside the workspace (to a folder inside) allows without asking, correctly; a
  link that leaves asks (C22).
- A link that points at itself is denied ("nobody could decide it"), not approved, and cannot hang
  the gate. Run: PASS.
- `forbids` with a relative path that lands in the data folder denies. Run: PASS.
- A backslash path carrying `..` is denied even on Linux, where backslash is a name character —
  fails closed. Run: PASS.
- A dangling link into the data folder is denied. Run: PASS.
- The sandbox mode is read again at each call: a mode change between two calls changes the second
  verdict without a stale policy. Run: PASS.
- One approval cannot serve another call: the broker is called per call id, nothing is cached; the
  hook never answers `allow` — only `deny`, `ask` or nothing, so no hook answer skips the question
  while isolated.
- A write that is asked and then changed before it runs cannot happen at the gate: the verdict
  carries `updatedInput` unchanged, and the SDK re-checks through the same `canUseTool`.

Found no way round. The residual hole is the one the implementer flagged: `WebFetch`/`WebSearch`
are "reads", so in every confined mode the program may send a request to any address, and text
injected in a file or a page can steer it, without one question asked. `Read` has the same shape
inward. Closing it means removing the two names from `READ_TOOLS`; that decision is the owner's.

## Step 7 of the assignment

- A process or its child left alive after a stop: none — C32 kills the whole group within 10 s in
  the built server, and the unit suite proves a child that ignores the end request still dies.
- A message sent twice after something was shown: cannot — the retry needs `!shown && !stopped`,
  where `shown` is set by any text, reasoning, tool decision or hook call; C21 and C32 prove it.
- The text of the user: never in a log (C67); the failure text carries only the program's error and
  a 2,000-char stderr tail.
- A variable or a token in a log or an error: `hidden()` masks the profile token and every user
  variable of 8 characters or more (C67). Values shorter than 8 are left as they are, on purpose
  (`MIN_SECRET`, commented "a shorter one may be a switch") — a note, not a finding.
- The settings of the computer given without the keys of a login: `LOGIN_SETTINGS` (six names,
  `gcpAuthRefresh` included) and the account variables are removed; only `mcpServers` is read out
  of `.claude.json`; nothing is written anywhere (C71).
- A turn on another profile: the turn runs on `profiles.use(cli, sessionId)` and passes the folder
  as `CLAUDE_CONFIG_DIR` (C71); an expired login starts nothing but a conversation (C17). The
  profile rules themselves are track H's.

## Decisions flagged for review, judged against the plan

1. `PreToolUse` hook answers `ask` for every tool while isolated — keeps AC 21 and 53 against the
   program's own allow rules. Justified.
2. `WebFetch`/`WebSearch` in `READ_TOOLS` — goes to the owner, as assigned. Proof stated above.
3. `.claude`/`.mcp.json` writes ask inside the workspace — departs from the letter of AC 20 and
   protects AC 24 (a not-isolated next message would load what the program wrote). Justified.
4. Relative, `~` and `..` paths denied — the plan demands no resolution, and they may land elsewhere
   than they read. Justified, and probed (P7).
5. `CLAUDE.md` cut at 64 KiB in all, no per-file limit — the plan (AC 23) binds with "up to
   64 KiB"; the guide only helps. Plan-compliant.
6. A failed message that showed nothing is sent once more whatever the error — AC 19 is a
   conditional, not an exclusive; the DSH does the same; the `shown` guard covers the real
   duplication case. Acceptable; the owner sees it with this flag.
7. The skill catalog and `/name` content of the harness are not sent — AC 55. Plan-compliant.
8. `answerHash` covers summary and answer — required for AC 56 to rebuild after a compaction that
   keeps the last answer (C69). Plan-compliant.
9. `LS` out of `READ_TOOLS` — verified against the installed SDK 0.3.321: no such tool in
   `BUILTIN_TOOL_NAMES`. Plan- and guide-compliant.
10. The workspace notice of the DSH not added to the system prompt — the guide only helps, and the
    gate enforces the folder (C22/C30). Justified.
11. Three files outside the track's list (`CliDriver.ts`, `src/backend/core/llm/public.ts`,
    `src/backend/core/tools/sandboxWrite.ts`) — the alternative was a copy of the write rule inside
    the plugin, which the repository rules forbid ("Never a copy of that decision"). The core rule
    stays one, and the plugin receives it through `@decaf-ts/harness/llm`. Justified.

## Notes (not refusing)

- The `code-reviewer` scripts score 30/100 with verdict BLOCK, driven by one "critical"
  `hardcoded_secrets` hit in `turn.test.ts`. Read line by line: all four values are fixtures of the
  test itself (`value-of-a-secret`, `not-a-key`, `fake-access`, `fake-renewal`), written to prove
  the redaction that hides them. No real credential. The other flags are C# heuristics on
  TypeScript (`csharp_blocking_async`, null-forgiving `result!` which is guarded one branch above),
  the `console.log` of the fake program — which is its protocol channel, not a stray print — and
  structural counts of whole files (`CliService` 35 methods) that are mostly track E's code. The
  score is supporting evidence and is overruled by the manual scan; nothing in it survived as a
  finding.
- Sensitive-data scan of the whole diff (19 files): no credential, token, connection string,
  infrastructure detail, PII or client data. E-mails and hosts in tests are `*.example.test`
  placeholders. Nothing to check in history, nothing to revoke.
- The dangling-link hole of `realTarget` (`BUG-23-12-2026-15-...`) is older than this work; the
  gate never reaches it because `landing` resolves the link first (P8, and C22's `dangling-outside`),
  and the bug is filed, not copied.
- The added `eslint-disable no-control-regex` in `tool-calls.ts` carries its justification inline.
- Documentation of the changed symbols is complete (the 20 names of "Documented symbols" carry
  their JSDoc); nothing to fix.

## Tokens

Not available: the harness exposes none to this run.

APPROVED
STATUS: DONE
