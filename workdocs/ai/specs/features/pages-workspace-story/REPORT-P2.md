# REPORT P2 — the other sessions of the story `Pages/Workspace`

Branch `refactoring`, main checkout. Workdocs (this report included) were not committed. No server on 3480, 4210, 6006 or 6007 was stopped, started or restarted. Only `src/ui/stories/pages/**` and `tests/unit/plugins/gen-ui/story-sessions.test.ts` changed; no component, plugin or application code changed, and `mock-server.ts` was not edited.

## Commits (branch `refactoring`)

- `21839321` DECAF-895 feat(storybook): add the Project plan session
- `cc00cec7` DECAF-895 feat(storybook): add the Customer registration session
- `23ab4d67` DECAF-895 feat(storybook): add the Bug fix session
- `a6d2f00c` DECAF-895 feat(storybook): add the Waiting for permission session
- `dd54d477` DECAF-895 feat(storybook): add the Map and diagrams session
- `17ad9804` DECAF-895 feat(storybook): add the With problems session
- `751d3843` DECAF-895 feat(storybook): add the Long conversation session
- `37cad3ce` DECAF-895 feat(storybook): add the Empty session
- `dda53cc4` DECAF-895 test(storybook): prove every Workspace story session

No AI attribution line was added anywhere.

## Sessions

| # | Session | File (lines) | What it shows | What proves it |
|:--|:--|:--|:--|:--|
| 1 | Project plan | `src/ui/stories/pages/sessions/project-plan.ts` (84) | Two turns: a Gantt with three phase groups, dates 2027-01-04 to 2027-06-30, `now` 2027-03-01 and three milestones; a task/owner table; two `progress` blocks (bar and ring). | `mock-app.spec.ts` "opens the Project plan with its Gantt, task table and progress"; `story-sessions.test.ts` guard pass. |
| 2 | Customer registration | `src/ui/stories/pages/sessions/customer-registration.ts` (60) | A form in one fence: text and email `input`, `segmented-control` plan, `date-picker`, two `checkbox` group members, `textarea`, a conditional `input` (Tax ID, `when plan == Enterprise`), and a `submit` with five `groups`; a second turn carries the confirmation answer reached through `register_customer`. | `mock-app.spec.ts` "submits the Customer registration form through the action route and shows the answer": submit disabled while incomplete, Tax ID hidden for Growth and shown for Enterprise, submit enabled only when all groups are answered, click posts to `POST /genui/actions`, the `[genui-action] register_customer` message and the CUST-1042 confirmation appear. |
| 3 | Bug fix | `src/ui/stories/pages/sessions/bug-fix.ts` (79) | One turn with `reasoning`, four real tool calls (`fs_read`, `grep`, `fs_edit`, `shell` npm test) with arguments and results, the edit row's file diff, and a final answer with a `ts` code block. | `mock-app.spec.ts` "opens the Bug fix session with its tool rows, diff and final code answer": the tool group expands to 4 `ngx-decaf-harness-chat-tool` rows with targets, edit counts, expanded `[data-diff="added"]` / `[data-diff="removed"]` rows and the code block text. |
| 4 | Waiting for permission | `src/ui/stories/pages/sessions/waiting-for-permission.ts` (55) | One open turn (no `turn/end`): two pending approvals (`shell` migration, `fs_write` config) and one pending `ask_user_question` with three options. | `mock-app.spec.ts` "opens the Waiting for permission session and continues after Allow, Deny and the answer": approval dock shows the migration command; Allow leads to the `fs_write` approval; Deny leads to the question dock; answering "Tonight at 23:00" clears both docks; reopening the session shows the continuation answer ("Staging is ready…"). |
| 5 | Map and diagrams | `src/ui/stories/pages/sessions/map-and-diagrams.ts` (111) | Four turns: a `map` with four markers and one route, a `mermaid` flowchart, an `architecture` `diagram` (5 nodes, 5 edges, 1 zone), an `svg` block. | `mock-app.spec.ts` "opens the Map and diagrams session with the map fallback, Mermaid, diagram and SVG": offline map note and 4 markers (`genui-map-marker`), mermaid component mounted, architecture SVG with 5 nodes, sanitized SVG frame with title. |
| 6 | With problems | `src/ui/stories/pages/sessions/with-problems.ts` (58) | Four turns: a failed `shell` tool result; a turn whose `turn/end` is `failed` with `LlmServiceError`; a cancelled turn (`step/end` cancelled, `turn/end` `cancelled`/`aborted`); a Gen UI fence naming unknown component `sparkline`, refused by the guard and drawn as the unsupported-component fallback. | `mock-app.spec.ts` "opens the With problems session with the failed tool, error turn, cancelled turn and refused block": error block text, refused block `genui-fallback` "Unsupported component: sparkline", telemetry "Stopped", failed tool row "Failed" and failure output. `story-sessions.test.ts` asserts the one named fence has guard errors mentioning `unknown type 'sparkline'`. |
| 7 | Long conversation | `src/ui/stories/pages/sessions/long-conversation.ts` (563) | Forty turns built by `buildLongTurns()` from 40 entries about the Atlas field-service platform, with bullet lists, Markdown tables, code blocks and five ECharts (2 line, 2 bar, 1 line). | `mock-app.spec.ts` "opens the Long conversation with its forty turns, message index and charts": 40 `[data-nav-id]` anchors, 5 `genui-echart` nodes, message-index `ngx-decaf-harness-chat-navigation`, last answer text. `story-sessions.test.ts` guard pass for all five chart fences. |
| 8 | Empty | `src/ui/stories/pages/sessions/empty.ts` (17) | A session with `turns: []`. | `mock-app.spec.ts` "opens the Empty session with the greeting and no message": greeting shown, 0 user anchors, composer present. |

