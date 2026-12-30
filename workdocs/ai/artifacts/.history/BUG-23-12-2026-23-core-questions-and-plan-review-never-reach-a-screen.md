# BUG: questions of `ask_user` and the plan review never reach a screen

- Date: 23-12-2026
- Found during: showing the questions of the agent in the chat (commit `aae3b562`)
- Status: resolved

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

## Resolution

- Core `InteractionsController` (`src/backend/server/controllers/interactions.controller.ts`) serves `GET /interactions?sessionId=`, `GET /interactions/:id`, `POST /interactions/:id/answer` and `POST /interactions/:id/cancel` over `InteractionService`, always mounted (no plugin switch). Approval-kind answers/cancels pass `ApprovalAccessService` and record the server-derived `actor`/`credentialSource`; question rows stay unauthenticated.
- `InteractionService` is initialized on the session-log adapter in the base bundle, so pending questions survive a page reload and are listed from persistence. The 300 000 ms question limit (the former terminal setting) is kept; timeout and cancellation now end visibly in the tool result (`The question timed out and was closed.` / plan `PLAN_REVIEW_INTERRUPTED`) and the durable `interaction/cancelled` event.
- `ask_user` is the single core tool; the old `ask_user_question` name resolves to it as a hidden alias not listed to the model. The terminal plugin's `TerminalQuestionsService`, provider seat, `AskUserQuestionTool`, question settings and question tool are removed. Terminal `/terminal/interactions` remains for approvals and legacy `terminal/question` rows; old sessions with `terminal/question`, `terminal/answer` and `ask_user_question` rows read unchanged.
- Plan review (`exit_plan_mode`) reaches the same existing chat question card through `/interactions`; the whole plan is in the question text, Approve / Keep planning are the options, and custom text reaches the agent as feedback.
- Client `refreshPendingApprovals` and `answerQuestion` read the core source alongside broker and terminal sources; answers route by source; live `interaction/*` session events trigger a refresh without a new poll; two tabs race server-side (`201` vs `409`) and the poll closes the other card. The story mock server answers the core routes.
- Commits: `e1401458`, `d94d2c4d`, `b9091e34`, `b80a3af6`, `b5525151`.
- Tests: `tests/integration/server/core-questions-e2e.test.ts` (terminal plugin off: ask/list/answer, plan approve/refuse with comment, reload, race/cancel, unauthenticated question vs guarded approval, old session), `tests/unit/core/interaction/ask-user-tool.test.ts`, updated terminal/secret/story/frontend specs, and `tests/unit/structure`. Evidence in `workdocs/ai/reports/REPORT-questions-in-core.md`.
