# Workflow triggers: what must not be lost

- Date: 2026-12-29
- `S` and a number is a slice of `plan.md` here (S7 is 7 and 7B); `Teams` and a number, a slice of `workdocs/ai/specs/features/teams/plan.md`; a name in code style, another spec that exists.
- Source: `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, by section, and its images `workflow` and `studio`.

## 1. Workflows tab (5.6.2)

| Item | State in the code | Lands in |
| --- | --- | --- |
| nine kinds of block on one canvas | drawn, no address | Teams 17 |
| block Trigger that starts by an event | copies `config` to variables; nothing starts | S2 to S7 |
| "Jira ticket moved to In progress", `jira.transition` | none | S5, over the sync of `board-columns` 6 |
| "Task approved on board", `task.approved` | none | S4 |
| Command runs what is written | answers its own text (`executor.ts`, `command`) | S8 |
| agent with its tools | one call of the model | Teams 18B |
| block "Create board tasks", "Writes prioritized graph to board", "tools: board.write" (image `workflow`) | no tool makes a card: `POST /tasks` and `BoardService.intake` only | S8B |
| branch, merge, notify, human gate | built; what follows a branch receives "true" | S11 |
| parallel | its paths run one after the other | S11, really at the same time |
| inputs and outputs of a block | text of the block before, variables | built; `event`, S2 |
| model and cost cap of a block | the cap is stored and never read | S9 |
| timeout, retries, exit condition | exit stored and never read; no timeout, no retry | S9 |
| on-failure route | none | S9, an edge `failed` |
| validation: unreachable, missing exits, unbounded loops | built (`validation.ts`) | built; S3 adds the time |
| validation: approval before destructive actions | none | S10, a warning |
| run view: live states, cost, logs | built | Teams 17 |
| pause, resume, cancel | cancel built; resume only at a gate | S10 |
| draft, published, runs pin a version | runs execute the draft | S1 |
| rollback | versions are listed | S1, S7 |

## 2. One editor (5.15)

| Item | Lands in |
| --- | --- |
| badge of the mix, counts of blocks and gates | built; Teams 17 |
| cap of a run in the head | drawn from variables and never held; S9 makes `capUsd` hold |
| "1 run held at gate" in the bar | S7 |
| "+ node", "fit" | S7; S14, with zoom |
| small map (image `studio`) | S14, the mini graph of the core |
| "~$0.004", "2.1k avg tok" on a block, "$0.80/M in" | S14, from the last runs |
| colours by kind of block | the present canvas has them by the tokens of the kit |
| inspector: prompt or command, routing, limits, exit | built, S8, S9 |
| output schema, "exit: valid JSON", "forced JSON" | S12 |
| "On low confidence, route" | S12: the exit reads the confidence; the route is the one of S9 |
| "On cap reached: escalate to primary", "stop & report" | S12 |
| routing: block, cheap, fallback, agent, global, "in effect" | drawn; cheap and fallback of a block are read by nobody today: S12 |
| runner of a block | it belongs to the agent (owner, 2026-12-28); the field goes away in S10 |
| "Open in prompt evaluation" (5.17) | not here: the evaluations have no address; it needs the spec `evals-page`, which does not exist; told to the owner |
| "This workflow may call models...", "last run passed", "valid" | S14 |
| "0 tokens, byte for byte", command, code and logs of the last run | S8 |
| "SLA 4h", "2 approvers", "blocks until decision" | S13; the approvers are the devices of the person |

## 3. The other sources

| Item | Lands in |
| --- | --- |
| list of workflows with a filter, runs under it (images `studio`, `workflow`) | S7 |
| agents in the same list, their persona, model and tools in the inspector (image `studio`) | S14, to read; changed in their page (`plugins/agents`) |
| "Draft, saved 12s ago", Run test, Publish | S7; the time, S14 |
| scheduled and event-driven starts of an evaluation (5.16) | evaluations are not part of the team mode |
| a card given to a workflow | Teams 17; it runs the published version, S1 |
| "a person, a card and a schedule start it today" (Teams, "Out of scope") | the schedule does not; S3 makes it true |

## 4. Faults found on the way

| Fault | Proof | Lands in |
| --- | --- | --- |
| a run executes the draft and stores the published number | `WorkflowService.run`: `document: workflow.document`, `workflowRevision: workflow.publishedRevision` | S1 |
| a run cut by a stop says "running" for ever | `activeRuns` is in memory; nothing reads the rows at start | S1 |
| a command never runs | `WorkflowService.execute` gives `commands: overrides.commands`, and nobody gives any | S8 |
| `cap`, `exit`, `tools`, `runner`, `persona`, `maxOutputTokens` are saved and never read | `harness-block-inspector.component.ts`, `exec`; no reader in `executor.ts` | S9, S10 |
| the block after a branch receives "true", and after a gate "approve" | `executor.ts`: `lastOutput = output` | S11 |
| `cheapModel` and `fallbackModel` of a block are never read | `executor.ts`, only `agent?.cheapModel` | S12 |
| a limited device may run and publish workflows, and with S8 that would be a command | `src/shared/remote/device-routes.ts` | S8 |