All eight are added to `src/ui/stories/pages/sessions/index.ts` (`SESSIONS`) after `salesReport`, one file and one name each. `sales-report.ts` and `mock-server.ts` are unchanged; plain turns still emit the exact six events of the original fixture (verified by the existing sales report assertions remaining green).

## Fixture fields added to `MockTurn` (`src/ui/stories/pages/session-fixture.ts`)

All optional, added once; `MockTurnSpec` is the type `turnEvents` accepts.

- `reasoning?: string` — assistant message content block `{ type: "reasoning", text }` before the text/tool-call blocks, plus `reasoningContent` on the durable message. Shape source: `src/backend/core/agent/AgentLoopService.ts:352-379` (`toDurableAssistantMessage`).
- `tools?: MockToolCall[]` (`name`, `args`, `result`, `isError?`, `error?`) — assistant message step 0 gets `tool-call` blocks `{ id, name, arguments: JSON.stringify(args) }` (`AgentLoopService.ts:352-379`); one `tool/call` per call `{ call: { id, name, args }, arguments, turnId, stepId, sessionId }` (`AgentLoopService.ts:956-964`); one `tool/result` per call `{ call, result, message }` with `result` fields `callId, name, content, isError, error?, durationMs` and `message` `{ id: call.id, role: "tool", name, tool_call_id, content }` (`src/backend/core/tools/ToolRegistry.ts:671-684`, `ToolResult` in `src/backend/core/tools/Tool.ts:64-78`); step/end with `toolCalls` ids and `toolResults` meta (`AgentLoopService.ts:1005-1018`); then step 1 and the final text assistant message and `turn/end` (`AgentLoopService.ts:1117-1126`).
- `error?: string` — turn with `turn/start`, `step/start`, `user/message`, then `turn/end` `{ status: "failed", steps: 0, finishReason: "error", usage, error: { name: "LlmServiceError", message } }`; shape source: `AgentLoopService.ts:1157-1179` (failed turn/end) and `LlmServiceError` in `src/shared/errors.ts`.
- `cancelled?: boolean` — `turn/start`, `step/start`, `user/message`, `step/end` `{ turnId, step: 0, stepId, cancelled: true, error }`, `turn/end` `{ status: "cancelled", steps: 0, finishReason: "aborted", usage }`; shape source: `AgentLoopService.ts:897-908` (aborted stream step/end) and `AgentLoopService.ts:1117-1126` (cancelled turn/end).
- `approvals?: MockApproval[]` (`MockApproval extends TerminalApprovalRequest` from `@decaf-ts/harness-terminal/shared`, plus `allow` and `deny` outputs) — assistant step 0 with tool-call blocks, `tool/call` per call, then one `terminal/approval` event `{ interaction: TerminalInteractionSnapshot }` per approval; the turn stops there with no `step/end` or `turn/end`. Interaction event source: `plugins/terminal/src/backend/services/TerminalInteractionService.ts:194` (`terminal/approval` / `terminal/question`); snapshot shape `plugins/terminal/src/shared/interactions.ts:128-153` and `toTerminalInteractionSnapshot` at `TerminalInteractionService.ts:57-85`; the tool call being guarded is named in `TerminalApprovalRequest` (`interactions.ts:79-90`).
- `question?: TerminalQuestionRequest` (`@decaf-ts/harness-terminal/shared`) — a tool call named `ask_user_question` (`plugins/terminal/src/backend/tools/ask-user-question.tool.ts:100`) with `args: { questions }`, and a `terminal/question` event `{ interaction: snapshot }`; stops the turn likewise. The question tool result content is `JSON.stringify({ answers }, null, 2)` (`ask-user-question.tool.ts:246-251`).
- Helpers exported for the mock server: `toolResultEvent` (one `tool/result` event from a pending call outcome) and `closingTurnEvents` (closing `step/end`, step 1, final `assistant/message`, `step/end`, `turn/end`), so all event shapes still live in `session-fixture.ts`.

