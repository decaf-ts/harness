# Implementer, slice 5: the tool, and whom an agent may ask

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 of this spec is approved and merged in your base, and slices 12 and 19 of Teams are in it (`src/backend/core/task/talk.ts` exists). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent asks another by itself with `task_talk`, from its main conversation, from the one of a lead, from a task of a team or from a talk. The program says whom it may ask, and never lets work go back to one that waits for it.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: door 5, criteria 35 to 40.
2. `src/backend/core/task/talk.ts` (`mayTalk`), `teamTurn.ts`, `TaskFlowService.talk` and `below`; `src/backend/core/tools/builtin/task.tools.ts` (how a definition is copied with the `enum` of names).
3. `src/backend/core/hierarchy/AgentHierarchyService.ts`: `list` (270), `rulesOf` (1013); `types.ts`, `TeamRules` (250).
4. `src/backend/core/studio/AgentCallService.ts`, `invoke` (after 245): the mark of an agent named by the person.
5. `src/shared/agents/call-name.ts`; `plugins/providers/src/cli/backend/CliLlmService.ts`, where Teams takes the tools that begin with `task_`.

## Part 1: whom (one function)

**`src/backend/core/task/talk.ts`**, beside `mayTalk`, pure:

```ts
export interface TalkReachInput {
  /** Agent that asks. */
  agentId: string;
  /** Setting of the agents. */
  talk: "under" | "team" | "any";
  /** Every agent of the library, in the order of the list; read only when `talk` is `any`. */
  all: readonly string[];
  /** Rules of each team where the agent has a place; for a task of a team, only that team. */
  teams: readonly TeamRules[];
  /** Agents the person named in his last message of this conversation. */
  named: readonly string[];
  /** Agents that wait, at any distance, for the answer of this one. */
  waiting: readonly string[];
}
/** Ids of the agents it may ask, in the order of the teams and of their trees, the named ones first; each once. */
export function talkReach(input: TalkReachInput): string[]
```
`under` → `rules.under(agentId)` of each team; `team` → `rules.members()` of each; `any` → the members of each, and then every other of `all`, also for an agent of no team and on a task of a team. Then the `named` ones. Then without `agentId` and without `waiting`. For the question of a task, `mayTalk` (Teams, slice 12) takes `any` as `team`: such a question wakes only an agent that works on the same request, so there is nobody else to wake. `task_answer` is offered with `any` where it is with `team`.

**`TaskFlowService.talkReachOf(sessionId, options, ...args): Promise<string[]>`** gathers the input:
- the agent is `agentProfileId` of the session; none → `[]`;
- a session with a task of a team, or with `orchestration` → that team only. Else every team of `hierarchies.list()` whose `rulesOf(id).members()` has the agent. A team that is gone or cannot be read is left out with `log.warn`;
- `named`, only for a main conversation and for a lead: `scanAgentCalls` over the text of the last message of the person, each name resolved by `AgentCallService.resolve`. **That message is not in the log yet when the tools of the first step are chosen**: `agent/pre-step` is dispatched before the message of the turn is stored, and gives it as `input` in the payload of step 0 (`AgentLoopService.ts`, 1206 to 1222). So `talkReachOf(sessionId, options: { incoming?: LlmMessage }, ...args)` takes it: with an `incoming` that is of the person (no `source.kind`, or `user`), its text; else the text of the last `user/message` of the person in the log. The marks `developer/message` are not read: they come later still;
- `waiting`: go up from this session: its task (`Session.taskId`) → `requesterSessionId` → the agent of that session → its task, until there is none; at most 32 steps, and a session seen twice ends it.

`TaskFlowService.talk` calls it, after its step 4: an id that is in `waiting`, or the asker itself → `<name> waits for you: the result returns to it by itself.`; any other that is not in the answer → `You may ask: <names>.`, or `There is nobody you may ask. The person can name an agent with @.` when it is empty. The call of an agent in an ordinary conversation (`TaskFlowService.consult`) does not pass here.

**The setting.** The owner decided on 2026-12-28 that an agent hands work inside its team, and that the setting has another value for any agent. `AGENTS_SETTINGS_CHOICES.talk.values` (`harness-plugin-sdk/src/shared/agents.ts`) becomes `["under", "team", "any"]`; `fallback` stays `under`, which is inside the team; `AgentsSettingsChoices.talk` and `AgentsSettings.talk` take the third value; one more option in the `@uielement` of the field (`plugins/agents/src/shared/models/AgentsSettings.ts`), after `team`: `{ value: "any", text: "agents.settings.talk.options.any" }`. Nothing else of the page changes: the select of the card "Tasks of a team" draws it, as `studio-agents` draws a choice of a card.

