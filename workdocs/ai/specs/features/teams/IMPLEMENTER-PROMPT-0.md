# Implementer, slice 0: does the installed program call our tools (spike)

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** None: start from the tip of the branch you were given.

**Goal.** One answer in writing: an agent that runs in the program `claude` of this computer can call a tool of the harness given in the same process, in both modes of its settings, or it cannot and why. No product code changes.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `plugins/providers/src/cli/backend/claude/live.ts`: `sources()` (the two modes: `config.isolated` and the other), `ClaudeProcess.start` and `canUseTool`.
2. `plugins/providers/src/cli/backend/claude/control.ts`: `claudeSdk()`, how the package is loaded.
3. `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`: `createSdkMcpServer` (line 730), `tool` (line 11939), `McpSdkServerConfigWithInstance` (line 1507).
4. `node_modules/zod/v4/classic/from-json-schema.d.ts`: `fromJSONSchema`.

## The question

With the options that `sources()` builds, plus `mcpServers: { harness_team: <server made by createSdkMcpServer> }` with one tool `task_probe` (`{ "type": "object", "properties": { "word": { "type": "string" } }, "required": ["word"] }`, which answers `probe:<word>`):

- A. isolated mode: does the program list the tool, and call it when the prompt says "Call the tool task_probe with word=kiwi and repeat what it answers"?
- B. the other mode: the same.
- C. which literal name reaches `canUseTool` and the `PreToolUse` hook?
- D. is `z.fromJSONSchema(schema)` accepted as the source of the shape that `tool()` takes (its `.shape`), or must the shape be written by hand?

## Steps

1. Write one script, `workdocs/ai/specs/features/teams/evidence/spike-cli-tools.mjs`. It imports the two packages, builds the options exactly as `sources()` does for each mode (copy the option names, not the class), sets `allowedTools` to nothing, answers `allow` in `canUseTool` only for a name that ends in `task_probe` and `deny` for every other, and prints one JSON line for each of A, B, C and D.
2. Run it with the program that `which claude` finds. The login of this computer is used; never read or print it. Use the smallest model the account offers. Stop each run after 90 seconds.
3. Write the answers in the report in this exact form:

```
A: yes|no - <what was printed>
B: yes|no - <what was printed>
C: <literal name in canUseTool> ; <literal name in PreToolUse>
D: yes|no - <the call that worked>
PROGRAM: <version of the program> ; SDK: <version>
```

If there is no program, no login or no network, the answer is `NOT RUN - <which one is missing>` for A, B and C, D is answered by a type check alone, and the status is still `STATUS: DONE`: slice 19 says what to do in that case.

## Checks

- `git diff --stat refactoring -- src plugins` prints nothing.
- The report has the five lines.

## Refused

- Changing any file of `src/` or `plugins/`.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-0.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
