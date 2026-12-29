# Implementer, slice 1: the main conversation of an agent, in the server

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** The last slice of the spec `usage-budgets` (8) is approved and merged in your base, and so is everything before it: slice 20 of Teams, `pull-request-follow`, `workspace-checks-screen` and `projects-page`. In the code: `Session.orchestration` and `Session.taskId` in `src/shared/session/models.ts`; `orchestrations` in `SessionListPage`, `src/shared/session/page.ts`; `TaskFlowService.consult`; `BudgetWatch` in `src/backend/server/services`. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person has one conversation with each agent in each workspace. The server finds it or makes it, says what every agent does now, and tells the pages when that changes. No screen is made here.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: "Shape", doors 1 and 7, criteria 1 to 10.
2. `src/backend/server/services/SessionsApiService.ts`: `createOrchestration` (Teams, slice 5; it is the example of the whole flow), `create` (391), `attachToWorkspace` (301), `sendMessage` (1035).
3. `src/backend/core/session/SessionLogService.ts`: `CreateSessionInput` (117), `UpdateSessionInput` (157), `writeSession` (630), `persistSession`, `copyFork` (1308).
4. `src/backend/core/studio/AgentProfileService.ts`: `runtimeForRun` (after 1430), `remove` (1130), `onChange` (503).
5. `src/shared/session/page.ts`, and in `SessionsApiService.ts` `listPage` and `listedCondition`, as slice 7 of Teams left them: the orchestrations are given apart, and this slice does the same for one more group.
6. `src/backend/server/controllers/orchestrations.controller.ts` (Teams, slice 5), `src/backend/server/updates/BoardSource.ts`, `src/shared/updates.ts`.

## Part 1: the mark (door 1)

**`src/shared/session/models.ts`**, class `Session`, after `orchestration`:

```ts
  /** The one conversation of its agent with the person in this workspace. */
  @prop()
  agentMain?: boolean;
```
`CreateSessionInput` and `persistSession` carry it. `copyFork` copies it only when `input.origin` is `rewind`, on the same line that does it for `orchestration`. The comment of `agentRevision` becomes: "Agent revision this conversation runs on: a published one, or, below zero, the content an agent never published had. Fixed for a run; a main conversation takes the present one at each message of the person. Absent means the draft."
`UpdateSessionInput` gains `agentRevision?: number`, and `writeSession` writes it as it writes `model`.

**The paged list gives them apart**, exactly as slice 7 of Teams does with the orchestrations, or the conversation of last week would be in no section and would count among the ordinary ones:
- `SessionListPage` gains `readonly agents: (Row & { readonly lineage: SessionLineage })[]`: "Main conversations of agents, with page 1 only and never in `rows` nor in `total`. A pinned one is only in `pinned`; a search gives them in `rows`."
- `listPage`: with no search, the sessions that `listed` takes and that have `agentMain` (`rows.attr("agentMain").eq(true)`), without the pinned ones, are read apart, the newest first; their ids go with the pinned ones and the orchestrations in `this.without(listed, "sessionId", ...)`. They are answered only with page 1; on another page the list is empty.
- An archived one is in none of them: `listed` already leaves it out, and the archived list of the settings has it.

## Part 2: open it

**`SessionsApiService.openAgentConversation(input: { agentId: string; workspaceId: string }, approve: () => Promise<unknown>, ...args): Promise<Session>`**

