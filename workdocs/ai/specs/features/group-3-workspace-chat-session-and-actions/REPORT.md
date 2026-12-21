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
- implementer: not available
- reviewer: not available

PLANNER: DONE

## Implementer delivery

### Built

- **S1 (BUG-21-12-2026-03).** `HarnessAgentChatTransport.send` passes
  `workspace()?.activeWorkspaceId()` into `HarnessApiClient.ensureSession(sessionId, title,
  workspaceId)`, which forwards `...(workspaceId ? { workspaceId } : {})` to `createSession`.
  `HarnessWorkspaceSidebarComponent` adds an `effect` reading `page.sessions()` and calling the
  existing `sessions()?.refresh()` inside `untracked`; the reusable list component is unchanged.
  `WorkspaceService.newSession` navigates with the new session id; `sendMessage` adopts
  `chat.sessionId` as active, adds a tab and navigates before `chat.send` when no session is
  active; a bare `/workspace/<id>` route still clears the active session.
- **S2 (BUG-21-12-2026-04).** `LlmProviderDescriptor.active?: boolean` (JSDoc) and
  `LlmProviderOptions` omits `pluginId | active`; `custom` removed from `DEFAULT_MODEL_FOR` and
  `DEFAULT_LLM_MODELS`; `builtinProviders()` `custom` starts with `models: []` and no default;
  private `refreshCustomProvider()` rebuilds the built-in `custom` entry from configured (when
  ready and provider custom), override default model, custom default selection and
  `resolveLlmConfig("custom").model`, trimmed/deduped, skipping a plugin-replaced entry; called
  before every reader (`providers`, `models`, `providerDescriptor`, `defaultSelectionProblem`,
  `resolveSelection`, `setDefaultSelection`, `selectProvider`, `initialize`); `providers()` marks
  the active provider `active: true` and omits it elsewhere; `.env.template` documents the
  required custom model; `WorkspaceService.modelsOf` stable-orders active provider models first.
- **S3 (BUG-21-12-2026-08).** Added `GenuiActionEvents` root signal carrier
  (`src/ui/gen-ui/genui-action-events.ts`, exported from `@harness/gen-ui`);
  `GenuiActionService.relay` publishes it only when the HTTP response has `accepted: true`.
  `WorkspaceService` watches it for the active session, opens `api.startEventStream(sessionId)`,
  folds durable frames through `recordLiveFrame`, reloads the transcript on `turn/end` and aborts
  the stream; session switch/destroy closes it.
- **S4 (TICKET-21-12-2026-06).** Extended `HarnessWorkspaceApi` with `terminalInteractions`,
  `answerTerminalInteraction`, `cancelTerminalInteraction` (quiet options mirrored in
  `HarnessApiClient`) and `startEventStream`; `WorkspaceService` keeps pending approval
  interactions of the active session (quiet refreshes on session change, after answers, on turn
  finish and by a 1.5 s quiet poll, tolerating 404/500/network failures without app console
  errors), answers through `/terminal/interactions/:id/answer`, removes the dock on success and
  reschedules refresh. Workspace chat renders the oldest pending approval in a translucent
  `data-testid="workspace-approval-dock"` dock (max-width 744 px) above the composer with
  `DcfChatApprovalComponent`, `harness.workspace.approval.allow_once`/`deny` label keys, and
  refocuses the composer textarea on success. `DcfChatApprovalComponent` gained optional
  `approveLabelKey`/`rejectLabelKey` inputs (defaults unchanged); app catalogs gained
  `component.agent.chat_approval.*` keys.
- **S5 (TICKET-21-12-2026-07).** `DcfChatMessageActionsComponent` gained `rollback`/`fork`
  outputs, `canRollback`/`canFork` inputs, labeled icon buttons beside copy
  (`component.agent.messageActions.rollback`/`.fork` in en/pt), `actionLabeled` theme slot and
  `rollback`/`fork` glyph mappings in `chat-icon/theme.ts`. Workspace chat computes the next
  user message after each assistant message, disables Roll back on the last assistant message and
  delegates to `WorkspaceService.rollbackToMessage` (`POST /sessions/:id/rewind`) and
  `forkFromMessage` (`POST /sessions/:id/fork`), opening the returned child and refreshing
  sessions. Added `POST /sessions/:id/fork` (`@HttpCode(200)`) in `SessionsController` /
  `SessionsApiService.forkSession`: validates session (404), resolves `messageId` to a durable
  `assistant/message`/`user/message` event (400), computes the boundary as the closing `turn/end`
  of the message's turn (or the event seq when none), calls `SessionLogService.forkSession` with
  `origin: "fork"` and returns `{ sessionId, sourceSessionId, boundarySeq }` without archiving the
  source; `HarnessApiClient.forkSession` added with JSDoc; route/event docs updated.
- **S6 (TICKET-21-12-2026-08).** Added pure `workspace-queue-state.ts` (key
  `dcf-harness-workspace-queue:<sessionId>`, JSON `[{ id, text, attachments }]`, tolerant
  `loadQueue`/`saveQueue`/`clearQueue`). `WorkspaceService` persists the queue whenever it changes,
  restores it per session on `openSessionInternal`, flushes restored queues when idle and
  removes/updates the key on flush, clear, new session or workspace switch.

