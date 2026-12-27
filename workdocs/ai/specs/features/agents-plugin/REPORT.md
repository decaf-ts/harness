# Report: the agents plugin

**Base commit:** fca25d32c198c9b7b051f5e7a120470a90f4fc7d

It is the head when the planning ended; the code was read between `8e1737ef` and it, with the work of other sessions in the tree. Each run of the implementer writes the head it starts from in its own report.

## Playbook

feature, by the spec route: over 60 files of the product, stored data and public addresses change. Slices B05 and B11 follow the steps of a bug fix (reproduce first).

- **Already there:** no. The record, the versions, the hierarchy and the run engine exist in the server; what the plan calls "fields with no effect" is still so.
- **Data shape:** one record (`AgentProfile`), one answer to "what is this agent when it runs" (`runtimeOf`), one mark in the conversation that is his (`Session.agentProfileId`, `agentRevision`).
- **Live scenario:** `Run callers` and `Run call` of `checks.md`: on the real server, with two providers, an agent registered by the route is published, called in a message, works in the folder of the conversation with its own model and tools, and its answer comes back.

## Preconditions, checked on 2026-12-26

| | State | What is done |
| --- | --- | --- |
| `BUG-26-12-2026-05` | open: the files are read once, when the server starts | slice B05 |
| `BUG-26-12-2026-11` | open; a conversation opened by `subagent_spawn` has the same fault | slice B11, in the one place where a conversation is born |
| `BUG-26-12-2026-12` | open, two requests at once for one task | not of this spec: it stays as a bug of its own |
| step 4 of `connections` | committed; its fix (`8e1737ef`) waits for the review | gate of B11 |
| server half of `conversation-menu` | in the tree, not committed | gate of B05, B11, 1c and 2 |

## Throughput

- Blocking first steps: 1a and 1b, which wait for nothing. No code file of theirs has the work of another session. Three documents do (`PARITY.md`, `src/backend/core/AGENTS.md`, `workdocs/ai/specs/STATE.md`, by `conversation-menu`): the two slices leave their lines for them in the report, and the orchestrator applies them after that commit.
- Independent workstreams: 1a with 1b; B05 with B11; 2 with 1c; 7a with 3 to 5; 7b with 4 and 5. The table is in `plan.md`, "Phases".
- Shared mutable state: `AgenticRunService.ts` (B11, then 1c), `SessionLogService.ts` (`conversation-menu`, B11, then 1c), `plugins/agents/src/ui` (3, 4, 5 in this order).
- Smallest safe decomposition: 12 slices. The first one of the plan was cut in three so that two of them start now.

## Decision

How an agent is called in a conversation. Three shapes were written before judging.

| | Where it changes | For | Against |
| --- | --- | --- | --- |
| P1, minimal: the message is rewritten with the text of the agent | the client | few lines | the conversation keeps its own model, tools and limits: the agent would be only a text |
| P2, at the boundary: a mention, and the delegated conversation that already exists takes the agent | `SubagentService`, one argument of one tool, one listener | reuses the depth, the stop, the approvals, the row in the chat and the list of tasks | the model carries the call: it writes the brief |
| P3, structural: the conversation itself becomes the agent | session, message box, engine | nothing is delegated | changing agent in the middle mixes instructions and limits of two; it is another feature |

**Chosen: P2.** P1 lost because the configuration would have no effect. P3 lost because it is not what the tools compared have in common for one piece of work; door 6 is the field it would use one day.

## What the comparison showed

Read on 2026-12-26, in the documentation of each tool, and in the format of the agent files of one that is installed here. No setting with keys was opened.

| Question | Claude Code | Codex | A third one, with an application and a command line |
| --- | --- | --- | --- |
| Where an agent lives | Markdown with a header, folder of the user and of the project | TOML, the same two folders | Markdown with a header, the same two folders |
| What it has | name, description, text; model, effort, tools allowed and refused, turns, mode, skills, project instructions on or off | name, description, text; model, effort, skills | name, description, text; model, effort, tools allowed and refused, turns, project instructions on or off |
| How a person calls it | `@` in the message, or by saying its name | by asking | `@` in the message |
| Where it answers | a conversation of its own; the result comes back | the same | the same |
| The model calls by itself | yes, by the description | when it is asked, or when instructions say so | yes, by the description |
| Wider than who called | the mode of the main conversation wins when it is wide | never: the limits are inherited | not documented |
| Agent that calls another | allowed, with a depth | not documented | no |

In common: name, description, text, model, effort; own conversation; the result comes back; a person names it. That is S7.

**A Markdown file in place of the row: not adopted**, by the word of the owner (the plan stays as written). For it: the format is common to two of the three, a person may bring the files he has, and commands and skills here are files. Against it: teams, tasks, workflows and versions point to the row by its id, two edits at once and the comparison with what was published would need the row anyway, and a file inside a project could bring an agent nobody here registered. Bringing a file in and out would be small, over the pure functions of slice 1a, when somebody asks.

## Baseline

No test was run in the planning, by order: other sessions were running them. The first run of each slice writes its own, before the first edit, with the line "The existing tests of the area" of `checks.md` and its `Build`.
Known before this work, from the review of `connections` step 4: two cases of `own-texts.test.ts`, and the stories of the workflow canvas.