Workspace mock (`src/ui/stories/pages/workspace-mock-server.ts`) now also answers:

- `POST /genui/actions` — validates `sessionId`/`name`/payload shape, appends the durable `genui/action` event (`plugins/gen-ui/src/backend/services/GenuiActionService.ts:27,228-242`), then enqueues `[genui-action] <name>\n<JSON>` through the existing message route and returns `{ accepted: true, sessionId, name, queuedAt }` (receipt shape `GenuiActionService.ts:90-95,244-252`).
- `GET /genui/assets/:file` — 404 JSON so an asset fetch does not log `[mock] ... has no answer`.
- `GET /terminal/interactions`, `GET /terminal/interactions/:id`, `POST /terminal/interactions/:id/answer`, `POST /terminal/interactions/:id/cancel` — seeded from the fixture's `terminal/approval` and `terminal/question` events and paired with unresolved `tool/call` events; answering validates `answer.approved` for approvals and `answer.answers[].selected` for questions (`TerminalInteractionService.ts:390-440`), appends the settlement event `terminal/decision` or `terminal/answer` (`TerminalInteractionService.ts:517`) plus the `tool/result` event, and closes the open turn when no pending interaction of that turn remains. Denied approvals follow `deniedToolResult` (`src/backend/core/tools/pipeline.ts:409-424`).

## Bugs filed

None. Two existing component behaviours were observed and left untouched (no component changes allowed):

- The refused fence renders as `genui-fallback` "Unsupported component: sparkline" instead of the guard's code-block fallback; this is the known `BUG-24-12-2026-04-genui-screen-draws-specs-the-skill-says-it-refuses.md` behaviour, not a new defect.
- Reasoning is present in the durable assistant message but the Workspace chat does not draw it: `plugins/chat/src/ui/components/chat/chat.component.html:89` passes `[hideReasoning]="true"`, matching the recorded conversation-body parity decision ("no inline reasoning").

## Deviations and flagged decisions

- **DECISION FLAGGED FOR REVIEW:** `GenuiActionReceipt` is declared locally in `workspace-mock-server.ts` instead of importing a type from the genui plugin — the genui plugin publishes `GenuiActionInput`/`GenuiActionReceipt` only in `src/backend/services/GenuiActionService.ts`, not in `shared`. Importing backend code into the story fake would couple it to the Node service (and `node:crypto`); the same precedent as `BudgetView` in P1B. Approval and question routes use the `@decaf-ts/harness-terminal/shared` types (`TerminalInteractionSnapshot`, `TerminalQuestionAnswer`); no `any` was added.
- **Fixture commit placement.** The fixture extension lands in commit `23ab4d67` (Bug fix, first session needing `reasoning`/`tools`); the `WorkspaceMockServer` genui routes land in commit `cc00cec7` (Customer registration, first session needing the action route) and the terminal interaction routes in commit `a6d2f00c` (Waiting for permission). `workspace-mock-server.ts` is touched in two commits and builds cleanly in each (`genuiRoutes` only first, full interaction handling later).
- **Continuation after answering.** The page opens no session SSE stream for a reopened conversation, so the continuation events the mock appends after Allow/Deny/answer are visible when the session is opened again; `mock-app.spec.ts` reopens the session to prove it. In a live turn started in the page the same events would arrive on the existing stream.
- **Sidebar collapse.** `harness-workspace-sessions-list` folds past five rows (`COLLAPSED_SESSION_LIMIT = 5`), so with nine sessions the last four sit behind the overflow ("Show N more") button. `openSession()` in `mock-app.spec.ts` expands the overflow when the wanted row is not visible; all nine rows are in the sidebar. Not changed (component rule).
- **Refused fence choice.** The refused block is an unknown component type (`sparkline`), so the guard refuses it with `unknown type 'sparkline'` and the renderer shows its unsupported-component fallback. The story guard test names it by session and question and asserts that exact error.
- **Map engine.** The application renders `<ngx-decaf-harness-gen-ui-map>` with no `styleUrl`, so the Workspace page always draws the offline coordinate map with markers/route and its note; the Mermaid engine comes from a `<script>` tag that the fetch-level mock does not intercept (it stays in loading state in jsdom and depends on the real asset route in a browser).
- **Customer registration answer routing.** The form action message `[genui-action] register_customer …` matches the second turn's word `register_customer` through the existing base `answerFor`, so the confirmation answer comes from the session data through the real `POST /genui/actions` route without editing `MockServer`.
- **Existing tests.** `openSalesReport` now delegates to `openSession()` so it expands the collapsed list; the sales report test assertions themselves are unchanged.

