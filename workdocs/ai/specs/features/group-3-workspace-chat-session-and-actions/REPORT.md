# REPORT — Group 3: workspace chat session scope, model picker, live GenUI actions, approval dock, rollback/fork and queued messages

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

Sources (never edited or moved by the implementer; the orchestrator's closing commit archives them):
- `workdocs/ai/artifacts/BUG-21-12-2026-03-workspace-chat-session-is-created-withou.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-04-custom-provider-offers-catalogue-models.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-08-gen-ui-action-reply-is-not-rendered-li.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-06-approval-dock-in-the-workspace-chat-spec.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-07-roll-back-to-here-and-fork-actions-in-th.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-08-queued-composer-messages-are-lost-on-rel.md`

## Playbook
feature. The group combines the two already-analysed bugs (lane3, P2) with four workspace-chat items
(GenUI live reply, approval dock, rollback/fork, queued persistence) that share the workspace chat
service/component/API client. Route: feature (shared contract additions, a new route, frontend and
API changes, live browser proof).

## Folded lane3 analysis (BUG-03 + BUG-04, P2 — do not re-investigate)

Reproduction at base `cf7d325` with the real model (`custom`/`pdm`, env loaded into the API process
only; no key printed): BUG-03 reproduced twice, BUG-04 in `/ai/providers` and the picker.

Hypotheses kept:
- H1 (BUG-03): `POST /sessions` body has no `workspaceId`; response and `GET /sessions` carry
  `workspaceId: null`; `GET /workspaces` `sessionIds: []`. Code: `harness-agent-chat.transport.ts:57`
  -> `harness-api.client.ts:1024-1040` -> `createSession({ sessionId, title })`; server already
  accepts and attaches when given (`SessionsApiService.ts:213-259`).
- H2 (BUG-03): after a turn the sidebar still says `No Historic Yet`; `HarnessWorkspaceSessionsList`
  self-loads once (`harness-workspace-sessions-list.component.ts:251`) and the page's post-turn
  `loadSessions` (`workspace.service.ts:312-324`) does not reach it.
- H3 (BUG-03): `newSession` navigates with `sessionId: null` (`workspace.service.ts:430-442`) and a
  direct send never writes the session id in the route; reload runs `applyRouteSelection` with no
  `sessionId` and resets. The `?sessionId=` reopen path works (cross-check in `evidence/REPRO.md`).
- H4 (BUG-04): `/ai/providers` returns custom `models: ["deepseek-flash","deepseek-v4-pro"]`,
  `defaultModel: "deepseek-flash"` despite `HARNESS__LLM__MODEL=pdm`; with an empty model
  `POST /sessions` persists `model: "deepseek-flash"`. Code: `LlmSelector.ts:69-99`,
  `models.ts:54-59`, `LlmService.ts:419-424`.
- H5 (BUG-04): selector trigger `deepseek-flash`; menu lacks Custom because `modelsOf`
  (`workspace.service.ts:138-168`) dedupes by id with deepseek first; `loadModels` takes `models[0]`
  (`:555-566`); message body carries `"provider":"DeepSeek","model":"deepseek-flash"`.
- H6 (out of scope): server ignores per-message selection, already `TICKET-20-12-2026-01`.
- H7 (dropped): API accepts/attaches the scope; no server change needed for BUG-03.

Decisions (lane3 P2, adopted):
- BUG-03: transport passes `this.workspace()?.activeWorkspaceId()` into
  `ensureSession(sessionId, title, workspaceId)`; `ensureSession` forwards `...(workspaceId ? { workspaceId } : {})`
  into `createSession`; the sidebar wrapper adds an `effect` reading `this.page.sessions()` and in
  `untracked` calls `this.sessions()?.refresh()`; `WorkspaceService.newSession` mirrors the session
  id in the route and `sendMessage` adopts `chat.sessionId` as active session, adds a tab and
  navigates before send when `activeSessionId` is null. A bare workspace route never auto-opens.
- BUG-04: `LlmProviderDescriptor` gains optional `active?: boolean` (JSDoc); `LlmProviderOptions`
  omits `pluginId`/`active`; remove `custom` from `DEFAULT_MODEL_FOR` and `DEFAULT_LLM_MODELS`;
  `builtinProviders` custom starts `models: []`; one private `refreshCustomProvider()` rebuilds the
  built-in custom entry from `this.config.model` (when provider custom), `providerOverrides.get("custom")?.defaultModel`,
  custom `defaultSelection?.model`, and `resolveLlmConfig("custom").model`, trimmed/deduped,
  configured first; called before every reader (`providers`, `models`, `providerDescriptor`,
  `defaultSelectionProblem`, `resolveSelection`, `setDefaultSelection`, `selectProvider`,
  `initialize`); `providers()` marks the active provider (`this.ready ? this.config.provider :
  resolveConfiguredLlmProvider()`); `.env.template` documents that custom requires
  `HARNESS__LLM__MODEL`; `WorkspaceService.modelsOf` stable-orders the active provider's models
  first before dedupe. Lane3 flagged decisions remain: additive `active?: boolean`, custom model
  sources order, permissive boot with empty model, one task folder per lane is superseded by this
  group folder.

## Folded analysis for BUG-08, TICKET-06, TICKET-07, TICKET-08

- BUG-08: clicking a GenUI action posts `POST /genui/actions` (`201`, `accepted: true`) and the
  server appends a `[genui-action]` user turn plus the assistant reply to the durable log, but the
  live browser transcript never shows them until reload. The browser stream ended at the first
  `turn/end` and no new stream opened; `GenuiActionService.relay` only posts and updates provenance
  (`src/ui/gen-ui/genui-action.service.ts:56-105`). `WorkspaceService.recordLiveFrame` folds durable
  `session/event` frames and `loadTranscript` writes `sessionTranscript` into the SDK chat.
- TICKET-06: `DcfChatApprovalComponent` exists (`src/ui/agent/components/chat-approval/`) and the
  client has `terminalInteractions`/`answerTerminalInteraction`/`cancelTerminalInteraction`
  (`harness-api.client.ts:1781-1820`); nothing renders a dock above the composer on the workspace
  chat (`harness-workspace-chat.component.html:211` holds only the approval-mode selector).
- TICKET-07: assistant action row offers copy only; `POST /sessions/:id/rewind` exists in the
  rewind plugin (`plugins/rewind/src/backend/http/RewindController.ts:127-190`) and the core has
  `SessionLogService.forkSession` (`:741`) but no HTTP fork route exists in `SessionsController`
  (checked routes: `/`, `GET /`, `GET /:id`, `/context`, `/settings`, `/:id/graph`, `/:id/events`,
  `/:id/history`, `/:id/commands`, `/:id/messages`).
- TICKET-08: queued messages live only in `WorkspaceService.queued` (`workspace.service.ts:233-234`)
  and are rendered as `workspace-queued-message` bubbles (`harness-workspace-chat.component.html:119-120`);
  `localStorage` helpers already exist in `workspace.service.ts:60-95`.

## Decision

- S1/S2: lane3 P2 as above.
- S3 (BUG-08): add a root `GenuiActionEvents` signal carrier (`src/ui/gen-ui/genui-action-events.ts`,
  exported from `@harness/gen-ui`); `GenuiActionService.relay` sets it only when the response
  carries `accepted: true`; `WorkspaceService` subscribes for the active session, opens
  `api.startEventStream(sessionId)` and folds durable `session/event` frames via `recordLiveFrame`,
  reloading `loadTranscript` on `turn/end`, then closes the stream; closes on session switch.
- S4 (TICKET-06): extend `HarnessWorkspaceApi` with the three terminal interaction methods (already
  implemented by `HarnessApiClient`, bound with `useExisting`); `WorkspaceService` holds pending
  approvals refreshed for the active session (quiet failures); the workspace chat renders the
  oldest pending approval in a dock above the composer using `DcfChatApprovalComponent`, mapped to
  `answerTerminalInteraction(id, { approved: true|false }, reason?)`, returning focus to the
  composer; no dock and no console error when the plugin is absent (404) or the request fails.
- S5 (TICKET-07): add "Roll back to here" and "Fork" to `DcfChatMessageActionsComponent` (outputs
  `rollback`/`fork`, icons/labels, disabled rollback when no later user message); workspace chat
  maps rollback to `WorkspaceService` -> `api.rewindSession(sessionId, { retractedUserMessageId:
  nextUserMessageId })` and opens the child; add `POST /sessions/:id/fork` (`SessionsController` ->
  `SessionsApiService.forkSession` -> `SessionLogService.forkSession`), resolving the boundary to
  the closing `turn/end` of the assistant message's turn (or the message event seq when none),
  `origin: "fork"`, leaving the source untouched; client `HarnessApiClient.forkSession` and
  `WorkspaceService` open the child and route `?sessionId=<child>`.
- S6 (TICKET-08, owner default client persistence): add pure `src/ui/harness/workspaces/workspace-queue-state.ts`
  with `loadQueue(storage, sessionId)`, `saveQueue(storage, sessionId, messages)`,
  `clearQueue(storage, sessionId)` using key `dcf-harness-workspace-queue:<sessionId>`, tolerant of
  malformed JSON and missing storage; `WorkspaceService` persists on queue updates, restores on
  session open, clears on flush/clear/workspace switch.

Flagged decisions for review:
- `DECISION FLAGGED FOR REVIEW: preset active marker live in GET /ai/providers (LlmProviderDescriptor.active optional) vs reordering providers server-side — additive, backwards compatible.`
- `DECISION FLAGGED FOR REVIEW: Fork gets its own additive POST /sessions/:id/fork route instead of reusing rewind (rewind archives the source) — the ticket says a missing fork route is an API ticket; folded here so both actions ship.`
- `DECISION FLAGGED FOR REVIEW: approval dock shows the oldest pending approval interaction with DcfChatApprovalComponent, questions remain on the terminal surface — archived AC 47-49 scope.`
- `DECISION FLAGGED FOR REVIEW: queued messages use client localStorage per session (owner default) vs server-side queue — no API/event-log change now.`

## Throughput

- Blocking first steps: S2 `refreshCustomProvider`/selector unit test before code; S5 fork API route
  before the client Fork walk; S3 `GenuiActionEvents` before workspace subscription.
- Independent workstreams: S2 core/model files are disjoint from the workspace chat files; S1/S3/S4/S5/S6
  all touch `workspace.service.ts` and/or the workspace chat component, so one implementer runs them
  sequentially; S5 also touches `sessions.controller.ts`/`SessionsApiService.ts` (Group 2 files —
  run after Group 2 in the wave order).
- Smallest safe decomposition: one implementer (or a sequential implementer per slice), one commit
  per slice, browser walks at the end; no data migration.

## Live scenario

Real model only (`custom` provider env loaded into the API process only, model `pdm`; never the
mock; never print the key); free ports, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`; web client
from a `git archive HEAD` copy for BUG-03/04 as in the folded lane3 REPRO (or the booted worktree
app); stop every started process by PID; restore `environment.ts`; remove temp env/symlink; never
commit screenshots/data. Steps:
1. BUG-03: register a workspace; fresh page send `Reply with exactly: OK`; assert `POST /sessions`
   body has `workspaceId`, response/GET `/sessions` carry it, `GET /workspaces` `sessionIds`
   includes it, sidebar lists the row without refresh, URL carries `?sessionId=`, reload shows the
   conversation; New session + send also puts `?sessionId=` and reloads; bare workspace URL does
   not open the last session.
2. BUG-04: `GET /ai/providers` custom descriptor `models:["pdm"]`, `defaultModel:"pdm"`,
   `active:true`; empty configured model restart -> `models:[]` no `defaultModel`; picker trigger
   `pdm`, Custom group with `pdm`, message body `"provider":"Custom","model":"pdm"`.
3. GenUI live: a real-model reply with two `decaf-ui` blocks; click an action; the
   `[genui-action]` user message and model reply render live without reload; provenance per block;
   a failed action shows `failed` and opens no stream.
4. Approval dock: with terminal plugin allowlisted and guard `ask`, a tool needing approval renders
   the dock; Allow once posts the answer, removes the dock and focuses the composer; Deny works;
   terminal plugin absent -> no dock, no console error.
5. Rollback/Fork: an assistant message followed by a user message offers Roll back to here (rewind
   to the next user message id; child opens) and Fork (child opens at the assistant turn; source
   remains listed); last assistant message has rollback disabled and fork enabled.
6. Queue: while a turn runs send a second message; reload; the queued bubble restores for that
   session only and flushes once idle.

## Baseline gates (folded from lane3, base cf7d325)

| Gate | Command | Base result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 2, 345 errors all TS6059, 0 other |
| Root build | `npx build-scripts --dev` | exit 0 (26.1 s) |
| Frontend build | `cd src/frontend && npx ng build --configuration development --output-path <scratch>` | exit 0 (15.2 s) |
| ESLint root | `npx eslint <changed files>` | exit 0 |
| ESLint frontend config | `cd src/frontend && npx eslint <file>` | crash missing `angular-eslint` (`BUG-20-12-2026-02`) |
| LLM + default-model unit suites | `npx jest --config jest.config.cjs --testPathPatterns="tests/unit/core/(llm/.*\|agent/agent-default-model)\.test\.ts"` | 12 suites, 118 tests passed (2.3 s) |
| Server provider + session default-model | `npx jest --config jest.config.cjs --testPathPatterns="tests/integration/server/(ai-providers-routing\|session-default-model)\.test\.ts"` | 2 suites, 6 tests passed (3.6 s) |
| Frontend transport integration | `tests/integration/frontend/harness-agent-chat-transport.test.ts` | fails at base (`BUG-21-12-2026-10` / duplicate metadata) |
| `src/ui` specs | `src/ui/**/*.spec.ts` | do not run at base (`TICKET-20-12-2026-04`) |
| Full suite | `npm run test:all` | not run: ~18 min, needs all plugin workspaces built, 27 pre-existing failing suites (`BUG-21-12-2026-10`) |

## Complexity
Score: 8/10. Six items across shared core LLM contracts, server session route/service, frontend
transport/API client, workspace service/sidebar/chat, GenUI action service, message actions and
approval components; three one-way doors; live browser walks for six flows; no data migration.

## Regression test
required:
- `tests/unit/core/llm/selector.test.ts` (updated/new): custom configured model `models:["pdm"]`,
  `defaultModel:"pdm"`, `active:true`, other descriptors no `active`, empty model lists `[]`;
  `refreshCustomProvider` source order/dedupe and plugin-replaced custom untouched;
  `defaultSelectionProblem` rejects stale custom and resolves configured; no catalogue default for
  custom.
- `tests/unit/frontend/harness-ui/workspace-queue-state.test.ts` (new): storage key, per-session
  restore, malformed ignore, clear/remove on drain.
- `tests/integration/server/session-fork.test.ts` (new, boots `lib`): fork creates child at the
  assistant turn boundary with origin `fork` and source active; child carries prefix and
  `parentSessionId`; 400 unknown/unbounded message; 404 unknown session.
- Browser walks C1-C5, C9, C11-C18, C20, C23-C24 as described in `checks.md` `**Walked:**` lines.

## Files to change

- .env.template
- PARITY.md
- README.md
- workdocs/5-HowToUse.md
- workdocs/ai/specs/STATE.md
- src/shared/llm/decorators.ts
- src/shared/llm/models.ts
- src/core/llm/LlmService.ts
- src/core/llm/LlmSelector.ts
- src/server/controllers/sessions.controller.ts
- src/server/services/SessionsApiService.ts
- src/frontend/src/app/services/harness-api.client.ts
- src/frontend/src/app/transport/harness-agent-chat.transport.ts
- src/frontend/src/assets/i18n/en.json
- src/frontend/src/assets/i18n/pt.json
- src/ui/harness/workspaces/workspace.service.ts
- src/ui/harness/workspaces/workspace-api.ts
- src/ui/harness/workspaces/workspace-queue-state.ts
- src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts
- src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts
- src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html
- src/ui/harness/workspaces/harness-workspace-chat/theme.ts
- src/ui/harness/workspaces/harness-workspace-chat/README.md
- src/ui/gen-ui/genui-action.service.ts
- src/ui/gen-ui/genui-action-events.ts
- src/ui/gen-ui/index.ts
- src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts
- src/ui/agent/components/chat-message-actions/chat-message-actions.component.html
- src/ui/agent/components/chat-message-actions/theme.ts
- src/ui/agent/components/chat-message-actions/README.md
- src/ui/agent/components/chat-message-actions/chat-message-actions.component.spec.ts
- src/ui/agent/components/chat-approval/chat-approval.component.ts
- src/ui/agent/components/chat-approval/chat-approval.component.html
- src/ui/agent/components/chat-approval/README.md
- src/ui/agent/components/chat-icon/theme.ts
- tests/unit/core/llm/selector.test.ts
- tests/unit/frontend/harness-ui/workspace-queue-state.test.ts
- tests/integration/server/session-fork.test.ts
- workdocs/ai/specs/features/group-3-workspace-chat-session-and-actions/checks.md
- workdocs/ai/specs/features/group-3-workspace-chat-session-and-actions/REPORT.md

`PARITY.md`, `README.md`, `workdocs/5-HowToUse.md` are shared docs: commit only this group's lines
when staging, never `git add -A`; if another group's uncommitted changes are present, leave them
intact and flag it.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md`
- `workdocs/ai/skills/decaf-angular-component/SKILL.md`
- `workdocs/ai/skills/decaf-angular-styling/SKILL.md`
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/playwright-cli/SKILL.md`
- Reviewer adds `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md`

## Tokens
- planner: not available

PLANNER: DONE