## Complexity

8 of 10. The engine of the turns, the tool registry, stored data with older rows, and limits that have to hold for whoever starts a turn. Slices from 3 to 8.

## Regression test

required: `tests/integration/core/studio/agentic-run.test.ts`, `tests/integration/core/studio/agent-profile-service.test.ts` and `tests/integration/core/workflow/workflow-service.test.ts` guard the run, the record and the workflow of today; `tests/unit/core/subagent` guards the delegated conversation. New: C8 (older rows), C16 (a reserve leaves the others alone) and C30 (later turns keep the agent).

## Decisions for the owner

None stops the work.

1. DECISION FLAGGED FOR REVIEW: an agent is called by `@agent:<name>` in the message vs `@<name>` alone - a file is already mentioned that way; the menu writes it, so nobody has to type the prefix.
2. DECISION FLAGGED FOR REVIEW: the agent called works in a conversation of its own and its answer comes back vs the same conversation changing agent - it is what the three tools do.
3. DECISION FLAGGED FOR REVIEW: the model may call by itself an agent that has a description vs only a person - two of the three do; an agent with no description is called only by a person.
4. DECISION FLAGGED FOR REVIEW: rows, with no Markdown file vs files in the folders of the user and of the workspace - his closing word; see above.
5. DECISION FLAGGED FOR REVIEW: the instructions are those of the folder of each conversation, read again in each turn vs read once when the conversation starts - the tools compared read at the start and have a command to read again; here a changed file is seen in the next turn.
6. DECISION FLAGGED FOR REVIEW: a team run with no workspace works in the folder of the server vs refusing it - every conversation with none does that today; the screen of the run asks for one.
7. DECISION FLAGGED FOR REVIEW: the new addresses (`tools`, `settings`, `restore`) stay closed to a remote device, and a device cannot store a mode over its ceiling vs the same as at the computer - the more careful way; whoever owns the list of the devices may open them in one line.
8. DECISION FLAGGED FOR REVIEW: who had the old plugin turned off gets it back vs keeping it off - "nunca fica desligado".
9. DECISION FLAGGED FOR REVIEW: the switch of the project instructions takes out the file of the user too vs only the ones of the project.
10. DECISION FLAGGED FOR REVIEW: the approvals of a team run show on its screen (slice 5) vs only in the conversation - nothing showed them there.
11. DECISION FLAGGED FOR REVIEW: the group of agents is hidden in a conversation that runs in a program of this computer vs shown and refused - that program does not have our tool.
12. DECISION FLAGGED FOR REVIEW: an agent with a chosen list of tools or skills is refused on the model of a program of this computer vs taking the list to that program - the program does not receive a list today; refusing is the more careful way.

## For the orchestrator

- `src-ui-move` part 4 names `studio-agents` in `evidence/move-table.mjs`, in the command of its prompt and in its lists. After slice 2 they have to say `agents`. If part 4 comes first, slice 2 still works and renames more.
- Slice 2 changes the name of a package: the owner has to run an install once after it. It is a gate of slice 3: until then `/agents` may not answer.

## Tokens

- planner: not available
- implementer (1b): not available
- implementer (1a): not available
- implementer (1c): not available
- implementer (B05, B11): not available
- implementer (3): not available
- implementer (4): not available
- implementer (5): not available

## Implementer completion (slices 3, 4 and 5)

- Slice 3, tabs Agents and Limits: `514402766` (`DECAF-895 feat(agents): draw the agents list, the agent form and the limits tab`), base `635a0de49`; report `workdocs/ai/reports/REPORT-agents-3.md` (ignored by git).
- Slice 4, the windows: `c6f2b1eff` (`DECAF-895 feat(agents): open the reserves, notes, tools, skills, versions and test windows`), base `13b2deb6f`; report `workdocs/ai/reports/REPORT-agents-4.md` (ignored by git).
- Slice 5, teams and team run: `af49f859e` (`DECAF-895 feat(agents): draw the teams tab and the team run screen`), base `f0e7956c7`; report `workdocs/ai/reports/REPORT-agents-5.md` (ignored by git); doors for `workdocs/ai/specs/STATE.md` (not applied, file had another session's work) are in that report.
- Gates at `af49f859e`: `npx tsc -p tsconfig.json --noEmit` 0; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` 0; `npx tsc -p tsconfig.spec.json --noEmit` 0; eslint of the touched paths 0; `npm --prefix plugins/agents run test:unit` 27 passed; agents UI specs `Test Files 23 passed (23)` / `Tests 105 passed (105)`; global stories `477 passed | 3 skipped (480)`; server `hierarchy.test.ts` and `agent-callers.test.ts` `Test Files 2 passed (2)` / `Tests 33 passed (33)`; `plugin-structure` and `settings-layouts` `116 passed (116)`; `own-texts` and `plugin-list` each 1 failure from another session's uncommitted work (`harness.sessionsList.session.splitView` and `WorkspacePageModel.ts` naming the workspaces UI), not these slices.
- Documented symbols and flagged decisions: in the three slice reports above.
- Tokens: not available.

STATUS: DONE
