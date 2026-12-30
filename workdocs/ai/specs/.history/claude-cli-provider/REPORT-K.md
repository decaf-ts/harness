# Report of track K: the approval mode of the chat goes to the program

Closed: the table of the prompt, criteria 20 to 22, 24, 53 and 54, checks C22, C23, C25, C28 and C70. Nothing is half done.
The real `claude` was never started and no browser was opened: see `## Not proven`.

Commits: `78af3e67` (code and tests), `7062de62` (spec, help texts, README, AGENTS of the plugin), and the one of this report.

## What changed

- `cli/backend/permission.ts` (new): `cliPermission` is the one function that turns the rule of a preset into what the CLI may
  do (`read-only`, `ask`, `edits`, `auto`, `full`). Its comment names it as the place where the permissions of the agent of the
  harness come in. No code for them.
- `cli/backend/CliGate.ts`: reads the preset (`apply`, `effective`, `resolve`); a write to the data folder is denied in every
  mode, full access included; full access allows the rest; in the other modes a read passes and anything else that reaches the
  gate is asked. The mode is read after the path checks, so nothing slow comes between it and the decision. The rule "a write
  inside the workspace passes" is gone.
- `cli/backend/claude/live.ts`: `permissionMode` is `default`, `acceptEdits`, `auto` or `bypassPermissions` (with
  `allowDangerouslySkipPermissions`), always given. The `PreToolUse` hook refuses what no mode writes, asks about every tool in
  `ask` and `read-only` (also with `isolated` off), and leaves the rest to the program.
- `cli/backend/services/CliConversations.ts`, `CliDriver.ts`, `claude/tool-calls.ts`: the request carries `permission` and
  `currentPermission`; `guarded` is gone.
- Help of `isolated` (`en.json`, `pt.json`, `texts.md`), the table in the README, `AGENTS.md` of the plugin, `plan.md` and
  `checks.md` in the criteria and checks named by the prompt.

## A mode that changes: which way and why

- Between messages: the process ends and a new one resumes the session, as for the model. The mode is part of the signature.
  `bypassPermissions` needs `allowDangerouslySkipPermissions` at the start, so a living program cannot be switched to it.
- While a message is answered: the hook reads the mode before each tool. When it got narrower, it calls
  `setPermissionMode` with the narrower one, answers `ask`, and the process ends after that answer. `setPermissionMode` alone
  would not tell the harness to ask; ending the process would cut the answer. A mode that got wider does not widen the program.

## `auto` where it is not offered

- Types of the SDK 0.3.321: `Options.permissionMode` says the program is in `'default'` "where auto mode is unavailable", and
  that in `'auto'` a call is prompted "through `canUseTool` when it cannot decide"; `ModelInfo.supportsAutoMode` and the setting
  `disableAutoMode` are the two ways it is missing.
