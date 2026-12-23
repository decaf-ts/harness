# Report of track G: conversation by message

Closed: C19 to C32, C65, C68 to C71, and the parts of a turn of C5, C17, C64 and C67. Nothing is half done. The real `claude`
was never started: see `## Not proven`.

## What changed

- `cli/backend/CliGate.ts`: `createCliGate` gives `gate` (decides one tool) and `forbids` (denies a write to the data of the
  harness before the rules of the program).
- `cli/backend/messages.ts`: `splitMessages`, `fencePriorTranscript`, `answerMark`.
- `cli/backend/claude/`: `turn.ts` (the turn), `tool-calls.ts` (what each tool does, and the chat line of a tool),
  `instructions.ts` (`CLAUDE.md`), `computer.ts` (settings of the computer without its login), `ClaudeDriver.ts` (takes the SDK
  loader, for tests).
- `cli/backend/services/CliConversations.ts`: workspace, profile (`profiles.use` of track H), resume, gate, `CliSession`, stop.
- `cli/backend/CliLlmService.ts`: `stream`.
- `cli/backend/CliDriver.ts`: `CliToolCall.access`, `path`, `guarded`; `CliRequest.forbids`.
- Core: `isSandboxData` taken out of `assertSandboxWrite` (same rule); both exported by `@decaf-ts/harness/llm`.
- Fake program: answers a message of the user (`state.turn`).
- `workdocs/ai/artifacts/BUG-23-12-2026-15-...`: a dangling link passes the write guard of core (older than this work).

Commits: `9273f631` (core), `fc02b459` (turn and gate), `e5af7b4a` (server test).

## Baseline

`plugins/providers`, `tests/unit/cli`, before any change: `Test Suites: 3 passed`, `Tests: 37 passed, 37 total`.

## Proofs

Run cli, at the head (`gate.test.ts` and `turn.test.ts`):

```
✓ C22 asks for a write outside the workspace
✓ C23 asks for every command
✓ C24 denies when nobody can answer
✓ C25 asks for a tool that is not known to only read
✓ C26 never writes the data of the harness
✓ C68 asks for every write in read-only
✓ C70 full access never asks
✓ C19 streams the answer and its tokens
✓ C20 resumes with only the new message
✓ C21 rebuilds a lost session once
✓ C69 tells the program what it did not see
✓ C27 isolated takes nothing from Claude Code
✓ C28 not isolated uses the settings of Claude Code
✓ C71 shares the settings of the computer without its login
✓ C29 leaves out the prompt and tools of the harness
✓ C30 needs a workspace
✓ C31 a request without a session has no tools
✓ C65 always runs the installed program
✓ C5 cleans the environment of the program
✓ C17 leaves an expired login to the next conversation
✓ C67 logs the life of a process without its content
✓ stops the messages of a CLI that is turned off, and sends none again
```

`tests/unit/cli`, whole: `Test Suites: 8 passed, 8 total`, `Tests: 87 passed, 87 total`. C64 is the test of track E, still green.

Run server (build of the root and of the two plugins, under the lock; `env -u CLAUDE_CONFIG_DIR`):

```
✓ C20 resumes with only the new message (3482 ms)
✓ C32 a stop ends the whole process group (3362 ms)
Test Suites: 4 passed, 4 total
Tests:       22 passed, 22 total
```

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | clean |
| typecheck of the plugin, under the lock | clean |
| `npx eslint` on `src/cli`, `tests/unit/cli`, the server test | clean |
| `tests/unit/core/tools/fs-sandbox.test.ts`, `structure/providers-ownership.test.ts` | `Tests: 7 passed, 7 total` |

`check_proofs.py` was not run: it runs the proofs of every track and writes a file outside this track.

## Not proven

- With the real program: that the `ask` of the `PreToolUse` hook reaches `canUseTool`, and that `settings` in the options wins
  as the guide says. The fake `query` calls the hook and the callback itself. In walk C41, also ask for a plain `ls` (it must
  ask for approval) and, with "isolated" off and a second profile, check that no login of the computer is used.
- Windows and macOS.

## Deviations and decisions