### Documented symbols (JSDoc/TSDoc kept current)

`LlmProviderDescriptor` (active), `LlmProviderOptions`; `DEFAULT_MODEL_FOR`,
`DEFAULT_LLM_MODELS`; `LlmSelector` (`refreshCustomProvider`, `providers`, `providerDescriptor`,
`models`, `setDefaultSelection`, `resolveSelection`, `defaultSelectionProblem`, `initialize`,
`selectProvider`); `SessionsApiService.forkSession`, `ForkSessionBody`, `ForkSessionView`,
`SessionsController.fork`; `HarnessApiClient.ensureSession`, `forkSession`, `HarnessForkRequest`,
`HarnessForkResult`, terminal interaction methods; `WorkspaceEventStream`,
`WorkspaceEventStreamHandlers`, `WorkspaceRewind*`, `WorkspaceFork*`,
`HarnessWorkspaceApi` additions; `WorkspaceService` queue/approval/genui/rollback/fork helpers;
`GenuiActionNotification`, `GenuiActionEvents`, `GenuiActionService`; `WorkspaceQueuedMessage`,
`loadQueue`/`saveQueue`/`clearQueue`; `DcfChatApprovalComponent` label inputs;
`DcfChatMessageActionsComponent` outputs/inputs/handlers and `actionLabeled` slot; workspace
chat handlers and theme slots; component READMEs (`chat-approval`, `chat-message-actions`,
`harness-workspace-chat`).

### Deviations, difficulties and flagged decisions for review

- `DECISION FLAGGED FOR REVIEW: approval dock polls GET /terminal/interactions quietly every 1.5
  s while a session is active (the terminal plugin publishes no interaction/event channel into
  /events/stream) vs relying only on session-change/turn-finish refreshes and never showing a
  pending approval while a turn waits — the poll is quiet/tolerant and stops on destroy.`
- `DECISION FLAGGED FOR REVIEW: restored queued bubbles flush after a 400 ms render delay vs
  synchronously on session open — lets the restored bubble render before the idle flush.`
- `DECISION FLAGGED FOR REVIEW: added component.agent.chat_approval.* keys to the app catalogs
  vs adding label-key inputs for every approval string — the dock reuses DcfChatApprovalComponent's
  existing title/status/payload keys (`allow_once`/`deny` use the existing
  harness.workspace.approval.* keys).`
- Updated `tests/integration/server/ai-providers-routing.test.ts` STEP 1: unconfigured `custom`
  now exposes `models: []` per AD-015; the old assertion required at least one model for every
  provider.
- Changed the pre-existing `eslint-disable-next-line @angular-eslint/no-output-native` comment on
  `copy` to a plain comment because the root ESLint config does not load that rule and treats the
  directive as a fatal "rule not found" error; no behaviour change.
- Built only `plugins/rewind` (`npm --prefix plugins/rewind run build`) because its `lib` was
  absent and the live C18 walk needs the rewind route mounted; no full plugin build, library build,
  dependency install, full `test:all`/`test:integration` or remote git was run (per dispatch).
- During live walks the browser network log records browser-level `Failed to load resource` lines
  for HTTP 500/404 (the intercepted `/terminal/interactions` and `/genui/actions` 500 proofs and
  the pre-existing `/providers/default` 404); no application console error was emitted for the
  quiet approval/genui paths.
- Observation (not in scope): forked/rewound child sessions opened and rendered their copied
  prefixes, but they do not appear as sidebar rows under the workspace because the core fork
  child does not inherit `workspaceId`; the source refresh rows are recorded in
  `evidence/after-live-walk.md`.
- `src/frontend/src/environments/environment.ts` was regenerated by `npm run build`/live setup and
  restored from `HEAD`; temporary `.env.genui-walk` and `src/frontend/node_modules` symlinks were
  removed; API/web processes were stopped by PID; the real provider key was never printed or
  written.

### Changed files and commits

- `49d9f82` — `DECAF-895 fix(llm): scope the custom provider catalogue to its configured model`:
  `.env.template`, `src/shared/llm/decorators.ts`, `src/shared/llm/models.ts`,
  `src/core/llm/LlmService.ts`, `src/core/llm/LlmSelector.ts`,
  `tests/unit/core/llm/selector.test.ts`, `tests/integration/server/ai-providers-routing.test.ts`,
  spec `plan.md`/`checks.md`/`REPORT.md` (spec folder committed with first commit; ignored
  `IMPLEMENTER-PROMPT.md`/`REVIEWER-PROMPT.md` left untracked per `.gitignore`).
- `8a7c490` — `DECAF-895 feat(workspace): render accepted GenUI actions live`:
  `src/ui/gen-ui/genui-action-events.ts`, `genui-action.service.ts`, `index.ts`.
