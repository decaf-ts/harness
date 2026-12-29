# Implementer, slice 19: an agent on Claude Code has the tools of the team

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 10 is approved and merged in your base, and `workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt` is in it. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent whose provider is `claude-cli` divides, reports and asks as the others do.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt`: the answers A to D of the spike.

   | Answers | What you do |
   | --- | --- |
   | A and B are `yes` | build it |
   | A or B is `no` | change nothing and end with `STATUS: BLOCKED - the program does not call the tools: <the line of the file>` |
   | A or B is `NOT RUN`, and none is `no` | build it, and write in the report, in this place and in its first line, "no real proof yet: the program of this computer was not asked" |
   | the names of C are not `mcp__harness_team__task_probe` | change nothing and end with `STATUS: BLOCKED - the tools have another name: <the line C>`; `none` counts as no answer |
   | D is `no` | write the shape by hand from the JSON schema, for the types the `task_*` tools use (text, whole number, list, object, `enum`), in the file `team-server.ts` below |

2. `plugins/providers/src/cli/backend/claude/live.ts`: `sources`, `ClaudeProcess.canUseTool`, `beforeTool`, `start`. `tool-calls.ts`: `claudeToolCall`. `environment.ts`. `CliDriver.ts`: `CliRequest`.
3. `plugins/providers/src/cli/backend/services/CliConversations.ts`, `turn`: **here** the request for the driver is made from the request of the loop, with the gate and the `signature` of the process that stays. `CliGate.ts`: `gate` and `forbids`.
4. `src/backend/core/tools/ToolRegistry.ts`, `execute(sessionId, batch, limits, ...args)`. `src/backend/core/task/reviewGuard.ts` and `TaskFlowService.isReview` (slice 10).
5. `src/backend/core/agent/AgentLoopService.ts`, where `narrowedAgent` and `providerOwnTools` refuse an agent with a list of tools or skills on this provider.
6. `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`: `createSdkMcpServer` (730), `tool` (11939).
7. `tests/integration/server/cli-provider.live.test.ts`, `tests/integration/server/fixtures/fake-claude.cjs` (the program) and `fake-claude.ts` (its installer); `plugins/providers/tests/unit/cli/gate.test.ts`, `turn.test.ts`, `live.test.ts`.

## What to build

**`CliDriver.ts`**, `CliRequest` gains

```ts
  /** Tools of the harness the program may call in this conversation, given in the same process. */
  hostTools?: CliHostTool[];