- One at a time for the key `<agentId>|<workspaceId>`: a private `Map<string, Promise<unknown>>`, as `queues` of the same class; the entry leaves the map when it is the last one.
- Both fields are texts of 1 to 200 characters, else `HarnessError` `400`, name `ValidationError`, with the name of the field. The workspace: `resolveContext({ workspaceId })` (`404`). The agent: `AgentProfileService.getStored(agentId)` (`404`).
- Look for it: `sessions.listSessions()`, the rows with `agentMain`, this `agentProfileId` and this `workspaceId`. Leave out the ones whose `status` is `archived`: only a rewind writes that, on the conversation it left behind. Of the others, `WorkspaceRegistry.isSessionArchived(sessionId)` says which are archived: the person and the age write only the registry, and `status` stays `active`. Among the ones that are not archived, the newest by `createdAt` is the answer. Else, among the archived ones, the newest: `WorkspaceRegistry.unarchiveSession(sessionId)`, and answer the row read again.
- None: `runtime = await profiles.runtimeForRun(agentId)`; `permissions.approveAgentStart(runtime.approvalMode, approve)`; then `sessions.createSession({ title: runtime.name, workspaceId, agentProfileId: agentId, agentRevision: runtime.revision, provider: runtime.route.provider || undefined, model: runtime.route.model, agentMain: true, status: "active" })` and `attachToWorkspace`. The check comes before the creation, so a refusal makes nothing.

**`sendMessage`**, for a session with `agentMain`, after `const session = ...` and before anything is queued: `runtime = await profiles.runtimeForRun(session.agentProfileId)`. When `runtime.revision` is not `session.agentRevision`: `sessions.updateSession(sessionId, { agentRevision: runtime.revision, provider: runtime.route.provider || "", model: runtime.route.model ?? "" })`. When the agent does not exist any more, do nothing here: the turn itself fails with the error of `runtimeOfSession`, and the conversation shows it. The approval mode is never touched: `PermissionPresetService.startAgent` leaves a selection that is there.

## Part 3: what every agent does now (door 7)

**`src/shared/agents/types.ts`**:

```ts
/** What an agent does now in one workspace. */
export type AgentActivity = "works" | "waits" | "rests";
/** One agent, seen from one workspace. */
export interface AgentConversationRow {
  agentId: string;
  callName: string;
  name: string;
  role?: string;
  state: AgentActivity;
  /** Title of the task, or name of the other agent, it is busy with. */
  on?: string;
  /** Its main conversation in this workspace, when there is one that is not archived. */
  sessionId?: string;
}
```
exported by `src/shared/agents/index.ts`.

**`SessionsApiService.agentConversations(workspaceId, ...args): Promise<AgentConversationRow[]>`**: `400` with no `workspaceId`, `404` for an unknown one. One call of each: `profiles.list()`, `sessions.listSessions()`, `TaskService.list({ workspaceId })` with the filter `kinds` that Teams made (slice 18) set to every value of `TASK_KINDS` but `list`. Sorted by `name` with `localeCompare`, then by `agentId`. The state is a pure function in the new file `src/backend/core/task/agentActivity.ts`:

```ts
/** `running`: the main conversation has a turn now. `asked`: it waits for a talk, a question or an approval. */
export function agentActivity(agentId: string, tasks: readonly TaskView[], main: { running: boolean; asked: boolean }): { state: AgentActivity; on?: string }
```
It is the rule of the view Team (Teams, slice 16, `agentStates`), for the server. In this order: `main.running` → `works`; a task of this agent `in_progress` with `lastActivityAt`, or a task in `in_review` with `waiting.on` `reviewer` and `waiting.who` this agent → `works`, `on` its title; `main.asked`, or a task of this agent in `in_review` or `blocked`, or `in_progress` with no `lastActivityAt` → `waits`, `on` the title when it is a task; else `rests`. Of several in one state, the one changed last. A `holder` is no sign: the program takes it too, for the folder and for the checks. `lastActivityAt` is not stored: the flow answers it, from memory, only while a run is active (Teams, slice 13); fill it here with the function the controller of the board fills it with (`grep -rn lastActivityAt src/backend/server src/backend/core/task`), once for the whole list. `running` is `sessions.isTurnRunning(sessionId)`. `asked` is true when a task of the list has `requesterSessionId` equal to the main conversation and is not `done` nor `cancelled`, or `InteractionService.answerable(sessionId)` is not empty.

**`src/shared/updates.ts`**, after `BOARD_UPDATES`: `/** Update item of the agents of a workspace; the item is the workspace id. */ export const AGENT_CONVERSATION_UPDATES = "AgentConversations";`