- `fa65336` — `DECAF-895 fix(workspace): scope chat sessions and wire live actions, approval dock,
  rollback/fork and queued messages`: `src/frontend/src/app/services/harness-api.client.ts`,
  `src/frontend/src/app/transport/harness-agent-chat.transport.ts`,
  `src/frontend/src/assets/i18n/en.json`, `pt.json`,
  `src/ui/agent/components/{chat-approval,chat-message-actions,chat-icon}/**`,
  `src/ui/harness/workspaces/{harness-workspace-chat,harness-workspace-sidebar}/**`,
  `workspace-api.ts`, `workspace.service.ts`, `workspace-queue-state.ts`,
  `tests/unit/frontend/harness-ui/workspace-queue-state.test.ts`.
- `342581e` — `DECAF-895 feat(session): add fork endpoint`:
  `src/server/controllers/sessions.controller.ts`, `src/server/services/SessionsApiService.ts`,
  `tests/integration/server/session-fork.test.ts`.
- `fe7eaf4` — `DECAF-895 docs: document workspace chat session scope, provider marker and fork
  route`: `PARITY.md`, `README.md`, `workdocs/5-HowToUse.md`, `workdocs/ai/specs/STATE.md`
  (AD-015/AD-016/AD-017).
- Final spec commit updates this `REPORT.md`.

### Proof results (verbatim lines)

Recorded in `evidence/proofs.txt`:

```
### root tsc
exit=0
### frontend tsc gate
exit=0
### eslint
exit=0
### unit selector + queue-state
PASS tests/unit/frontend/harness-ui/workspace-queue-state.test.ts
PASS tests/unit/core/llm/selector.test.ts
Test Suites: 2 passed, 2 total
Tests:       18 passed, 18 total
exit=0
### server session-fork
PASS tests/integration/server/session-fork.test.ts
    ✓ POST /sessions/:id/fork creates a child at the assistant turn boundary without archiving the source (58 ms)
    ✓ POST /sessions/:id/fork returns 400 for an unknown message and 404 for an unknown session (27 ms)
    ✓ forked child keeps the copied prefix and parentSessionId while the source keeps its history (53 ms)
Test Suites: 1 passed, 1 total
Tests:       3 passed, 3 total
exit=0
```

Additional regression runs:
- `npm run build`: exit 0 (run after the `@HttpCode(200)` fix).
- LLM/default-model unit pattern (`tests/unit/core/(llm/.*|agent/agent-default-model)\.test\.ts`):
  `Test Suites: 12 passed, 12 total`, `Tests: 125 passed, 125 total`.
- Provider/session-default-model integration pattern
  (`tests/integration/server/(ai-providers-routing|session-default-model)\.test\.ts`):
  `Test Suites: 2 passed, 2 total`, `Tests: 6 passed, 6 total`.

### Live scenario

All walks ran on the worktree instance (API `127.0.0.1:3987`, web `127.0.0.1:4210`, isolated
`HARNESS__HOME`/`PERSISTENCE__ROOT`, real `custom`/`pdm` env loaded into the API process only).
Full details and recorded request/response payloads, DOM texts, geometry and console notes are in
`evidence/after-live-walk.md` (untracked). Summary:

- S1 C1-C5: `POST /sessions` carried `workspaceId`; sidebar listed the session live; New session
  and first send mirrored `?sessionId=`; reload reopened; bare route showed greeting only.
- S2 C6/C9: custom descriptor `models:["pdm"]`, `defaultModel:"pdm"`, `active:true` with others
  omitting `active`; empty-model restart returned `models:[]`, no `defaultModel`, `active:true`;
  picker trigger `pdm`, Custom provider active, message body `provider:"Custom", model:"pdm"`.
- S3 C11-C13: accepted actions (`accepted:true`) published provenance `Sent to the model` and
  rendered `[genui-action]` + `GENUI-ACK` live without reload; session switch aborted the open
  stream in 52 ms; intercepted 500 produced `data-status="failed"`, no new stream, no app console
  error.
- S4 C14-C16: dock max-width 744 px, translucent background `oklab(0.955 0 0 / 0.85)`, blur 8 px,
  above composer; en `Allow once`/`Deny`, pt `Permitir uma vez`/`Negar`; Allow/Deny posts
  `{ approved: true|false }`, removes dock, refreshes and refocuses composer textarea; terminal
  disabled + 500 intercept => 0 dock, no app console error.
- S5 C17-C20: en/pt Roll back/Fork labels and aria names, last-assistant rollback disabled while
  fork enabled; rewind 200 child `rewind-d8e36408...` and route `?sessionId=`; fork 200 child
  `d0140be2-...` and route `?sessionId=`, copied prefix rendered; sidebar rows recorded.
- S6 C23-C24: queued message persisted under `dcf-harness-workspace-queue:<sessionId>` and bubble
  rendered; reload restored it (other session count 0), then idle flush posted the queued message
  once and removed the key.

### Skipped (per dispatch)

- Full `npm run test:all` / `npm run test:integration` (~18 min, needs all plugin builds, 27
  pre-existing failing suites `BUG-21-12-2026-10`).
- Library build and dependency installs.
- Lane3 flagged decisions remain as recorded above.

STATUS: DONE