| Key (`plugins/agents/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `agents.settings.talk.options.any` | Any agent | Qualquer agente |

## Part 2: the tool (door 5)

`task.tools.ts`, one class `TaskTalkTool`, registered with the others:

| Argument | JSON schema |
| --- | --- |
| `agent` | string, required; the `enum` is made for each turn from `talkReachOf`, as `task_plan` does |
| `message` | string, required, 1 to 20,000 characters |
| `mode` | `"talk"` or `"consult"`; absent is `talk`; `consult` is `answerOnly: true` of `talk` |

`additionalProperties: false`. Answer: `{ "asked": "<name>", "taskId": "<id>", "note": "The answer arrives by itself. End your turn, or go on with what does not need it." }`; for one that was already open, `"note": "You already asked this. The answer arrives by itself."`. A refusal is `{ content, isError: true }` with the reason, and stores nothing.
Description, literal: "Ask another agent. `talk`: it works with its own tools and answers you. `consult`: it only answers, from what it knows or can read. It sees only your message, so give all it needs. You are woken once, when everyone you asked has answered. Do not ask for its state in a loop, and do not ask again what you already asked. Agents you ask with `talk` work in your folder: never let two of them, or you and one of them, change the same files at the same time."
After it, `Agents you may ask: <call name>: <description>; ...`, by the listener.

`below(sessionId)`, in the flow: for a conversation with no task of its own it answers the tasks with this `requesterSessionId` and everything below them. So `task_list`, `task_read` and `task_cancel` hold in a main conversation.

## Part 3: what a turn has

**`teamTurn.ts`**, the cases in this order; what is not said here stays as Teams made it. The texts are made in `teamText.ts` (Teams, slice 5), by a new function `talkText(input: { kind: "main" | "talk"; name: string; from?: string; canAsk: boolean }): string` beside `teamText`:

| Conversation | `task_*` tools | Text (section `harness:team`) |
| --- | --- | --- |
| review | none | as today |
| `talk` with `answerOnly` | none, `task_ask` and `task_note` included | none |
| `talk` | `task_talk`, `task_list`, `task_read`, `task_cancel`, and no other: not `task_ask`, not `task_note` | the text of a talk |
| lead, task of a team | as today, and `task_talk` | as today, and the line below |
| `agentMain` | `task_talk`, `task_list`, `task_read`, `task_cancel` | the text of a main conversation |
| `room` (it exists from slice 8) or any other | as today | as today |

`task_talk` is there only when `talkReachOf` is not empty; with an empty one, in a talk and in a main conversation, none of the four is there and the lines about asking are left out.

Main conversation, literal:
```
You are {name}. The person talks to you in this conversation, and it stays.
- When you need another agent, ask it with task_talk and end your turn, or go on with what does not need the answer. You are woken once, when everyone you asked has answered.
- Use "consult" for a question and "talk" for work or an opinion that needs tools. The other agent sees only your message.
- Give the person the result in your own words and say who gave it.
```
Talk, literal: the three lines after the first, with `Give {from} the result` in the last one. The first is not repeated: the prompt says who asks.
One row more in the table of the fixed lines of `teamText`, for `lead`, `middle` and `worker`, only when there is somebody to ask: `- To ask something of another agent without giving it a task, use task_talk.`
A turn that a limited device began: `task_talk` is refused as `task_plan` is, with `A device with limited access cannot divide or change the work of a team.`

## Part 4: an agent named by the person

`AgentCallService.invoke`: when the conversation has `agentMain` or `orchestration`, the text of the mark is `The person named the agent "<name>" (@agent:<call name>). Ask it with task_talk, with agent "<call name>" and all it needs to know. After its answer, answer the person.`; in every other conversation the text of today. The mark is only the order to the model; whom it may ask comes from the message itself (part 1).

`teamTurn.ts` keeps what it read of the session by `turnId`: it keeps the answer of `talkReachOf` of step 0 for the whole turn too, made with `payload.input`. A wake is a turn of the program: its step 0 has an `input` with `source.kind`, so the names come from the last message of the person in the log.

## Tests first

`tests/unit/core/task/talk.test.ts` (new, or the one of Teams with more): "whom an agent may ask", a table: under; team; any, with a team, with none and on a task; two teams; on a task of one of its two teams; no team; no team and named; named and waiting; itself.
`tests/integration/core/task/task-talk-tool.test.ts` (new; real services, a mock model): "is offered only where somebody may be asked" (seven kinds of conversation); "never back to one that waits" (A-A, A-B-A, A-B-C-A, and two crossed main conversations that are both answered); "a name in the message of the person" (main, lead, ordinary); "an agent of no team, one message with a name: task_talk is in the first request to the model, with that agent alone, and still in the turn of the wake"; "an agent that is not there any more" (deleted, paused, taken out of the team between two turns: `isError`, 0 rows, the turn goes on); "the same request twice says so"; "task_list and task_read hold in a main conversation, and only for what it asked"; "the team is deleted while the talk works: it answers all the same".
`tests/integration/server/cli-team-tools.test.ts` (add): "the program asks another agent" (a main conversation on the provider of the program, in both modes, with no question to the person).

## Checks

```bash
npm run build && npm --prefix harness-plugin-sdk run build && npm --prefix plugins/agents run build && npm --prefix plugins/providers run build
npx vitest run tests/integration/server/agents-plugin.test.ts   # passes, with one test more: "talk takes any agent, and refuses another word"
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/cli-team-tools.test.ts tests/integration/server/agent-call.test.ts tests/integration/server/orchestration-lead.test.ts tests/unit/core/studio   # all pass
grep -rn "talkReach(\|talkReachOf(" src/backend --include=*.ts   # talk.ts, TaskFlowService.ts and teamTurn.ts only
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`, `tools/`, `studio/`); the setting "Who an agent may talk to" in `plugins/agents/README.md`: what it decides now; `workdocs/5-HowToUse.md`, a section "Talk to an agent" of at most 20 lines; door 5 to `STATE.md`; `PARITY.md`.

## Refused

- A fourth value of the setting `talk`, or another default.
- A tool for each kind.
- Deciding whom an agent may ask in the tool or in the listener: `talkReach` decides.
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
3. Write `workdocs/ai/reports/REPORT-agents-talk-5.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