**`src/backend/server/updates/AgentConversationSource.ts`** (new), the shape of `BoardSource`: `check(id)` resolves the workspace, else `404`. `open(_id, changed)` calls `changed()` at each of: `TaskService.onChange`; `AgentProfileService.onChange`; `SESSION_LIVE_CHANNEL` of the bus for a session with `agentMain` (read the row from `sessions`; another session tells nothing); `sessions.onSessionDeleted`. Join the calls of one tick into one: a `queueMicrotask` flag. Register it in `bootstrap.ts` beside `BoardSource`, and undo it there.

## Part 4: the routes

**`src/backend/server/controllers/agent-conversations.controller.ts`** (new), a copy of the shape of `orchestrations.controller.ts`, added to `harnessControllers` beside it:
- `@Get()` with `@Query("workspaceId")`;
- `@Post()` with `{ agentId, workspaceId }` and `personCheck(headers)`; a limited device gets `403`, by the same test as `POST /orchestrations`.
`src/shared/remote/device-routes.ts`: `r("GET", "/agent-conversations", "read the agents of a workspace")`. The other one is not added. `DEVICE_UPDATE_SOURCES`, in the same file, gains `"AgentConversations"`: without it `deviceMayObserveTopic` drops the subscription with no error, and the device reads the list and is never told that it changed.

## Part 5: an agent with open work is not deleted

`AgentProfileService` gains `useOpenWork(read: (agentId: string) => Promise<string[]>): () => void` (one at a time, the last wins, the disposer puts back none). `remove`, after the test of the teams: titles answered → `AgentProfileConflictError` `Agent "<id>" has open work: <titles>`. `TaskFlowService.initialize` gives it: the titles of the tasks of that agent that are not `done` nor `cancelled`, of every kind; undone with the others.

## Tests first

`tests/integration/server/agent-conversations.test.ts` (new; copy the start of `tests/integration/server/agent-call.test.ts`: a real server, a mock model):
"two openings at once make one conversation" (and another workspace makes another); "the next message runs on the agent as it is now and keeps the mode"; "the turn that runs ends with the agent it began"; "a wide agent asks the credential and makes nothing"; "archived comes back, deleted gives another" (archived by `POST /workspaces/sessions/:sessionId/archive`, the door of the person; with a rewind and a fork; and with the child of a rewind deleted, where the one left behind does not come back); "refuses what does not exist"; "an agent with open work is not deleted" (then ended, deleted, and a message ends as a failed turn); "three hundred agents take one reading of each" (spies on `list` and `listSessions`); "a page that follows the workspace is told"; "a limited device reads and does not open" (it also follows the update item and receives one notice when the state of an agent changes; sign a device in as `tests/integration/server/orchestration-lead.test.ts` does); "a cut turn is continued as any conversation" (as `tests/integration/server/session-auto-resume-plugin.test.ts`); "every route asks who calls" (`401`).
`tests/unit/core/task/agent-activity.test.ts` (new): a table with each line of the rule, two at once, and "a holder with no run is not work".
`tests/integration/server/session-pages.test.ts` (add): "a main conversation older than the first page is in its own list" (30 newer conversations: it is in `agents` of page 1; neither `rows` nor `total` of any page has it; page 2 has an empty `agents`; pinned, only in `pinned`; a search finds it; archived, in none).
`tests/integration/server/fs-roundtrip.test.ts` (add): "the mark of a main conversation comes back from the files".

## Checks

```bash
npm run build
npx vitest run tests/integration/server/agent-conversations.test.ts tests/integration/server/session-pages.test.ts tests/unit/core/task/agent-activity.test.ts tests/integration/server/fs-roundtrip.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/server/agents-plugin.test.ts   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/session-owners.test.ts   # all pass
grep -rn "setInterval" src/backend/server/updates/AgentConversationSource.ts src/backend/core/task   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`session/`, `studio/`); doors 1 and 7 to `workdocs/ai/specs/STATE.md`; `PARITY.md`.

## Refused

- Taking `agentProfileId` in `POST /sessions`: an agent is opened by its own route.
- An id of session made from the agent and the workspace.
- Any screen.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on. This slice touches the path of the first one: run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
