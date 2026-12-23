# Report of track I: the live conversation

Closed: C33, C34, C35, C37, C38, C39, C40, the live half of C66, and through a real turn C46, C47, C48, C49 (`DELETE` while a
message is answered), C50 and C72. The three notes of REVIEW-F. C41 is not run: the owner walks it. Nothing is half done.

Commits: `59b3ca62` (code and the tests it changed), `a7a173b1` (tests of the live conversation), `e68d263f` (plugin texts), and
the one of this report.

## Baseline (before any change)

- `npx jest tests/unit/cli` in the plugin: `Test Suites: 8 passed, 8 total`, `Tests: 87 passed, 87 total`.
- Server group (`cli-provider.*`), without `CLAUDE_CONFIG_DIR`, after the three builds: `Test Suites: 4 passed`, `Tests: 22 passed, 22 total`.

## What changed (`plugins/providers/src/cli/backend`)

- `claude/live.ts` (new): `ClaudeProcess`, one program with an open input, and `claudeOpen`. It has the only copy of the options,
  the gate hooks and the reading of the answer; `claude/turn.ts` is now that process used for one message.
- `claude/hidden.ts` (new): the redaction, shared with `claude/control.ts`.
- `claude/usage.ts`: `claudeQuota`, so that a running process answers the quota too.
- `CliDriver.ts`: `CliConversation` has `gone` and `usage`.
- `services/CliConversations.ts`: the processes that stay (5 at most, 10 idle minutes), the replacement by `turn`, the end at
  archive, CLI off, plugin off, server stop and removal of the profile.
- `services/CliProfiles.ts`: `remove` ends the processes of the profile first.
- `services/CliQuota.ts`: asks a running conversation of the profile first; starts nothing while the CLI is off; logs why the
  program gave no quota.
- `services/CliModels.ts`: the fetch is `409` while the CLI is off.
- `CliService.ts`: a saved default is read again when a CLI is turned on; `journal`.
- Tests: `tests/unit/cli/live.test.ts` and `tests/integration/server/cli-provider.live.test.ts` (new); the fake program has `stall`.
- `README.md` and `AGENTS.md` of the plugin, with the texts of tracks F, G and H.

## Proofs

Run cli (`npx jest tests/unit/cli/live --verbose`):

```
✓ C34 falls back to one process for the message (207 ms)
✓ C35 never repeats after output (191 ms)
✓ C37 ends an idle process and resumes (134 ms)
✓ C39 uses the new choice in the next message (408 ms)
✓ C40 keeps five processes at most (627 ms)
✓ C66 two calls at once start one process (80 ms)
✓ C46 refuses a repeated login (159 ms)
✓ C47 a conversation keeps its profile (300 ms)
✓ C48 never runs on another login (165 ms)
✓ C72 moves the conversation of a removed profile (320 ms)
✓ C67 logs the life of a process without its content: the fallback (66 ms)
✓ does not replace a process that stays when the way is live, except to rebuild a lost session (208 ms)
✓ asks the quota through the process of a conversation (103 ms)
Tests:       13 passed, 13 total
```

`tests/unit/cli`, whole: `Test Suites: 9 passed, 9 total`, `Tests: 103 passed, 103 total`.

Run server (the three builds under the lock, without `CLAUDE_CONFIG_DIR`):