## Review

**Reviewer:** 2026-12-21, worktree `.claude/worktrees/genui`, branch
`task/genui-2f58d598`, head `a67816a086ce6cec1f71abde72a700df06cfacfe`, base
`cf7d325230df8f697295a87bbe5ed4c188410364`. Task diff read scoped to the task's
`## Files to change` plus the changed `tests/integration/server/ai-providers-routing.test.ts`
(`git diff <base>..HEAD -- <task paths>` and per-commit `git show` for the six task commits
`49d9f82`, `8a7c490`, `fa65336`, `342581e`, `fe7eaf4`, `a67816a`; other lanes' commits on the
branch excluded). Read-only on code; no documentation fixes needed. Text evidence:
`evidence/review-head-gates.md`, `evidence/review-head-live-walk.md`, plus raw
`evidence/review-head-*` text/JSON captures.

Skills reviewed: `decaf-angular-consumer` (workspace chat/transport/API client imports through
`@harness/ui`/`@harness/agent`/`@harness/gen-ui`, no library edits), `decaf-angular-component`
(theme.ts slots and READMEs updated on the three touched components, signals API, `@Dynamic`
kept), `decaf-angular-styling` (Tailwind utilities and dark pairs in the dock/action themes,
max-width 744 px and translucent surface verified in the browser), `decaf-angular-testing`
(unit tests under `tests/` for non-Angular helpers, browser walks for DOM/layout),
`typescript` (additive optional `LlmProviderDescriptor.active`, typed route contracts),
`skt-code-documenter` (JSDoc current on touched symbols and docs), `playwright-cli` (live
walks), `code-reviewer` (correctness, regressions, contract/test coverage).

### Gates rerun at head (one heavy command at a time, foreground)

| Gate | Command | Result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck gate | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 |
| Scoped ESLint | `npx eslint <changed core/server/shared/ui ts files> --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Build | `npm run build` | exit 0 (`Scripts built successfully.`); generated `src/frontend/src/environments/environment.ts` rewritten and left uncommitted |
| Run unit | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/llm/selector.test.ts tests/unit/frontend/harness-ui/workspace-queue-state.test.ts --verbose` | `Test Suites: 2 passed, 2 total`; `Tests: 18 passed, 18 total`; exit 0 |
| Run server | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/server/session-fork.test.ts --verbose` | `Test Suites: 1 passed, 1 total`; `Tests: 3 passed, 3 total`; exit 0 |
| Provider/session-default integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/server/ai-providers-routing.test.ts tests/integration/server/session-default-model.test.ts --runInBand` | `Test Suites: 2 passed, 2 total`; `Tests: 6 passed, 6 total`; exit 0 |

### Live scenario at head (real model, text evidence only)

- **C1-C5 — PASS**: `POST /sessions` body/response, `GET /sessions` row and `GET /workspaces`
  `sessionIds` carry the workspace id; sidebar lists the new row without refresh; `New session`
  and first send mirror `?sessionId=`; bare `/workspace/<id>` shows the greeting with 0 messages;
  reload reopens the durable transcript (`evidence/review-head-live-walk.md`).
- **C6, C9 — PASS**: `GET /ai/providers` custom `models:["pdm"]`, `defaultModel:"pdm"`,
  `active:true`, other descriptors omit `active`; empty `HARNESS__LLM__MODEL=` restart gives
  `models:[]`, no `defaultModel`, `active:true`; picker trigger `pdm`, `Custom` checked with
  `pdm Default`, message body `"provider":"Custom","model":"pdm"`.
- **C11-C13 — C12/C13 PASS; C11 FAIL (refusing finding 1)**: accepted `POST /genui/actions`
  (`accepted:true`) opens `/events/stream?sessionId=` and appends `[genui-action] pick_b` plus
  `Picked B. Next?` live without reload; failed intercepted action shows `data-status="failed"`
  and opens no stream with no application console error. The clicked block's provenance box
  shows `sent` briefly then disappears when the action turn ends and the transcript reloads
  (block parts drift `text:4` -> `text:1`), violating AC 11's per-block provenance retention.
- **C14-C16 — PASS**: dock above composer (`max-width: 744px`, width 688, background
  `oklab(0.955 0 0 / 0.85)`, `blur(8px)`, bottom 541 above composer top 549), payload and
  `Allow once`/`Deny` (pt `Permitir uma vez`/`Negar`); Allow/Deny post
  `{"answer":{"approved":true|false}}` `201`, remove the dock, refresh interactions and refocus
  the composer textarea; terminal disabled and intercepted `500` render 0 docks with no
  application console error.
- **C17-C18, C20, C22 — PASS**: en `Roll back to here`/`Fork`, pt `Voltar até aqui`/`Bifurcar`,
  aria labels match, rollback disabled on the last assistant message and fork enabled; rollback
  posts `/sessions/:id/rewind` with the next user message id and opens `rewind-...`; fork posts
  `/sessions/:id/fork` with the assistant message id `agent-chat-...:7`, response
  `{"sessionId":"d314a056-...","sourceSessionId":"agent-chat-...","boundarySeq":9}`, opens the
  child, child reload renders the copied prefix and shows `parentSessionId`/`origin:"fork"`,
  source stays active/listed and unchanged.