- Documentation (https://code.claude.com/docs/en/permission-modes): "When the flag, a settings file, or the built-in default
  selects `auto` but auto mode isn't available to the session, Claude Code starts the session in Manual instead", for a model
  that does not support it, an organisation that turned it off, or the server turning it off.
- Not run with the real program.

## Baseline (before any change, `c69b322f`)

`plugins/providers`, `tests/unit/cli`: `Test Suites: 9 passed, 9 total`, `Tests: 103 passed, 103 total`. The server group was not
run before the change; track I left it at 30 of 30.

## Proofs

The new tests were red first: `Tests: 5 failed, 26 passed, 31 total`, and `gate.test.ts` did not load (`permission` missing).

Run cli (`env -u CLAUDE_CONFIG_DIR NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli`): `Test Suites: 9 passed,
9 total`, `Tests: 108 passed, 108 total`.

```
✓ C22 asks for a write outside the workspace
✓ C22 asks for a write outside the workspace: the mode of each preset
✓ C23 asks for every command
✓ C24 denies when nobody can answer
✓ C25 asks for a tool that is not known to only read
✓ C26 never writes the data of the harness
✓ C68 asks for every write in read-only
✓ C70 full access never asks
✓ C70 full access never asks: narrowed while a write is being checked
✓ C27 isolated takes nothing from Claude Code
✓ C28 not isolated uses the settings of Claude Code
✓ C28 not isolated uses the settings of Claude Code: the program mode of each mode of the chat
✓ C39 uses the new choice in the next message
✓ C39 uses the new choice in the next message: the program mode of each mode, kept
✓ C39 uses the new choice in the next message: a mode that gets narrower while answering
```

Run server (three builds under the lock, then `jest tests/integration/server/cli-provider`): the whole group gave `Tests: 1
failed, 30 passed, 31 total`; the failure was the new test, which asked for a mode wider than its server default (`401`).
After fixing the test, its suite (`cli-provider.turn`): `Tests: 3 passed, 3 total`.

```
✓ C28 not isolated uses the settings of Claude Code: the mode of the chat reaches the program (3059 ms)
```

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit`, typecheck of the plugin | clean |
| `npx eslint` on `src/cli/backend`, `tests/unit/cli`, the server test | no issues |
| `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts'` | `Test Files 5 passed (5)`, `Tests 64 passed (64)` |
| `structure/providers-ownership`, `structure/import-boundaries`, `core/tools/fs-sandbox` | `Tests: 16 passed` |
| `validate_plan.py`, `validate_checks.py` | 0 errors (8 warnings about the diagram of `Shape`, not touched) |

## For the owner: what the table leaves open

- A command is not held back from the data folder. Criterion 54 is enforced on the file tools only. In "Accept edits" the
  program runs `mkdir`, `touch`, `rm`, `rmdir`, `mv`, `cp` and `sed` inside the workspace by itself; in "Auto-approve" its
  classifier decides; in "Bypass permissions" every command runs. Before, every command asked in the confined modes.
- With `isolated` off, a `PermissionRequest` hook of the person's Claude Code settings runs beside `canUseTool` and whichever
  answers first wins (documentation of hooks). It can approve a tool in "Use agent permissions". Allow rules cannot.

## Deviations and decisions

- DECISION FLAGGED FOR REVIEW: `read-only` asks about every tool also with `isolated` off vs "as today" to the letter - today the
  allow rules of the person would run a write there, which made it wider than `ask`.
- DECISION FLAGGED FOR REVIEW: a preset nobody chose (a default of the deployment) is `ask`, except the workspace edits of the
  web surface vs following the preset - binding decision 15: such a default never skips a question. It needs `effective` and
  `humanWidening`, besides `apply` and `resolve`.
- DECISION FLAGGED FOR REVIEW: a preset that is none of the five takes the narrowest mode that fits (full sandbox with approval
  `ask`, or confined sandbox with approval `never`, give `ask`) vs guessing a wider one.
- DECISION FLAGGED FOR REVIEW: in `edits` and `auto` the harness no longer asks by itself about `.claude`, `.mcp.json` or a
  link that leads outside: the program's protected paths and link check decide vs keeping the hook asking - the table gives
  those modes to the program. With `isolated` off, a next message loads what was written there.
- DECISION FLAGGED FOR REVIEW: a relative, `~` or `..` write path is denied in full access too vs passing as before - a path of
  that kind could reach the data folder unseen.
- DECISION FLAGGED FOR REVIEW: the test of C39 changed: a new approval mode now takes a new process. The text of the check
  still holds.
- The doc prompts of `skt-code-documenter` were not read; the comments follow the neighbouring files.

## Not proven

With the real program: that the `ask` of the hook beats an allow rule in `default`; that it prompts in `bypassPermissions` after
a narrowing; the fall back of `auto`; `bypassPermissions` when the server runs as root. Windows and macOS were not run.

Walk, not run: the owner walks it (no check asks for it; it adds to C41):

1. "Use agent permissions", `isolated` off, with `Bash(ls *)` allowed in Claude Code: ask for `ls`. An approval must appear.
2. Same mode: ask for a new file inside the workspace. An approval must appear.
3. "Accept edits": the same file is written without asking; a file outside the workspace asks.
4. "Auto-approve": send a message; it runs, or asks where the account has no `auto`.
5. "Bypass permissions": nothing asks. Change to "Use agent permissions" during a long answer: the next tool asks.

Step 7 of the walk of C41 in `REPORT-I.md` changes: choosing full access now takes a new process, which resumes.

## For other tracks

- `PARITY.md`: "its gate is inverted" becomes "the program runs in the permission mode of the chat
  (`plugins/providers/src/cli/backend/permission.ts`); the harness decides each tool in `ask` and `read-only`, and always
  refuses a file write to its data folder".
- `guide.md`, "The gate" and "Live process" ("the approval mode needs nothing"), describes the gate of track G.
- Core: `assertSandboxWrite`, exported by `@decaf-ts/harness/llm`, is no longer used by the plugin.

## Documented symbols

`CliPermission`, `CliPresetRule`, `cliPermission`, `isNarrower`, `createCliGate`, `CliGate` (`permission`), `CliToolCall.access`,
`CliRequest.permission` and `currentPermission`, `ClaudeProcess`, `CliConversations`, `fakePermissions` (test).

## Tokens

Not available: the harness exposes none to this run.

STATUS: DONE