## What has no proof

- Visual rendering in Storybook/browser of the eight sessions: Gantt bars (jsdom has no layout width; proven by title/table/now text in the spec), Mermaid graph (script engine not loaded in jsdom), ECharts canvas (jsdom has no `getContext`; proven by `genui-echart` nodes), MapLibre live map (the page does not configure a style URL, so the offline schematic is the rendered state). The Storybook build passed, but no browser walk was run here (per instruction).
- Continuing a pending approval/question without reopening the session when no SSE stream is open on that session (page behaviour, not mock).
- Sidebar overflow visual behaviour in Storybook (the spec proves the row appears after clicking the overflow button).

## Tokens

- Implementer: not available (harness exposes none in this run; never estimated).

## Documented symbols touched (JSDoc)

- `session-fixture.ts`: `MockToolCall`, `MockApproval`, `MockTurn`, `MockTurnSpec`, `MockCallOutcome`, `turnEvents`, `toolResultEvent`, `closingTurnEvents`, `sessionEvents` (existing `ui`, `MockSession` kept).
- `sessions/project-plan.ts`: `projectPlan`; `customer-registration.ts`: `customerRegistration`; `bug-fix.ts`: `bugFix`; `waiting-for-permission.ts`: `waitingForPermission`; `map-and-diagrams.ts`: `mapAndDiagrams`; `with-problems.ts`: `withProblems`; `long-conversation.ts`: `buildLongTurns`, `longConversation`; `empty.ts`: `emptySession`; `sessions/index.ts`: `SESSIONS`.
- `workspace-mock-server.ts`: class doc kept; added `seedInteractions`, `genuiRoutes`, `relayGenuiAction` comments (internal helpers match the file's existing style).
- `tests/unit/plugins/gen-ui/story-sessions.test.ts`: module header updated; `mock-app.spec.ts`: `openSession` helper.

## Gates (final commit)

- `npm run storybook:types` — PASS.
- `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/plugins/gen-ui/story-sessions.test.ts` — PASS (4 tests).
- `npm run test:frontend -- ../../ui/stories/pages/mock-app.spec.ts` — PASS (13 tests), 0 `[mock]` warnings in the run.
- `npm run test:frontend -- ../../ui/stories/pages/workspace-mock-server.spec.ts` — PASS (4 tests).
- `npm run test:frontend -- src/stories.spec.ts` — PASS (448 passed, 3 skipped — the Workspace story stays in `NEEDS_BROWSER` with its reason).
- `npx vitest run tests/unit/structure` — PASS (29 files, 307 tests).
- `npx eslint src/ui/stories/pages/session-fixture.ts src/ui/stories/pages/workspace-mock-server.ts src/ui/stories/pages/sessions/*.ts src/ui/stories/pages/mock-app.spec.ts tests/unit/plugins/gen-ui/story-sessions.test.ts` — PASS (`ESLint: No issues found`).
- `npx tsc -p tsconfig.json --noEmit` — PASS.
- `cd src/frontend && npx ng run harness-client:build-storybook` — PASS, output `dist/storybook` (existing warnings only: large chunks; `WorkspacePageModel.ts` dynamically and statically imported by the story).
- `graphify update .` — run before commits; `graphify-out/` is gitignored, nothing staged.

STATUS: DONE