- **C23-C24 — PASS**: queued bubble renders and `localStorage["dcf-harness-workspace-queue:<id>"]`
  holds `[{"id":"queued:1","text":"Reply with exactly: QUEUED-ONE","attachments":[]}]`; reload
  restores the bubble and key, then the restored flush posts the queued message once
  (`{"content":"Reply with exactly: QUEUED-ONE","provider":"Custom","model":"pdm"}`) and removes
  the key; unit test covers per-session restore (`session-a`/`session-b`, `session-c` empty).

### Refusing findings

1. **MEDIUM — Block-scoped GenUI action provenance is erased by the new turn-end transcript
   reload** (`src/ui/harness/workspaces/workspace.service.ts:543-556`,
   `src/ui/genui/genui-action.service.ts:84-116`,
   `src/ui/genui/components/genui-block/genui-block.component.ts:52`). `GenuiActionService` is
   provided per Genui block, and `WorkspaceService.followGenuiAction` calls
   `loadTranscript(sessionId)` on `turn/end`. For a freshly streamed reply the live message/block
   instances carry part ids like `text:4:inline:1`; the durable reload recreates them with
   `text:1:inline:*` (the pre-existing live→replay part-id drift in `BUG-21-12-2026-12`), so the
   block component and its `GenuiActionService` are destroyed and the provenance box disappears
   about when the model reply arrives. Before this change the box stayed visible after the
   accepted action (the reply simply did not render live); the new automatic reload newly reaches
   and hides it. Repro/probe at head (`evidence/review-head-live-walk.md` C11, raw
   `evidence/review-head-c11-provenance-timeline.txt`): fresh workspace session, real provider
   `custom`/`pdm`, prompt for two `decaf-ui` fences with `Pick A`/`Pick B`; click `Pick B` and
   sample `[data-genui-block]` `data-genui-spec` plus
   `ngx-decaf-genui-action-provenance [data-status]` every 50 ms:
   `[{"t":0,"blocks":["text:4:inline:0","text:4:inline:1"],"statuses":[]},{"t":50,"blocks":["text:4:inline:0","text:4:inline:1"],"statuses":["sent"]},{"t":2550,"blocks":["text:1:inline:0","text:1:inline:1"],"statuses":[]}]`.
   After the turn the clicked block (`Pick B`, `text:4:inline:1`) has no provenance box; only a
   later action on the already-replayed blocks kept its box. The `checks.md` C11 walked line
   itself records `pick_a` provenance (`text:1`) after clicking `pick_b` in `text:4`, matching
   the wipe. Required output: after the action's `turn/end` the clicked block still renders its
   provenance box (`data-status="sent"`, name `pick_b`) with stable block/spec identity (AC 11
   "while keeping each block's own provenance signal"). Fix: preserve message/block identity
   across the turn-end transcript reload (or key provenance by durable message/segment identity
   instead of the recreated component instance) and add a regression asserting the clicked
   block's provenance survives the action turn end.

### Notes (non-refusing)

- Out-of-scope ticket filed for the implementer's observation: forked/rewound children do not
  inherit the source `workspaceId`, so they are absent from the workspace sidebar list while
  opening/reloading correctly through `?sessionId=<child>` (AC 19/21 only require source listed
  and child opened/reopened): `workdocs/ai/artifacts/TICKET-21-12-2026-13-forked-and-rewound-child-sessions-are-not-listed-under-the-workspace.md`.
- Pre-existing console noise seen in the live runs: `ensureSession` logs an application error for
  its expected `404` `GET /sessions/<new>` probe, and the browser network log records
  `/providers/default` `404`, intercepted `500`s and disabled-terminal `404`s. The failed GenUI
  action (C13) and quiet terminal polling (C16) added no application console error.
- C24 restored flush fired after the 400 ms render delay once the reloaded page considered the
  chat idle while the server turn was still waiting for approval; the queued POST happened once
  and the queued prompt rendered once after the turn settled, matching the implementer's
  flagged decision and `checks.md` walk.
- Full `npm run test:all` / `test:integration` was not rerun per the dispatch
  (`BUG-21-12-2026-10`); full integration suite and plugin builds excluded.

### Documentation fixes (reviewer)

DOC FIXED: none.

### Tokens

- reviewer: not available

STATUS: DONE

VERDICT: CHANGES REQUESTED

## Fix round 1

**Finding addressed:** refusing finding 1 (MEDIUM) — block-scoped GenUI action provenance was
erased by the turn-end transcript reload.

**Root cause.** `WorkspaceService.followGenuiAction` called `loadTranscript(sessionId)` on the
action's `turn/end`, which replaced `sdk.messages` with the durable `sessionTranscript`
projection. That destroyed the existing live assistant message and its GenUI block components
(and the per-block `GenuiActionService` holding the provenance), and recreated the blocks with the
pre-existing live→replay part-id drift (`text:4` -> `text:1`).