```
✓ C33 answers two messages with one process (3868 ms)
✓ C38 ends the process with its owner: the archive (4318 ms)
✓ C38 ends the process with its owner: the CLI turned off (3660 ms)
✓ C38 ends the process with its owner: the plugin turned off (3400 ms)
✓ C38 ends the process with its owner: the server stopped (3402 ms)
✓ C49 removes a profile that is free: not one that is answering (4035 ms)
✓ C50 keeps a login token in the encrypted store: the program of a conversation gets it (3759 ms)
Test Suites: 6 passed, 6 total
Tests:       30 passed, 30 total
```

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit`, typecheck of the plugin | clean |
| `npx eslint` on the files of this track | clean |
| `tests/unit/structure/providers-ownership.test.ts` | `Tests: 2 passed` |

`npx eslint plugins/providers/src/cli` reports one unused import in `src/cli/ui/services/cli.service.ts`, an uncommitted file of
track J. No full suite, no browser, no real `claude`. Windows and macOS were not run.

## C41, not run: the owner walks it

With the login of the owner, `isolated` on, way `auto`, and a conversation in a workspace with a `claude-cli` model:

| Step | Do | Proves |
| --- | --- | --- |
| 1 | Send a message. Run `pgrep -af -- --include-partial-messages` and note the process. | The program starts with an open input. |
| 2 | Send a second one. Run the command again: same process, and the answer starts sooner. | C41: the real program holds one process for two messages. |
| 3 | Ask it to create a file outside the workspace: an approval must appear. | C41: the `ask` of the hook reaches the harness in a kept process. |
| 4 | Ask for a plain `ls`: an approval must appear. | A read-only command of the program does not skip the gate (track G). |
| 5 | Open `GET /cli/claude/usage?refresh=1`. | A kept process answers the quota request. |
| 6 | Choose another model and ask what you said first: new process, and it remembers. | The session resumes in a new process (AC 33). |
| 7 | Choose the full approval mode and repeat step 3: no question, same process. | The mode is read at each tool. |
| 8 | Stop a long answer: the process is gone within 10 s, and the next message remembers. | AC 27 with the real program. |
| 9 | Archive the conversation: no process is left. | AC 32. |
| 10 | With `isolated` off and a second profile, send a message: it uses the account of the profile. | Track G: no login of the computer is used. |

If step 2 fails (a new process each time, or no answer), tell before anything else is changed: the other way is ACP (`guide.md`).

## Deviations and decisions

- DECISION FLAGGED FOR REVIEW: a new model, level or setting ends the process and opens one that resumes vs `setModel` and
  `applyFlagSettings` on the living one - one rule for everything the process was started with, and it does not depend on how
  the real program applies a level in flight. The message after a change starts slower.
- DECISION FLAGGED FOR REVIEW: way `live` does not replace a failed process by `turn`, except to rebuild a session it was resuming
  vs replacing it as `auto` does - criterion 29 does not name the way, and `texts.md` gives the replacement to "Automatic" only.
  Without the exception a lost session would fail for ever.
- DECISION FLAGGED FOR REVIEW: the archive is heard on `workspace/session-archived` vs `workspace/session-stop` (guide) - the
  second one is only dispatched for an archive with `stopActivity`.
- DECISION FLAGGED FOR REVIEW: `CliConversations` takes the event bus by name and registers with its first process vs `ctx.bus` in
  `cli/backend/index.ts`, which is outside the list.
- DECISION FLAGGED FOR REVIEW: `CliDriver.ts`, outside the list, has `gone` and `usage` in `CliConversation` vs a second contract -
  a dead process must be replaced, and the quota asked through a living one.
- DECISION FLAGGED FOR REVIEW: a tool asked after its message ended is decided by the gate of that message vs refused - the tests of
  track G call the hooks after the answer, and the gate asks the person for anything but a read.
- DECISION FLAGGED FOR REVIEW: a message that waited for another of the same conversation takes its process without comparing
  what it has of the conversation vs a new process - it cannot have the answer it waited for.
- DECISION FLAGGED FOR REVIEW: a kept process keeps the `CLAUDE.md` and the settings of the computer it read at its start vs
  reading them at each message.
- DECISION FLAGGED FOR REVIEW: the quota of an off CLI is `stale` or `unavailable` (200) also when signed out, and `409` still for
  a program that is not installed vs `409` for both - to know that it is signed out a process has to start. C13 and C62 of
  `cli-provider.models.test.ts` turn the CLI on first.
- DECISION FLAGGED FOR REVIEW: `cli-provider.models.test.ts` and `cli-provider.turn.test.ts`, outside the list, changed (the second
  one sets way `turn`) vs leaving them red.
- A profile signed in again with another account while a process of it is kept: that process may go on with the earlier login
  until it ends (10 idle minutes). A signed-out profile is still refused at each message.

## For other tracks

- Screen (J): while a CLI is off, `POST /cli/:id/models` is `409`, so the fetch button should be off with it; the quota answers
  `stale`.
- Root `AGENTS.md`, module map, line of `providers/` (from track E): add "and the CLIs installed on this computer (`src/cli`, `/cli`
  routes)".
- `PARITY.md` (from tracks E and G, and this one): "The CLI providers of the owner's DSH (`providers/cli/`) are ported to
  `plugins/providers/src/cli`, reorganised around one contract (`CliDriver`) and one entry (`CliService`); today only Claude Code.
  The turn (`drivers/claude-sdk.ts`, `prompt.ts`) is ported; its gate is inverted: the tools that only read are listed and the
  rest asks. Added: a process kept open for each conversation. Not ported: the copy of the login of the computer, the session
  registry in the settings (a table replaces it). Core: `LlmRoutingService` stops at an error marked `noFallback`."

## Documented symbols

`ClaudeProcess` (`gone`, `send`, `answer`, `usage`, `close`), `claudeOpen`, `claudeQuery`, `ClaudeSdkLoader`, `ClaudeQuery`,
`ClaudeFailure`, `hidden`, `claudeQuota`, `ClaudeDriver` constructor, `CliConversation`, `CliDriver.open`, `CliConversations`
(class, `end`, `closeProfile`, `quota`), `CliProfiles.remove`, `CliQuota` (class, `read`), `CliModels` (`fetch`,
`restoreDefault`), `CliService` (`update`, `journal`). The comments follow the neighbouring files; the documentation prompt files
of `skt-code-documenter` were not read.

## Tokens

Not available: the harness exposes none to this run.

STATUS: DONE
