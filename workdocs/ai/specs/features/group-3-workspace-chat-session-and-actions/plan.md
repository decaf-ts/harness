# Group 3 - Workspace chat session scope, model picker, live GenUI actions, approval dock, rollback/fork and queued messages

**Approved**: 2026-12-21 - user: "usa spec lean", "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" and the planner defaults "add both actions" (rollback and fork) and "client persistence" (queued messages) (team mode: plan review waived; verification is the team reviewer's)

## Problem

The workspace chat has six gaps around one session/chat surface:

- A message sent from a fresh workspace chat creates an `agent-chat-*` session with `POST /sessions` and no `workspaceId`, so the workspace sidebar shows "No Historic Yet", reload empties the chat, and the session is not listed under the workspace (lane3 reproduction at base `cf7d325`: `POST /sessions` body had no `workspaceId`, response/`GET /sessions` carried `workspaceId: null`, `GET /workspaces` `sessionIds: []`; `HarnessWorkspaceSessionsList` self-loads once and is not told when the page's `sessions` signal changes; `newSession` navigates with `sessionId: null` and a direct send never writes `chat.sessionId` in the route). Evidence: `harness-agent-chat.transport.ts:57`, `harness-api.client.ts:1024-1040`, `workspace.service.ts:430-442`, `:593-623`, `harness-workspace-sidebar`/`sessions-list` components.
- The `custom` provider offers the DeepSeek catalogue (`deepseek-flash`, `deepseek-v4-pro`) and defaults to `deepseek-flash`, although it is an arbitrary OpenAI-compatible endpoint; `HARNESS__LLM__MODEL=pdm` is not in the list or the default (`LlmSelector.ts:69-98`, `models.ts:56-57`, `LlmService.ts:419-424`). The picker flattens providers in `order` and dedupes by model id, so it shows and sends DeepSeek `deepseek-flash` instead of `pdm` (`workspace.service.ts:138-168`, `:555-566`).
- After a GenUI action is accepted (`POST /genui/actions` -> `201`/accepted), the server appends the `[genui-action]` user turn and the model reply, but the live workspace transcript does not render them until a reload; the SSE stream ended at the first `turn/end` and `GenuiActionService.relay` only posts and updates provenance (`src/ui/gen-ui/genui-action.service.ts:56-105`, `BUG-21-12-2026-08`).
- Nothing in the workspace chat renders a pending terminal approval: `DcfChatApprovalComponent` exists (`src/ui/agent/components/chat-approval/`) and the client has `terminalInteractions`/`answerTerminalInteraction`/`cancelTerminalInteraction` (`harness-api.client.ts:1781-1820`), but the workspace chat only renders the approval-mode selector (`harness-workspace-chat.component.html:211`), so tool approvals cannot be answered (`TICKET-21-12-2026-06`).
- The assistant action row offers only copy (`chat-message-actions.component.ts:45`): "Roll back to here" and "Fork" are missing (`TICKET-21-12-2026-07`). `POST /sessions/:id/rewind` exists in the rewind plugin; no HTTP fork route exists (`grep -rn "fork" src/server/controllers` finds none), although `SessionLogService.forkSession` exists (`src/core/session/SessionLogService.ts:741`).
- Messages typed while a turn runs are queued only in client memory (`workspace.service.ts:233-234`, `:444-468`), so a reload clears the queued bubbles (`harness-workspace-chat.component.html:119-120`; `TICKET-21-12-2026-08`).

Who pays: every workspace chat user loses the session on reload, gets a failing default model on a custom provider, cannot answer approvals, cannot roll back or fork, loses queued prompts, and sees stale transcripts after GenUI actions.

When this ships, a workspace session is created scoped to the workspace and reopens on reload, the custom provider lists and defaults its configured model in the picker, an accepted GenUI action streams its reply live, pending approvals show in a dock above the composer and can be answered, assistant messages offer working "Roll back to here" and "Fork" actions, and queued messages survive reload per session.

## Shape

This reuses the existing `HarnessAgentChatTransport`, `HarnessApiClient`, `WorkspaceService`, `HarnessWorkspaceSessionsList.refresh()`, `LlmSelector`, `LlmProviderDescriptor`, `GenuiActionService`, `HarnessApiClient.startEventStream`, `DcfChatApprovalComponent`, `DcfChatMessageActionsComponent`, `SessionLogService.forkSession`/rewind plugin, and the existing localStorage helpers; it adds one root `GenuiActionEvents` signal carrier, one pure queue-persistence helper, one small settings-free `POST /sessions/:id/fork` service method/route, and two action outputs/icons on the message actions component.

1. `HarnessAgentChatTransport` (exists) - reads the active workspace from `WorkspaceService` (exists) and calls `HarnessApiClient.ensureSession` (exists) with `workspaceId`; `HarnessApiClient` (exists) forwards `workspaceId` to `POST /sessions`; `SessionsApiService` (exists) persists the scope and attaches the session to the workspace; `WorkspaceService` (exists) mirrors the active session id in the route (`?sessionId=`) on `newSession` and on a direct first `sendMessage`, and the workspace sidebar reacts to the page `sessions` signal by calling the list's existing `refresh()`
2. `LlmSelector` (exists) - derives the built-in `custom` provider's `models`/`defaultModel` from `this.config.model`, `providerOverrides.get("custom")?.defaultModel`, a custom `defaultSelection`, and `resolveLlmConfig("custom").model` (deduped/trimmed, configured first) through one private `refreshCustomProvider()`; its providers() marks the active provider with an `active` flag (door 1); `WorkspaceService.modelsOf` (exists) stable-orders active-provider models first before dedupe so the picker defaults to the active model
3. `GenuiActionService` (exists) - on an accepted `POST /genui/actions` response sets the root `GenuiActionEvents` (new) signal; `WorkspaceService` (exists) watches it for the active session, opens the session SSE stream via `HarnessApiClient.startEventStream` (exists), folds durable frames into `turnEvents` and reloads the transcript on `turn/end` so the action turn renders live
4. `HarnessWorkspaceApi` (exists token) - gains `terminalInteractions`, `answerTerminalInteraction` and `cancelTerminalInteraction`; `WorkspaceService` holds pending approvals for the active session; `DcfChatApprovalComponent` (exists) renders inside a dock above the composer in the workspace chat; Allow once/Deny post `/terminal/interactions/:id/answer`
5. `DcfChatMessageActionsComponent` (exists) - gains "Roll back to here" and "Fork" actions/outputs; the workspace chat routes them through `WorkspaceService`; `HarnessApiClient` (exists) calls `rewindSession` (exists) for rollback and new `forkSession` for fork; `SessionsController` (exists) gains `POST /sessions/:id/fork`; `SessionsApiService` (exists) resolves the assistant message's turn boundary and calls `SessionLogService.forkSession` (exists) without archiving the source; the returned child opens as the active session
6. `WorkspaceService` (exists) - persists `queued` per session in localStorage via a pure helper (`src/ui/harness/workspaces/workspace-queue-state.ts`, new; door 2), restores on session open, and removes the stored entry when flushed or cleared
7. out: `POST /sessions` carries `workspaceId` and the sidebar lists the session; `GET /ai/providers` carries `active: true` on the active provider and `pdm` for custom; the transcript shows GenUI action turns live; pending approvals render in the dock and answer via `/terminal/interactions/:id/answer`; `POST /sessions/:id/rewind` and `POST /sessions/:id/fork` open child sessions; queued messages restore after reload

```mermaid
sequenceDiagram
    participant T as HarnessAgentChatTransport
    participant A as HarnessApiClient
    participant W as WorkspaceService
    participant S as SessionsController
    participant Api as SessionsApiService
    participant L as LlmSelector
    participant G as GenuiActionService
    participant E as GenuiActionEvents
    participant M as DcfChatMessageActionsComponent
    participant D as DcfChatApprovalComponent
    participant Log as SessionLogService
    T->>W: 1. activeWorkspaceId()
    T->>A: 1. ensureSession(sessionId, title, workspaceId)
    A->>Api: 1. POST /sessions { workspaceId }
    W->>A: 1. route ?sessionId= and sessions refresh
    L->>A: 2. GET /ai/providers with active marker
    W->>L: 2. modelsOf(active provider first)
    G->>E: 3. accepted action signal
    E->>W: 3. open session stream and reload transcript on turn/end
    W->>D: 4. pending approvals
    D->>A: 4. answerTerminalInteraction(id, decision)
    M->>W: 5. rollback or fork action
    W->>A: 5. rewindSession or forkSession
    A->>S: 5. POST /sessions/:id/rewind or /fork
    S->>Api: 5. forkSession or rewind plugin
    Api->>Log: 5. forkSession(boundarySeq)
    W->>A: 6. queue persistence helper
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `LlmProviderDescriptor` gains optional `active?: boolean` (door 1); the built-in `custom` provider's models become configuration-driven (no DeepSeek default); `HarnessWorkspaceApi` gains terminal interaction methods; `GenuiActionEvents` carries accepted action notifications; queued messages gain a session-scoped storage format (door 2) |
| stored data | no backfill: session rows gain their existing `workspaceId` on new sessions only; localStorage gains `dcf-harness-workspace-queue:<sessionId>` keys (door 2); fork creates a child session with copied prefix and `parentSessionId`/origin `fork` |
| readers | workspace sidebar/sessions list (`sessions` refresh), model picker (`modelsOf` ordering), workspace chat transcript (GenUI action reload, approval dock, action row, queued bubbles), `GET /ai/providers` consumers (settings workspace default-model list), `SessionLogService` fork lineage |

```mermaid
erDiagram
    Workspace ||--o{ Session : "workspaceId scope"
    Session ||--o{ SessionEvent : "logs"
    Session ||--o{ SessionForkChild : "parentSessionId copies prefix"
    Session ||--o{ QueuedMessage : "localStorage per session"
```

New: `LlmProviderDescriptor.active` (door 1), the queued-message localStorage schema (door 2), `POST /sessions/:id/fork` and its child session lineage (door 3). One-way constraints: `POST /sessions/:id/fork` request `{ messageId: string, title?: string }` and response `{ sessionId, sourceSessionId, boundarySeq }` (door 3).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /ai/providers` (exists, additive field) | none | `LlmProviderDescriptor[]` with `active: true` on the active provider descriptor only | `200` | anyone (existing route guard as today) |
| `POST /sessions/:id/fork` | `{ messageId: string, title?: string }` | `{ sessionId: string, sourceSessionId: string, boundarySeq: number }` | `200`, `400` unknown or unbounded message, `404` unknown session | anyone (existing session routes; host/auth guard applies when configured) |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. active provider marker | `LlmProviderDescriptor.active?: boolean` (`src/shared/llm/decorators.ts`); `providers()` sets `active: true` on the descriptor matching `this.ready ? this.config.provider : resolveConfiguredLlmProvider()` and omits it elsewhere; `LlmProviderOptions` omits `pluginId` and `active` | reordering `/ai/providers` server-side - changes the stable `order` contract for every consumer; a new response object `{ providers, active }` - breaks the array contract of `api.aiProviders()` |
| 2. queued message persistence | localStorage key `dcf-harness-workspace-queue:<sessionId>` holding a JSON array of `{ id: string, text: string, attachments: AgentChatStagedAttachment[] }`, restored on session open, removed when flushed/cleared | a server-side session queue - an API/event-log change and cross-device sync, deferred to a separate ticket (owner default: client persistence) |
| 3. fork endpoint | `POST /sessions/:id/fork`, body `{ messageId: string, title?: string }`, response `200 { sessionId: string, sourceSessionId: string, boundarySeq: number }`; the boundary is the `turn/end` seq of the turn containing the assistant message (or the message event seq when no turn/end exists); `origin: "fork"`, source stays active and listed | reusing `POST /sessions/:id/rewind` - it archives the source session and records a retraction, which is the "Roll back to here" action, not Fork; a core-only fork primitive with no HTTP route - the browser cannot open the child session |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Workspace-scoped session, live sidebar and route reload (P1)

A new workspace chat session is scoped to its workspace, appears in the sidebar without refresh, and reopens on reload through `?sessionId=`.

**Acceptance Criteria**

1. WHEN a message is sent from a workspace chat whose session has not been created THEN `HarnessAgentChatTransport.send` SHALL call `ensureSession`/`createSession` with the active workspace id, and `POST /sessions` response and `GET /sessions` SHALL carry that `workspaceId` while `GET /workspaces` `sessionIds` includes the session id.
2. WHEN the workspace page's `sessions` signal changes after a turn THEN `HarnessWorkspaceSidebarComponent` SHALL call the existing sessions list `refresh()` inside `untracked` so the session row renders without pressing refresh, without changing the reusable list's public contract.
3. WHEN `WorkspaceService.newSession()` creates a session THEN it SHALL navigate to `?sessionId=<sessionId>` and a reload SHALL reopen that session and render its transcript.
4. WHEN a user sends the first message in a fresh workspace page with `activeSessionId` null THEN `WorkspaceService.sendMessage` SHALL adopt `chat.sessionId` as active, add a tab and navigate to `?sessionId=<sessionId>` before `chat.send`, so reload reopens it without resetting the running chat; a bare `/workspace/<id>` route SHALL NOT auto-open the last session.
5. WHEN a URL carries `?sessionId=<id>` THEN `applyRouteSelection` SHALL open the session through the existing `openSessionInternal`/`loadTranscript` path and render its durable messages.

### S2: Custom provider catalogue and picker default from configuration (P1)

The custom provider lists its configured/overridden/default-selected models, marks the active provider, and the picker defaults to the active model.

**Acceptance Criteria**

6. WHEN `HARNESS__LLM__PROVIDER=custom` and `HARNESS__LLM__MODEL=pdm` THEN `GET /ai/providers` SHALL return the custom descriptor with `models: ["pdm"]`, `defaultModel: "pdm"` and `active: true`, with every other descriptor omitting `active`; with an empty configured model custom SHALL return `models: []` and no `defaultModel` and no DeepSeek catalogue ids.
7. WHEN any `LlmSelector` reader (`providers`, `models`, `providerDescriptor`, `defaultSelectionProblem`, `resolveSelection`, `setDefaultSelection`, `selectProvider`, `initialize`) reads the built-in custom provider THEN it SHALL use one `refreshCustomProvider()` source with models ordered `this.config.model` when provider is custom, `providerOverrides.get("custom")?.defaultModel`, a custom `defaultSelection.model`, then `resolveLlmConfig("custom").model`, trimmed and deduped; a custom entry replaced by a plugin SHALL be left untouched.
8. The built-in custom provider SHALL have no entry in `DEFAULT_MODEL_FOR` or `DEFAULT_LLM_MODELS`; `.env.template` SHALL state that `custom` requires `HARNESS__LLM__MODEL` while `deepseek` defaults to `deepseek-flash`; an unconfigured custom provider SHALL boot with an empty model rather than a boot error.
9. WHEN the workspace chat loads models THEN `WorkspaceService.modelsOf` SHALL stable-order the active provider's models first before flattening/deduping so the selector trigger and default selection use `pdm` on custom; the provider menu SHALL show a Custom group containing `pdm`; `POST /sessions/:id/messages` body SHALL carry `"provider":"Custom","model":"pdm"`.
10. IF a stored custom default selection names a model not in the refreshed custom list THEN `defaultSelectionProblem` SHALL reject it and `resolveSelection` SHALL resolve the configured custom model instead.

### S3: GenUI action reply rendered live (P1)

An accepted GenUI action streams its new turn into the open workspace transcript without reload.

**Acceptance Criteria**

11. WHEN `GenuiActionService.relay` receives an accepted `POST /genui/actions` response THEN it SHALL set the root `GenuiActionEvents` signal for that session while keeping each block's own provenance signal.
12. WHEN the active session receives an accepted GenUI action THEN `WorkspaceService` SHALL open the session event stream, fold its durable `session/event` frames into `turnEvents`, and reload the transcript on the turn's `turn/end`, so the `[genui-action]` user message and the model reply render live without reloading; the stream SHALL close on session switch and when the turn ends.
13. IF the action request fails or is not accepted THEN no session stream SHALL be opened and the block provenance SHALL show `failed` with no console error.

### S4: Approval dock above the composer (P1)

A pending terminal approval of the open session renders above the composer and can be decided there.

**Acceptance Criteria**

14. WHILE the open session has a pending terminal approval interaction THEN the workspace chat SHALL render a dock above the composer (max-width 744 px, translucent surface) with the tool/request text and translated Deny / Allow once buttons (en `Deny`/`Allow once`, pt equivalents).
15. WHEN the user activates Allow once or Deny THEN the system SHALL POST `/terminal/interactions/:id/answer` with the approval decision, remove the dock on success, reschedule the pending refresh, and return focus to the composer textarea.
16. IF the terminal plugin is disabled or the interactions request fails THEN the workspace chat SHALL render no dock and SHALL log no console error.

### S5: Roll back to here and Fork on the assistant action row (P1)

The assistant action row offers both actions; rollback retracts the next user message through the rewind plugin, and Fork creates a child session at that assistant turn.

**Acceptance Criteria**

17. The assistant action row SHALL render "Roll back to here" and "Fork" controls beside copy with translated labels and accessible names in `en.json` and `pt.json`; "Roll back to here" SHALL be disabled when no later user message exists; "Fork" SHALL stay enabled.
18. WHEN the user activates "Roll back to here" on an assistant message THEN the system SHALL call `POST /sessions/:id/rewind` with the next user message id as `retractedUserMessageId`, open the returned child session as active, update the route to `?sessionId=<child>`, and refresh the sidebar list.
19. WHEN the user activates "Fork" on an assistant message THEN the system SHALL call `POST /sessions/:id/fork` with that message id; the server SHALL return `200` `{ sessionId, sourceSessionId, boundarySeq }` for a copy of the prefix through the assistant turn with `origin: "fork"` while leaving the source session active and listed; the client SHALL open the child session and route `?sessionId=<child>`.
20. IF the fork `messageId` is unknown, belongs to no completed turn boundary, or the session id is unknown THEN the endpoint SHALL return `400` or `404` respectively and create no child session.
21. WHEN a forked child session is reopened THEN it SHALL render the copied conversation prefix through the assistant turn and record its `parentSessionId`; the source session SHALL keep its full history and remain listed.

### S6: Queued composer messages persisted per session (P1)

Messages queued during a running turn survive a reload for the same session.

**Acceptance Criteria**

22. WHILE a turn is running and the user sends a message THEN `WorkspaceService` SHALL append it to `queued` and persist the array under localStorage key `dcf-harness-workspace-queue:<sessionId>` as JSON `[{ id, text, attachments }]`.
23. WHEN a session with persisted queued messages is reopened or reloaded THEN `WorkspaceService` SHALL restore the queued bubbles in order for that session only, and still flush them one by one when the chat goes idle.
24. WHEN a queued message is flushed, the queue is cleared, or the stored value is malformed THEN the helper SHALL update or remove the session's storage entry or ignore the malformed value without throwing.

## Out of scope

| Excluded | Why |
| --- | --- |
| server-side queued message queue | owner default: client persistence; a server queue is a separate API ticket |
| answering terminal user questions in the dock | `chat-approval` covers approvals; question interactions keep their existing terminal surface |
| per-message model/provider override reaching the server | already filed as `TICKET-20-12-2026-01` |
| retroactively scoping an existing unscoped session on send | only newly created sessions receive `workspaceId`; the context API remains available later |
| auto-opening the last session on a bare `/workspace/<id>` URL | conflicts with New session and fresh-entry behaviour |
| full integration suite / plugin builds | covered by Group 5 / `BUG-21-12-2026-10` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| custom provider model sources | configured model first, then override, then custom default selection, then `resolveLlmConfig("custom").model`, deduped/trimmed | keeps the configured model first/default while letting overrides add models; matches lane3 P2 | n |
| custom provider with no configured model | `models: []`, no `defaultModel`, boot stays permissive | no new boot error; `.env.template` documents the requirement | n |
| reload reopen path | mirror `?sessionId=` in the route; never auto-open the last session on a bare workspace route | reuses the verified reopen path and keeps fresh entry blank | n |
| genui action live path | reopen a session event stream on accepted action and reload transcript on `turn/end`, closing it after the turn or session switch | reuses `startEventStream`, `recordLiveFrame` and `loadTranscript` without changing the transport request contract | n |
| approval dock | one pending approval at a time (the oldest approval interaction of the active session) rendered with `DcfChatApprovalComponent` | matches the single-dock surface of the archived AC 47-49; pending list refresh tolerates failures | n |
| fork boundary | fork copies through the `turn/end` closing the assistant message's turn; child id returned, source untouched | "Fork" must not archive the source; reusing rewind would archive it | n |
| queued message storage | localStorage key `dcf-harness-workspace-queue:<sessionId>`; empty/cleared queue removes the key | client persistence default; malformed data ignored | n |
| rollback target | retract the next user message after the assistant message; disabled if none exists | `RewindService` retracts a user message and forks the prefix before it | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the archive and ticket requirements and the ledger defaults.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md` - workspace chat, transport and API client consumer rules (`@harness/ui`, `@harness/agent`, `@harness/gen-ui` imports, no library edits).
- `workdocs/ai/skills/decaf-angular-component/SKILL.md` - touched `chat-message-actions`, `chat-approval` and workspace chat components keep `theme.ts` class maps and the component contract.
- `workdocs/ai/skills/decaf-angular-styling/SKILL.md` - approval dock, action buttons and queued bubbles use Tailwind tokens with dark pairs.
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - test rules; frontend Vitest is red at base, so runnable proofs are Jest tests under `tests/` plus browser walks.
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md` - core/server/frontend TypeScript contracts and additive fields.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md` - JSDoc/TSDoc updates for touched symbols.
- `/home/demerson/development/saaskit/utils/ai/skills/playwright-cli/SKILL.md` - browser walk recipes for workspace chat flows.
- `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` - reviewer method.

## Sources

- `workdocs/ai/artifacts/BUG-21-12-2026-03-workspace-chat-session-is-created-withou.md` - workspace session scope bug
- `workdocs/ai/artifacts/BUG-21-12-2026-04-custom-provider-offers-catalogue-models.md` - custom provider catalogue bug
- `workdocs/ai/artifacts/BUG-21-12-2026-08-gen-ui-action-reply-is-not-rendered-li.md` - GenUI action live reply bug
- `workdocs/ai/artifacts/TICKET-21-12-2026-06-approval-dock-in-the-workspace-chat-spec.md` - approval dock ticket
- `workdocs/ai/artifacts/TICKET-21-12-2026-07-roll-back-to-here-and-fork-actions-in-th.md` - rollback/fork ticket
- `workdocs/ai/artifacts/TICKET-21-12-2026-08-queued-composer-messages-are-lost-on-rel.md` - queued message persistence ticket
- `workdocs/ai/specs/features/.history/conversation-body-parity/plan.md` (S6 AC 47-49) and `workdocs/ai/specs/features/.history/chat-screen-adjustments` - archived approval dock criteria and delivered chat baseline
- `workdocs/ai/tasks/BUG-21-12-2026-03-04-lane3-workspace-scope-and-custom-catalogue/REPORT.md`, `evidence/REPRO.md`, `evidence/PROPOSALS.md` - folded lane3 analysis, reproduction and baseline