**Fix.** Added `mergeActionTranscript(events, current)` in
`src/ui/harness/workspaces/harness-session-transcript.ts`: it projects only events from the first
`genui/action` event onward and appends durable messages whose ids are not already present,
returning the current list untouched when there is nothing new. `WorkspaceService` now calls
`appendActionTranscript(sessionId)` on the action's `turn/end`, which still refreshes context
reading and turn events from the durable history but uses `mergeActionTranscript` instead of
replacing `sdk.messages`. Existing live messages, their parts and the mounted block components
therefore keep their identity and per-block provenance across the action turn end; the action
user message and assistant reply are appended live. JSDoc updated on `mergeActionTranscript`,
`WorkspaceService.followGenuiAction`/`appendActionTranscript` and the workspace chat README.
Deviation from plan item 13 noted: the turn-end transcript refresh appends the durable action turn
instead of replacing the whole transcript (`loadTranscript`), which is required to preserve block
identity and provenance; AC 12 behaviour (live `[genui-action]` + reply, stream close) is
unchanged.

**Guarding test.** `tests/unit/core/agent/turn-activity.test.ts`:
`preserves the clicked block identity and provenance across the GenUI action turn end` asserts
the live assistant message object/parts reference (part index `text:4`) and its attached block
provenance survive the merge, only the action-turn messages append in order, and the merge is
idempotent / a no-op without a `genui/action` event. Also removed an unused `prompts` local in
that file so the changed-file ESLint gate passes.

**Affected checks rerun** (`evidence/fix1-proofs.txt`):
- root tsc exit 0; frontend tsc gate exit 0; eslint on changed files exit 0.
- unit (`turn-activity.test.ts`, `selector.test.ts`, `workspace-queue-state.test.ts`):
  `Test Suites: 3 passed, 3 total`, `Tests: 23 passed, 23 total`, exit 0.
- live C11 re-walk (`evidence/fix1-c11-provenance-survival.md`): before click blocks
  `text:4`/`text:4:inline:0`/`text:4:inline:1`; at t=50 ms Pick B provenance `data-status="sent"`
  (`Action: pick_b`, `Sent to the model`); at t=2200 ms action reply appended live
  (`hasReply: true`) and block ids stayed `text:4` / `text:4:inline:1` with provenance still
  `sent` / `pick_b`; sibling block `text:4:inline:0` has no provenance. Real `custom`/`pdm` env
  loaded into API only; page used `HARNESS_API_BASE_URL` init script; `environment.ts` untouched
  (already dirty from review); servers stopped by PID; symlink removed.

**Files changed:** `src/ui/harness/workspaces/harness-session-transcript.ts`,
`src/ui/harness/workspaces/workspace.service.ts`,
`src/ui/harness/workspaces/harness-workspace-chat/README.md`,
`tests/unit/core/agent/turn-activity.test.ts`, plus this `REPORT.md` and `checks.md`.

FIX1: DONE

## Re-review round 1

**Reviewer:** 2026-12-21, worktree `.claude/worktrees/genui`, branch
`task/genui-2f58d598`, re-review base `f5f6a9e` (round 0 review commit), head `6e7c430`.
Incremental diff only (`git diff f5f6a9e..HEAD`: commits `e7f640a`, `6e7c430`;
`harness-session-transcript.ts`, `workspace.service.ts`, `harness-workspace-chat/README.md`,
`tests/unit/core/agent/turn-activity.test.ts`, `REPORT.md`, `checks.md`). Text evidence:
`evidence/review-r1-gates.md`, `evidence/review-r1-live-walk.md`, raw
`evidence/fix1-provenance-timeline.txt`, `evidence/fix1-duplicate-after-click.txt`,
`evidence/review-r1-probe.ts`.

### Gates rerun at head (one heavy command at a time)

| Gate | Command | Result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck gate | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 |
| Scoped ESLint | `npx eslint src/ui/harness/workspaces/harness-session-transcript.ts src/ui/harness/workspaces/workspace.service.ts tests/unit/core/agent/turn-activity.test.ts --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Unit tests | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/agent/turn-activity.test.ts tests/unit/core/llm/selector.test.ts tests/unit/frontend/harness-ui/workspace-queue-state.test.ts --verbose` | `Test Suites: 3 passed, 3 total`; `Tests: 23 passed, 23 total`; exit 0 |

### Round-0 finding re-check

1. **MEDIUM — block-scoped GenUI action provenance erased by the turn-end transcript reload:
   RESOLVED.** At head `mergeActionTranscript` + `appendActionTranscript` keep the live messages
   and append only new durable action-turn messages. Live walk at head (`evidence/review-r1-live-walk.md`,
   `evidence/fix1-provenance-timeline.txt`): fresh session `agent-chat-1797847580751-1` with two
   `decaf-ui` blocks `text:4`/`text:4:inline:0`/`text:4:inline:1`; clicking `Pick B` set
   `data-status="sent"` (`Action: pick_b`, `Sent to the model`) at t=50 ms; at t=1250 ms the
   action turn end appended `[genui-action] pick_b` and `Picked B.` live (`hasAction: true`,
   `hasReply: true`) and the clicked block kept `data-genui-block="text:4"` /
   `data-genui-spec="text:4:inline:1"` with provenance still `sent`/`pick_b`; sibling block has
   no provenance. The new unit case
   `✓ preserves the clicked block identity and provenance across the GenUI action turn end`
   passes.