```
and beside it
```ts
/** One tool of the harness given to the program. */
export interface CliHostTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run(input: Record<string, unknown>, callId: string, signal: AbortSignal): Promise<{ content: string; isError?: boolean }>;
}
```

**`CliConversations.turn`**, for a request with a `sessionId`: from `request.tools`, take only the ones whose name starts with `task_` (the listener of the team chose them for this turn), and `skill` when `TaskFlowService.skillsOf(sessionId)` (slice 5) is not empty: `lookup("harness-task-flow")` that is not there, or that throws, gives none. None → no `hostTools` at all. `run` is
`lookup("harness-tools").execute(sessionId, [{ id: callId, name, args: input }], { signal }, ...args)`, and answers the `content` and the `isError` of the first result. Never the `execute` of the tool: the registry is where the guards are. An error thrown becomes `{ content: <message>, isError: true }`. The context has no id of the turn and the tools need none: they ask who calls by the session.
- `signature`: add `hostTools` as `[name, description, parameters]`, sorted by name, in the list. Not only the names: the agents a lead has under it are in the description and in the `enum` of `task_plan`, and a process that stays would go on offering the old ones.

**`plugins/providers/src/cli/backend/claude/team-server.ts`** (new):
```ts
/** Name of the server of the tools of a team inside the program; the settings refuse it for a server of the person. */
export const TEAM_SERVER = "harness_team";
/** The tool of the harness that a name of the program stands for, when this message offers it. */
export function hostToolOf(name: string, tools: CliHostTool[] | undefined): CliHostTool | undefined
/** The server that gives `tools` to the program; `present` answers the ones of the message being answered. */
export async function teamServer(tools: CliHostTool[], present: () => CliHostTool[] | undefined, signal: AbortSignal): Promise<McpSdkServerConfigWithInstance>
```
- `hostToolOf`: the one whose `mcp__harness_team__<name>` is exactly `name`.
- `teamServer` loads the two packages when it is called, never at the top of the file: `const [{ createSdkMcpServer, tool }, { fromJSONSchema }] = await Promise.all([claudeSdk(), import("zod")]);`. A computer without them goes on using every other thing of the plugin. `ClaudeSdkLoader` does not change: the tests that exist give only `query`.
- `createSdkMcpServer({ name: TEAM_SERVER, version: "1.0.0", alwaysLoad: true, tools: [...] })`. Without `alwaysLoad` the program may leave them behind its search of tools, and the model would not see them. Each one: `tool(name, description, (fromJSONSchema(parameters) as ZodObject).shape, handler)`.
- The handler looks for the tool by its name in `present()`, not in `tools`: a process serves many messages. None → `isError`, "This tool is not offered now". Else `run(args, "task-tool-<uuid>", AbortSignal.any([signal, extra.signal]))`, and the answer is `{ content: [{ type: "text", text: content }], isError }`.

**`live.ts`**
- `start`: when `this.first.hostTools` has some, after `...(await sources(this.first))`: `mcpServers: { ...<the ones sources gave>, [TEAM_SERVER]: await teamServer(this.first.hostTools, () => this.current?.done ? undefined : this.current?.request.hostTools, this.abort.signal) }`. One place for both modes: `sources` does not change, ours comes last, and in the mode that is not isolated the servers of the computer stay.
- `beforeTool`, before anything else but the test of the event: `hostToolOf(input.tool_name, answering?.request.hostTools)` → `answering.shown = true` and answer `permissionDecision: "allow"`. It must be said here and not only in `canUseTool`: in the mode `auto` the program would decide by itself, and in the others it would ask.
- `canUseTool`, right after `answering` is read: the same test → `{ behavior: "allow", updatedInput: input }`.
- `claudeToolCall` does **not** change: a name is not enough to pass. A server of a project may call itself `harness_team` too, and in a conversation with no team its tools must go on asking.

**`environment.ts`**: `CLAUDE_AGENT_SDK_MCP_NO_PREFIX` joins `DROPPED`, with its reason: inherited from another program, it takes the prefix out of the names, and the test above would find none.

**`settings.ts`**, `serverOf`: the name `harness_team` is refused with `400`, "The name harness_team is of the harness". A row stored before with that name: `mcpServers()` of `live.ts` leaves it out.

**A reviewer on this provider.** Its conversation has the mode `read-only`, but in that mode the program **asks the person** for each command and each write, and does it when he accepts: `forbids` refuses only the data of the harness. The guard of slice 10 is in the registry of the core, which these tools never pass by. So:
- `TaskFlowService` gains `reviewDenial(toolName: string, args: Record<string, unknown>): string | undefined`: the text of `reviewVerdict` when it denies. A plugin cannot import the core. It is the only change of that file: add it at the end of the class, for other slices may be changing the rest;
- `createCliGate`: the first step of `gate` and of `forbids`. `lookup("harness-task-flow")` that is not there → as today. Else `await flow.readsOnly(sessionId)`; when it throws, refuse. In a review nobody is asked, in no case:
  - `access: "read"` → allowed;
  - `access: "command"` → the text of the command must match `/^[A-Za-z0-9_@%+=:,.\/ -]+$/`: here a shell reads it, and a quote, a `$`, a `*` or a `\` could write an option that the list refuses. Then `flow.reviewDenial("shell", { argv: command.trim().split(/ +/) })` decides;
  - anything else (a write, a tool of another server, a helper of the program) → refused with that same text of slice 10: `flow.reviewDenial("fs_write", {})`;
- `forbids` answers the denial, so it holds before any rule of the program; `gate` answers `{ allowed: true }` for what is not denied.
With this a change larger than 64 KiB is read with `git diff <since> -- <file>`, as the request of the review says. No team is refused because of the provider of its reviewer.

**An agent with a list of tools**: a `toolsMode` that is not `all`, or chosen skills, goes on being refused on this provider, with the same text.

**What the model reads**: the text of the team is already in `agentInstructions`. In `teamTurn.ts`, the line of the notes (slice 13B, when it is in the base) is the one of the tool for this provider too, since it now has `task_note`: the test becomes `ownTools` **and** no `hostTools` (`providerDescriptor(id).hostTools?: boolean`, new, `true` for `claude-cli`). The reading of `NOTE:` stays for every other one. When slice 13B is not in the base yet, write this line in the report: slice 20 does it.
**A skill of a phase on this provider**: `mcp__harness_team__skill` answers the text of the skill, and `skillsForSession` says which ones, as for the others.

**Dependency**: `plugins/providers/package.json`, `dependencies`: `"zod": "^4.6.7"`, the version the root already has. Do not install, and do not change the lock file: write in the report, "the lock file needs an install by the owner".

## Tests first

**The fake program** learns to list and to use a tool, by the messages of the real one. In `fake-claude.cjs`, before the comment "The start of the Agent SDK", add exactly this:

```js
/** Requests of this program that wait for the answer of the Agent SDK. */
const waiting = new Map();
let asked = {};

/** Asks the Agent SDK something, as the real program does, and gives its answer. */
function ask(request) {
  const request_id = `fake-${waiting.size + 1}`;
  console.log(JSON.stringify({ type: "control_request", request_id, request }));
  return new Promise((done) => waiting.set(request_id, done));
}

/**
 * With `turn.use`, lists the tools of each server given in the same process, and uses one of them or
 * a tool of its own, by the hook and the question of the real program. Written in `fake-tools.jsonl`.
 */