- DECISION FLAGGED FOR REVIEW: an isolated program has a `PreToolUse` hook that answers `ask` for every tool vs `canUseTool`
  alone - an allow rule, the mode or the read-only commands of the program approve without calling `canUseTool`, so "every
  command asks" (AC 21) would not hold.
- DECISION FLAGGED FOR REVIEW (security): `WebFetch` and `WebSearch` stay in the list of tools that only read, as the guide
  says vs asking for them. `Read` takes any file and `WebFetch` sends an address, so text injected in a file or a page can take
  a secret out of this computer with no question asked. Removing the two names from `READ_TOOLS` closes it.
- DECISION FLAGGED FOR REVIEW: in `workspace-write`, a write to `.claude/` or `.mcp.json` of the workspace asks vs passing as
  any file inside it (AC 20) - with "isolated" off, the next message would load the rules and hooks the program wrote.
- DECISION FLAGGED FOR REVIEW: a write path that is relative, starts with `~` or has `..` is denied vs resolved - it may land
  elsewhere than it reads.
- DECISION FLAGGED FOR REVIEW: `CLAUDE.md` is cut at 64 KiB in all, with no limit by file vs 32 KiB by file (guide) - C27 says
  "cut at 64 KiB".
- DECISION FLAGGED FOR REVIEW: a resumed message that fails before anything shows is sent once more whatever the error vs only
  when the error says the session is gone - as the DSH, and no dependence on the text of the program.
- DECISION FLAGGED FOR REVIEW: the skill catalog and the `/name` skill content the harness writes as the user are not sent vs
  sent - the plan gives the program no skill of the harness.
- DECISION FLAGGED FOR REVIEW: the mark kept in `CliSession.answerHash` covers the compaction summary and the last answer vs the
  answer alone - a compaction that keeps the last answer must still rebuild (C69).
- DECISION FLAGGED FOR REVIEW: `LS` is not in the list of tools that only read vs the guide - the SDK 0.3.321 has no such tool;
  an older program that has it asks.
- DECISION FLAGGED FOR REVIEW: the workspace notice of the DSH is not added to the system prompt vs adding it - the gate
  enforces the folder.
- DECISION FLAGGED FOR REVIEW: outside the list of files: `cli/backend/CliDriver.ts`, `src/backend/core/llm/public.ts`,
  `src/backend/core/tools/sandboxWrite.ts` vs a copy of the write rule in the plugin - a plugin cannot import a value of core,
  and the rule of a write has to stay one.

## For other tracks

- Profiles (H): the turn writes `CliSession.profile` with `use.profile`, calls `release` when the message ends and passes the
  token of the profile in the environment. C46, C48, C49 (`DELETE` while answering), C50 and C72 through a turn are yours.
- Live conversation (S5): `createCliGate`, `splitMessages`, `answerMark` and the options and hook of `claude/turn.ts` are
  written to be used by `open` too. `CliConversations.keep` is private.
- `plugins/providers/AGENTS.md`, "The CLIs": "`CliGate` decides every tool: a read passes, a write follows the rule of core
  (`isSandboxData`, `assertSandboxWrite`), anything else asks; a doubt denies or asks. A driver names what each tool does
  (`CliToolCall.access`) and asks `forbids` before the rules of its program. The system prompt and tools of the harness never
  reach a CLI. After something was shown, an error has `noFallback`."
- `PARITY.md`: "The turn of the DSH (`drivers/claude-sdk.ts`, `prompt.ts`) is ported; its gate is inverted: the tools that only
  read are listed and the rest asks."

## Documented symbols

`createCliGate`, `CliGate`, `CliGateOptions`, `splitMessages`, `CliTurnMessages`, `fencePriorTranscript`, `answerMark`,
`claudeTurn`, `ClaudeSdkLoader`, `claudeToolCall`, `READ_TOOLS`, `toolSummaries`, `readProjectInstructions`,
`CLAUDE_MD_MAX_BYTES`, `computerSettings`, `CliConversations` (class, `lookup`, `turn`, `end`), `createCliLlmService`,
`ClaudeDriver` constructor, `CliToolCall` fields, `CliRequest.forbids`, `isSandboxData`.

## Tokens

Not available: the harness exposes none to this run.

STATUS: DONE