### Refusing findings (round 1)

1. **MEDIUM — `mergeActionTranscript` duplicates an intervening normal turn when a later GenUI
   action completes** (`src/ui/harness/workspaces/harness-session-transcript.ts:142-165`, line
   146 `events.findIndex((event) => event.type === "genui/action")`;
   `src/ui/harness/workspaces/workspace.service.ts:568-588`). The merge slices the durable log
   from the FIRST `genui/action` event in the whole session, so any normal user/assistant turn
   after the first action and before the current action is re-projected by `sessionTranscript`.
   Live messages for that intervening turn carry non-durable SDK ids (`sdk-...`,
   `harness:...:assistant`) while replayed messages carry durable ids (`user-...`,
   `session:seq`); the id-set dedupe in `mergeActionTranscript` therefore does not filter them
   and appends duplicate copies. Live repro at head (`evidence/review-r1-live-walk.md`, raw
   `evidence/fix1-duplicate-after-click.txt`): after clicking `Pick B` (first action) and
   letting `Picked B.` land, sent a normal live turn `Reply with exactly: MID` (reply `MID`,
   one copy); then clicked `Pick A` on the same block (second action). After `Picked A.`
   rendered, the DOM read
   `{"midUserCount":2,"midReplyCount":4,"pickAUserCount":1,"pickBUserCount":1}` — the user
   `Reply with exactly: MID` and assistant `MID` each rendered twice (one duplicate pair
   without a Completed card). Function probe (`npx tsx evidence/review-r1-probe.ts` at head):
   `{"before":["sdk-user-1","harness:s:run-1:assistant","action-user-1","s:7","sdk-user-2","harness:s:run-2:assistant"],"after":["sdk-user-1","harness:s:run-1:assistant","action-user-1","s:7","sdk-user-2","harness:s:run-2:assistant","user-3","s:11","action-user-2","s:16"],"duplicates":[],"countBefore":6,"countAfter":10}`
   — `user-3` and `s:11` are durable duplicates of the already-present live
   `sdk-user-2` / `harness:s:run-2:assistant` turn. Required output: after a GenUI action
   following an intervening normal turn, the transcript keeps exactly one copy of that normal
   turn and appends only the new action-turn messages. Fix: project only the current action
   turn (for example slice from the LAST `genui/action` event or from the action event matched
   to the completed action turn) and/or match live and durable messages by a stable identity
   rather than SDK-vs-durable ids; add a regression covering action -> normal live turn ->
   action.

### Notes (non-refusing)

- The fix deviates from plan item 13's literal "reload the transcript on `turn/end`" by
  appending the durable action turn (`appendActionTranscript`) while refreshing context reading
  and turn events; AC 12 behaviour (live `[genui-action]` + reply appended, stream closed,
  existing messages preserved) is met and the deviation is documented in `REPORT.md`/README.
- `mergeActionTranscript` preserves object/part identity and is idempotent for the same event
  list (unit case asserts same reference; live walk shows stable `text:4` blocks).
- `checks.md` C11 now has the unit proof and updated walked line consistent with the observed
  DOM.
- No doc fixes needed; no screenshot/data/environment.ts in the fix commits; no reference
  application name/path added.

### Tokens

- reviewer: not available

STATUS: DONE

VERDICT1: CHANGES REQUESTED

## Fix round 2

**Finding addressed:** refusing finding 1 (round 1 re-review, MEDIUM) — `mergeActionTranscript`
duplicated an intervening normal turn when a later GenUI action completed.

**Root cause.** `mergeActionTranscript` sliced durable history from the FIRST `genui/action` event in
the whole session. Any normal turn between that first action and the current action was therefore
re-projected; live messages for that turn carry SDK ids (`sdk-...`, `harness:...:assistant`) while
the replayed messages carry durable ids, so the id-set dedupe appended duplicate copies.

**Fix.** `src/ui/harness/workspaces/harness-session-transcript.ts`: `mergeActionTranscript` now finds
the LAST `genui/action` event (reverse scan, ES2022-safe) and projects only from there, so only the
current action turn is appended; earlier normal turns stay as their live messages. JSDoc updated and
the workspace chat README wording tightened.

**Guarding test.** `tests/unit/core/agent/turn-activity.test.ts`:
`does not duplicate an intervening normal turn when a later GenUI action completes` builds
action 1 -> normal live turn (SDK ids) -> action 2 and asserts the merged ids contain exactly the
current live list plus the two new action-2 durable messages, with no `user-3`, no `s:11`, one `MID`
and `Picked A.`.

**Affected checks rerun:**
- root tsc exit 0; frontend tsc gate exit 0; eslint on changed files exit 0.
- unit (`turn-activity.test.ts`, `selector.test.ts`, `workspace-queue-state.test.ts`):
  `Test Suites: 3 passed, 3 total`, `Tests: 24 passed, 24 total`, exit 0.