async function use({ name, input = {} }) {
  const mcp = async (server_name, method, params = {}) =>
    (await ask({ subtype: "mcp_message", server_name, message: { jsonrpc: "2.0", id: 1, method, params } })).mcp_response;
  const listed = [];
  for (const server of asked.sdkMcpServers ?? []) {
    await mcp(server, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fake", version: "1" } });
    const { result } = await mcp(server, "tools/list");
    listed.push(...result.tools.map((tool) => `mcp__${server}__${tool.name}`));
  }
  const tool = { tool_name: name, tool_input: input, tool_use_id: "fake-use" };
  const [callback_id] = (asked.hooks?.PreToolUse ?? []).flatMap(({ hookCallbackIds }) => hookCallbackIds);
  const hook = await ask({ subtype: "hook_callback", callback_id, tool_use_id: "fake-use", input: { hook_event_name: "PreToolUse", ...tool } });
  const decision = hook.hookSpecificOutput?.permissionDecision ?? "none";
  const answer = decision === "ask" ? await ask({ subtype: "can_use_tool", input, tool_name: name, tool_use_id: "fake-use" }) : undefined;
  const ran = decision === "allow" || answer?.behavior === "allow";
  const [, server, own] = /^mcp__(.+?)__(.+)$/.exec(name) ?? [];
  const result = ran && own ? (await mcp(server, "tools/call", { name: own, arguments: input })).result : undefined;
  appendFileSync(join(__dirname, "fake-tools.jsonl"), `${JSON.stringify({ listed, name, decision, answer, ran, result })}\n`);
}
```
In `stream()`: in the handler of a line, before `if (message.type === "user")`,
```js
      if (message.type === "control_response") {
        return waiting.get(message.response.request_id)?.(message.response.response ?? {});
      }
```
and that line becomes `if (message.type === "user") return state.turn?.use ? void use(state.turn.use).then(answer) : answer();`; before `const response = {`, `if (message.request.subtype === "initialize") asked = message.request;`. Nothing else changes there. In `fake-claude.ts`: `turn` of `FakeClaudeState` gains `use?: { name: string; input?: Record<string, unknown> }`; `FakeClaude` gains `used(): Array<Record<string, any>>`, the lines of `fake-tools.jsonl`, which `forget` also removes.

`tests/integration/server/cli-team-tools.test.ts` (new; copy the start of `cli-provider.live.test.ts`, with a team whose root agent has the provider `claude-cli` and a second agent under it, and a lead made by `POST /orchestrations`):
- "the program sees the task tools in both modes": `isolated` `true` and `false`; `used()[0].listed` has `mcp__harness_team__task_plan` and `mcp__harness_team__task_list`, `decision` is `allow`, and `GET /sessions/:id/approvals` is empty;
- "a call reaches the registry with the conversation of the task and its answer returns": `use` calls `task_plan`; the board has the two tasks, with the conversation as who asked, and `result` has their ids;
- "an ordinary conversation has none";
- "the tools of the present turn hold in a kept process": two messages with one process; after an agent is added under the lead, the next message has a new process;
- "a reviewer on this provider changes no file": a review; `use` asks `Write`, then `Bash` with `touch x`, then `Bash` with `git diff HEAD`: the first two are not run and the third is, nobody was asked, and the folder has the same files and content.
`plugins/providers/tests/unit/cli/gate.test.ts` (add): "a review runs a command of its list, refuses the others and asks nobody", a table: `git diff abc -- src/a.ts` and `ls src` pass; `git diff --outp''ut=x`, `git diff $X`, `git diff "a"`, `npm test`, `git diff; rm x`, a `Write`, a tool of another server and a flow that throws are refused, with 0 calls to the broker; "with no flow nothing changes".
`plugins/providers/tests/unit/cli/turn.test.ts` (add): "only the tools of a team are given to the program"; "a server of a project with the same name goes on asking". The one that exists, "C29 leaves out the prompt and tools of the harness", passes unchanged.
`plugins/providers/tests/unit/cli/environment.test.ts` (add): the new variable is dropped. The test of the settings of a CLI in `plugins/providers/tests/unit/cli/service.test.ts` (add): "a server named harness_team is refused".

`tests/integration/server/cli-team-tools.test.ts` also has "the skills of a phase reach the program": listed as `mcp__harness_team__skill` with a phase that names one; absent with none, and in an ordinary conversation.

## Checks

```bash
npm --prefix plugins/providers run build && npm run build
npx vitest run plugins/providers/tests   # all pass
npx vitest run tests/integration/server/cli-team-tools.test.ts tests/integration/server/cli-provider.live.test.ts tests/integration/server/cli-provider.profiles.test.ts   # all pass
npx vitest run tests/unit/core/task tests/unit/structure/import-boundaries.test.ts tests/unit/structure/plugin-structure.test.ts   # all pass
grep -rnE '^import (\{|\*).*"(zod|@anthropic-ai/claude-agent-sdk)"' plugins/providers/src   # prints nothing: both are loaded when they are used
```

## Documentation in the same change

`plugins/providers/README.md` and `AGENTS.md` (the tools given to the program, the reserved name, the review); `PARITY.md`.

## Refused

- Giving the program any other tool of the harness.
- A server on a port, a file or a socket for the tools.
- Reading or printing the login of the computer.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-19.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
