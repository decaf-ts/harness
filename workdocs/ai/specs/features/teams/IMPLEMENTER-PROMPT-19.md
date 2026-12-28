# Implementer, slice 19: an agent on Claude Code has the tools of the team

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 10 is approved and merged in your base, and `workdocs/ai/reports/REPORT-teams-0.md` is in it. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent whose provider is `claude-cli` divides, reports and asks as the others do.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/reports/REPORT-teams-0.md`: the answers A to D of the spike. **A or B is `no`: do nothing and end with `STATUS: BLOCKED - the program does not call the tools: <what the report says>`.** They are `NOT RUN`: build it, and say in the report that no real program proved it.
2. `plugins/providers/src/cli/backend/claude/live.ts`: `sources` (128), `canUseTool` (420), `beforeTool` (449), `start` (482). `tool-calls.ts`: `READ_TOOLS` (8), `claudeToolCall` (38). `CliDriver.ts`: `CliRequest` (62).
3. `plugins/providers/src/cli/backend/CliLlmService.ts`: where the request for the driver is made from the request of the loop. `services/CliConversations.ts`: `signature` (229) and `kept`.
4. `src/backend/core/agent/AgentLoopService.ts`, 975 to 1003: an agent with a list of tools or skills of its own is refused on this provider.
5. `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`: `createSdkMcpServer` (730), `tool` (11939).
6. `tests/integration/server/cli-provider.live.test.ts` and `fixtures/fake-claude.ts`.

## What to build

**`CliRequest`** gains

```ts
  /** Tools of the harness the program may call in this conversation, given in the same process. */
  hostTools?: CliHostTool[];
export interface CliHostTool {
  name: string; description: string; parameters: Record<string, unknown>;
  run(input: Record<string, unknown>, callId: string, signal: AbortSignal): Promise<{ content: string; isError?: boolean }>;
}
```

**`CliLlmService`**: from `request.tools` of the loop, take only the ones whose name starts with `task_` (the listener of the team already chose them for this turn). `run` executes the tool by the registry of the core, the way the service reaches other core services (its `lookup`), with the context a call of the loop has: session, turn, call id, signal. It passes by `ToolRegistry.execute`, never by the `execute` of the tool, so the guards hold.

**`live.ts`**: with `hostTools`, in **both** branches of `sources`, add to `mcpServers` the key `harness_team`: `createSdkMcpServer({ name: "harness_team", version: "1.0.0", tools: [...] })`, each made with `tool(name, description, shape, handler)`. The shape comes from `z.fromJSONSchema(parameters)` as answer D says. In the branch that is not isolated the servers of the computer stay. `strictMcpConfig` stays as it is.
A kept process serves many turns: the handler uses the `hostTools` of the turn that is being answered (`this.current?.request.hostTools`), not those of the start.

**The person is not asked.** In `claudeToolCall`, a name `mcp__harness_team__task_...` is `access: "read"`: it changes no file of the person, and the program itself decides who may use it. Check that no mode refuses a reading, `read-only` included. A server of the person with the same name `harness_team` is refused in the settings with `400`: add the name to the check of the names in `settings.ts`.

**`signature`** of the kept process: add the names of the `hostTools`, sorted.

**Order of what the model sees**: the text of the team already goes in `agentInstructions`. Add nothing.

**The refusal of an agent with a list of tools**: `toolsMode` that is not `all` goes on being refused, with the same text. For a **review** (`role: "review"`) on this provider: the conversation is in the mode `read-only`, the guard of slice 10 does not see the tools of the program, and the mode of the harness (`forbids`) refuses the writing ones. Prove it with a test; if a command that writes passes, refuse a reviewer on this provider in `AgentHierarchyService` with `400` "A reviewer needs a provider whose tools the harness runs", and flag it.

**Dependency**: `zod` is imported by `plugins/providers`. If it is not in its `package.json`, add it to `dependencies` with the version that is already installed in the root (`node -p "require('zod/package.json').version"`), and write in the report that the lock file needs an install by the owner. Do not install.

## Tests first

`tests/integration/server/cli-team-tools.test.ts` (new; copy the start of `cli-provider.live.test.ts`; the fake program must learn to list and call a tool of a server given in the same process: extend `fixtures/fake-claude.ts` with one more command, without changing the ones it has): "the program sees the task tools in both modes"; "a call reaches the registry with the conversation of the task and its answer returns"; "an ordinary conversation has none"; "the person is not asked"; "the tools of the present turn hold in a kept process"; "a reviewer on this provider changes no file".
Unit, beside the tests of the providers that exist (`grep -rln "claudeToolCall" tests`): "a tool of the team is a reading"; "a server named harness_team is refused in the settings".

## Checks

```bash
npm --prefix plugins/providers run build && npm run build
npx vitest run tests/integration/server/cli-team-tools.test.ts tests/integration/server/cli-provider.live.test.ts   # all pass
npx vitest run $(grep -rlE "claude/|CliConversations|CliLlmService" tests --include=*.test.ts | grep -v "cli-provider.live\|cli-team-tools" | tr '\n' ' ')   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts   # passes
```

## Documentation in the same change

`plugins/providers/README.md` and `AGENTS.md` (the tools given to the program, the reserved name); `PARITY.md`.

## Refused

- Giving the program any other tool of the harness.
- A server on a port, a file or a socket for the tools.
- Reading or printing the login of the computer.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-19.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
