# BUG: questions of `ask_user` and the plan review never reach a screen

- Date: 23-12-2026
- Found during: showing the questions of the agent in the chat (commit `aae3b562`)
- Status: open, read in the code, not reproduced in a running server

## Symptom

When the agent calls the core tool `ask_user`, or `exit_plan_mode` to have a plan approved, nothing is shown. The turn
waits 5 minutes, the interaction is cancelled and the agent goes on without an answer. Only `ask_user_question`, of the
optional terminal plugin, is shown and can be answered.

## Cause

- `src/backend/plugins/builtin/base.bundle.ts:886` registers `ask_user` over the core `InteractionService`, and `:900`
  gives the same service to the plan tools. `exit_plan_mode` asks at `src/backend/core/plan/tools.ts:120`.
- The wait ends by timeout: `questionTimeoutMs: 300_000`, `src/backend/core/interaction/InteractionService.ts:71`.
- The question is sent to the session log and to the live channel, which is served as the SSE `interactions/stream`
  (`src/backend/server/controllers/events.controller.ts:95` and `:164`). No client code reads that stream.
- `InteractionService` has `listPending` (`:319`), `submit` (`:258`) and `cancel` (`:298`), but no controller calls them.

## Missing

Routes over the core service, equal in shape to those of the terminal plugin
(`plugins/terminal/src/backend/http/TerminalController.ts:219`, `:251`, `:281`):

- list the pending interactions of a session, also for a page that is reloaded;
- answer one, with `{ answer: { answers: [{ selected, custom? }] } }`;
- cancel one.

An interaction of kind `approval` must ask the human credential there, as `TerminalController` does.

## Where to start

After the routes, the client only needs one more source in `refreshPendingApprovals` and in `answerQuestion` of
`src/ui/harness/workspaces/workspace.service.ts`: the dock of the chat already draws any `kind: "question"`.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