- live walk C11 (`evidence/fix2-live-walk.md`, raw `evidence/fix2-live-walk.json`): fresh workspace
  session `agent-chat-1797848333591-1`, real `custom`/`pdm` env into API only, isolated data dirs,
  page via `HARNESS_API_BASE_URL` init script. Pick B (action seq 19, turn end 29) -> normal turn
  `Reply with exactly: MID` -> Pick A on same block (action seq 40, turn end 50). After Pick A:
  `midUser: 1`, `midReply: 1`, `pickA: 1`, `pickB: 1`, 8 messages (user/assistant x4); blocks stayed
  `text:4` / `text:4:inline:0` / `text:4:inline:1`; provenance `data-status="sent"` `pick_a` on block
  0 and `pick_b` on block 1; no application console error. Servers stopped by PID; `environment.ts`
  untouched.

**Files changed:** `src/ui/harness/workspaces/harness-session-transcript.ts`,
`src/ui/harness/workspaces/harness-workspace-chat/README.md`,
`tests/unit/core/agent/turn-activity.test.ts`, plus this `REPORT.md` and `checks.md` (evidence files
left untracked).

FIX2: DONE

## Re-review round 2

**Reviewer:** 2026-12-21, worktree `.claude/worktrees/genui`, branch
`task/genui-2f58d598`, re-review base `d95890f` (round 1 review commit), head `1b4a602`.
Incremental diff only (`git diff d95890f..HEAD`: commit `1b4a602`;
`harness-session-transcript.ts`, `harness-workspace-chat/README.md`,
`tests/unit/core/agent/turn-activity.test.ts`, `REPORT.md`, `checks.md`). Text evidence:
`evidence/review-r2-gates.md`, `evidence/review-r2-live-walk.md`, raw
`evidence/review-r2-live-walk.txt`.

### Gates rerun at head (one heavy command at a time)

| Gate | Command | Result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck gate | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 |
| Scoped ESLint | `npx eslint src/ui/harness/workspaces/harness-session-transcript.ts tests/unit/core/agent/turn-activity.test.ts --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Unit tests | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/agent/turn-activity.test.ts tests/unit/core/llm/selector.test.ts tests/unit/frontend/harness-ui/workspace-queue-state.test.ts --verbose` | `Test Suites: 3 passed, 3 total`; `Tests: 24 passed, 24 total`; exit 0 |

### Round-1 finding re-check

1. **MEDIUM — `mergeActionTranscript` duplicated an intervening normal turn when a later GenUI
   action completed: RESOLVED.** `mergeActionTranscript` now scans from the end for the last
   `genui/action` (`harness-session-transcript.ts:147-153`) and projects only that action turn.
   Function probe at head (`evidence/review-r2-gates.md`):
   `{"before":["sdk-user-1","harness:s:run-1:assistant","action-user-1","s:7","sdk-user-2","harness:s:run-2:assistant"],"after":["sdk-user-1","harness:s:run-1:assistant","action-user-1","s:7","sdk-user-2","harness:s:run-2:assistant","action-user-2","s:16"],"duplicates":[],"countBefore":6,"countAfter":8}`
   — only action-2 messages append; `user-3`/`s:11` are gone. New unit case
   `✓ does not duplicate an intervening normal turn when a later GenUI action completes` passes.

### Live scenario at head (real model, text evidence only)

- **C11 action -> normal turn -> action — PASS** (`evidence/review-r2-live-walk.md`, raw
  `evidence/review-r2-live-walk.txt`): session `agent-chat-1797848545270-1`; `Pick B` action
  appended `Picked B.` live with provenance `sent`/`pick_b` on `text:4:inline:1`; normal live
  turn `Reply with exactly: MID` rendered once (`midUser: 1`, `midReply: 2`); clicking `Pick A`
  on the same block appended `Picked A.` live with `midUser: 1`, `midReply: 2`, `pickA: 1`,
  `pickB: 1`; blocks stayed `text:4` / `text:4:inline:0` / `text:4:inline:1`; provenance
  `sent`/`pick_a` on block 0 and `sent`/`pick_b` on block 1. No duplicate MID turn, no block
  drift, no application console error.

### Refusing findings (round 2)

None. The round-1 finding is resolved; no new issue found in the incremental diff.

### Notes (non-refusing)

- The round-2 diff changes only the reverse scan for the latest `genui/action` event, its JSDoc,
  the workspace chat README wording, the new regression test and `checks.md`/`REPORT.md`.
- The documented deviation from plan item 13 (append the durable action turn on `turn/end`
  instead of replacing the transcript) remains accepted per round 1; AC 11 and AC 12 behaviour
  verified live.
- Full `npm run test:all` / `test:integration` not rerun per the dispatch (`BUG-21-12-2026-10`).
- No doc fixes needed; no screenshot/data/`environment.ts` in the round-2 commit; no reference
  application name/path added.

### Tokens

- reviewer: not available

STATUS: DONE

VERDICT2: APPROVED
