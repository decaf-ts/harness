# PROPOSALS — workspace chat session scope + custom provider catalogue (BUG-21-12-2026-03 + BUG-21-12-2026-04)

Input: [REPRO.md](REPRO.md) (confirmed at runtime). Causes C1-C5 are taken as given; this file does
not re-investigate them and does not pick a proposal.

## Causes taken as given

- **C1 (BUG-03, session created unscoped):** `HarnessAgentChatTransport.send`
  (`src/frontend/src/app/transport/harness-agent-chat.transport.ts:57`) calls
  `api.ensureSession(sessionId, titleOf(message))`; `HarnessApiClient.ensureSession`
  (`src/frontend/src/app/services/harness-api.client.ts:1024-1040`) calls
  `createSession({ sessionId, title })` and never passes `workspaceId`, although
  `createSession` and `POST /sessions` accept it and `SessionsApiService.create` attaches the
  session to the workspace (`src/server/services/SessionsApiService.ts:213-259`).
- **C2 (BUG-03, sidebar stale):** `HarnessWorkspaceSessionsList`
  (`src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.ts:251`)
  self-loads `workspaces` + `sessions` once at construction and on manual `refresh()`; the page's
  `WorkspaceService` reloads its own `sessions` signal after a turn (`workspace.service.ts:312-324`)
  but nothing tells the list.
- **C3 (BUG-03, reload empties chat):** `WorkspaceService.newSession`
  (`workspace.service.ts:430-442`) navigates with `sessionId: null`, and a send from a fresh
  workspace page never puts the generated `chat.sessionId` in the route either. Reload then runs
  `applyRouteSelection` (`:593-623`) with no `sessionId` and resets the chat. The `?sessionId=`
  reopen path itself works (REPRO.md Cross-check).
- **C4 (BUG-04, custom catalogue/default):** `LlmSelector.builtinProviders`
  (`src/core/llm/LlmSelector.ts:69-99`) gives `custom` the DeepSeek `LLM_MODEL_CATALOG` and
  `DEFAULT_MODEL_FOR.custom = "deepseek-flash"` (`src/shared/llm/models.ts:54-59`,
  `src/core/llm/LlmService.ts:419-424`); the configured `HARNESS__LLM__MODEL` is not in the list or
  the default. With no model configured, sessions on `custom` persist `deepseek-flash`.
- **C5 (BUG-04, picker default):** `GET /ai/providers` (`src/server/controllers/ai.controller.ts:35-38`
  → `LlmSelector.providers()`) carries no active-provider signal; `WorkspaceService.modelsOf`
  (`workspace.service.ts:138-168`) flattens providers in `order` (deepseek 0 first) and dedupes by
  model id (dropping custom's duplicate ids), and `loadModels` (`:555-566`) selects `models[0]` →
  the picker shows and sends DeepSeek `deepseek-flash`.

Common to both bugs: the browser proof runs on the real model through the `custom` provider env
(`pdm`); no mock provider. `POST /sessions/:id/messages` ignoring the per-message selection is a
separate open artifact (`TICKET-20-12-2026-01`) and stays out of scope.

---

## BUG-21-12-2026-03 — workspace chat session scope + reload

### P1 — minimal and local (smallest change at the point of the symptom)

- **C1:** In `WorkspaceService.sendMessage`, after handing the message to the chat, call
  `api.setSessionContext(sessionId, { workspaceId: this.activeWorkspaceId() })` (the client method
  already exists, `harness-api.client.ts:1046-1059`). Transport and `ensureSession` stay
  unchanged.
- **C2:** After that call, tell the sidebar to reload through a new method/ref on the sidebar
  component (or call the list's `refresh()` through a `viewChild`).
- **C3:** In `newSession` keep `sessionId` in the route (`navigateToRoute(workspaceId, sessionId)`);
  in `sendMessage` navigate to the generated `chat.sessionId` after the send.

### Footprint

- Files: `workspace.service.ts` (needs `HARNESS_WORKSPACE_API` extension for `setSessionContext` in
  `workspace-api.ts` + `HarnessApiClient` already has it), `harness-workspace-sidebar.component.ts`
  (or its host), plus `workspace-api.ts`. 3-4 files.
- Blast radius: workspace page service; every send in a workspace page.

### Pros

- No change to the transport or `HarnessApiClient.ensureSession`.
- Reuses the existing `POST /sessions/:id/context` route and validation.

### Cons

- Two requests on first send (`POST /sessions` then `POST /sessions/:id/context`), with a window
  where the session exists unscoped; if the context call fails the session stays unscoped and the
  chat keeps working silently.
- Fixes the symptom in the page service rather than at the call that creates the session; a second
  chat host repeats the gap.
- `WorkspaceApi` contract grows a method only for this page.

### Risk

Low-medium. Needs the context call failure path handled (or accepted); the live scenario must show
the session attached before the sidebar reload.

---

### P2 — at the boundary (fix where the data or the call enters the system)

- **C1:** The session is created at the transport boundary: `HarnessAgentChatTransport.send` reads
  the active workspace from `WorkspaceService` (already reached through the injector for
  `recordLiveFrame`, `harness-agent-chat.transport.ts:128-133`) and passes it to
  `api.ensureSession(sessionId, title, workspaceId)`, which forwards `workspaceId` to
  `createSession`. The server's existing validation + workspace attach (`SessionsApiService.create`)
  runs in the same request as session creation — one request, no unscoped window.
- **C2:** The sidebar wrapper (`HarnessWorkspaceSidebarComponent`) reacts to the page's `sessions`
  signal and calls the list's existing `refresh()` (it already owns the `viewChild` and calls
  `page.init()`); the reusable `HarnessWorkspaceSessionsList` keeps its self-loading contract and
  no public API change.
- **C3:** `WorkspaceService` stays the single route writer: `newSession` mirrors the new session id
  in the route (`navigateToRoute(workspaceId, sessionId)`), and `sendMessage` adopts the generated
  `chat.sessionId` as active session (signal + tab) and navigates with it before sending when no
  session is active. Reload reuses the already-working `applyRouteSelection` → `openSessionInternal`
  → `loadTranscript` path.

### Footprint

- Files: `harness-agent-chat.transport.ts`, `harness-api.client.ts`, `workspace.service.ts`,
  `harness-workspace-sidebar.component.ts` = 4 code files (+ `README.md` updates).
- Blast radius: every `HarnessAgentChatTransport.send` in the app (one host today, both routes);
  the workspace page's session/route selection; the sidebar list refresh (one extra load when the
  page's sessions signal changes).

### Pros

- Session scope is written by the same `POST /sessions` that creates the row; no extra request and
  no unscoped window.
- Reuses `createSession`'s existing `workspaceId` field, server `resolveContext`/`attachSession`,
  the existing `?sessionId=` reopen path and the list's existing `refresh()`.
- The reusable sessions-list component keeps its public contract.
- One writer (WorkspaceService) for the active selection and route.

### Cons

- The transport gains a dependency on the active workspace signal (`WorkspaceService`), which
  couples the transport to the workspace page — for other hosts (`/chat` draft) the workspace may
  be absent and the session stays unscoped (current behaviour).
- The sidebar wrapper issues one extra `GET /workspaces` + `GET /sessions` whenever the page's
  sessions signal changes (after each turn). Acceptable; debouncing is not needed with one host.
- An existing unscoped session reopened by URL is not retroactively re-scoped on the next send
  (only newly created sessions get the scope). Out of the reported flow; session-context API remains
  available for a later ticket.

### Risk

Low. Each change is small, reuses existing contracts, and the live REPRO proves the whole chain.

---

### P3 — structural (removes the whole class of failure)

- **C1 class:** Pass the workspace scope through the chat request contract
  (`AgentChatTransportBody` / `AgentChatService.requestBody`) from the host instead of the
  transport injecting `WorkspaceService`; the transport contract gains a `workspaceId` field every
  host can supply.
- **C2 class:** Make the sidebar list consume the page's `workspaces`/`sessions` signals (single
  data source in `WorkspaceService`, remove the list's independent self-load) or add a
  revision input the page owns; then no manual refresh can ever diverge.
- **C3 class:** Extract a route↔active-session binding service (the `WorkspaceSelectionService`
  noted in the `WorkspaceService` `FUTURE SPLIT` comment) that enforces URL
  `?sessionId=` ↔ `activeSessionId` ↔ `chat.configure({ sessionId })` as one invariant, including
  reload and tab restoration.

### Footprint

- Files: `src/ui/agent` transport request types, `AgentChatService`, `HarnessAgentChatTransport`,
  `workspace.service.ts`, sessions-list component (+ its specs), sidebar, possibly a new selection
  service: 6-9 files + specs.

### Pros

- The transport contract becomes host-agnostic and any future chat host passes scope.
- One owner for session data and one invariant for route/chat binding.
- Eliminates the class of "sidebar/picker disagree with the page" and "URL loses the session".

### Cons

- Changes `AgentChatService`/transport request types in `src/ui/agent` (shared by other chat hosts
  and demo/storybook fixtures).
- The reusable sessions-list component loses its self-loading contract; consumers relying on it
  must inject the page store.
- Largest diff and risk relative to two bugs; better as a follow-up ticket.

### Risk

Medium-high (shared chat types + list component contract). Not justified for this bug pair.

---

## BUG-21-12-2026-04 — custom provider catalogue and picker default

### P1 — minimal and local

- **C4:** In `builtinProviders()`, give `custom` an empty model list and no default; in
  `publicDescriptor` (or `providers()`) inject the env model from
  `resolveLlmConfig("custom").model` as the only model/default. Drop `DEFAULT_MODEL_FOR.custom`
  and `DEFAULT_LLM_MODELS.custom`; update `.env.template`.
- **C5:** In `WorkspaceService.loadModels`, ignore `models[0]` and pick a model whose
  `isDefault === true`... which is DeepSeek's `deepseek-flash` first — the API still has no signal
  to tell which provider is active, so the picker cannot pick `pdm` without either a hard-coded
  provider order in the UI or guessing by `defaultModel` (ambiguous: every provider has one).

### Footprint

- Files: `LlmSelector.ts`, `models.ts`, `LlmService.ts`, `.env.template` = 4; the picker half is
  not solvable cleanly at the symptom point.

### Pros

- Smallest API diff: custom lists its configured model.

### Cons

- Does not meet the bug's proof that the picker sends `pdm`: with `custom` listed after
  `deepseek`, `models[0]` is still DeepSeek's `deepseek-flash`.
- Descriptor data is computed ad hoc in one place while `models()`, `providerDescriptor()` and
  `defaultSelectionProblem()` keep the stale static list.

### Risk

Medium: the picker proof stays failing.

---

### P2 — at the boundary (fix where the data or the call enters the system)

- **C4:** `LlmSelector` derives the built-in `custom` provider's model list and default from
  configuration in one place: configured model first (`this.config` when booted on `custom`, else
  `resolveLlmConfig("custom").model` — env model only when `HARNESS__LLM__PROVIDER` names `custom`),
  then `providerOverrides.get("custom")?.defaultModel`, then a `defaultSelection` bound to
  `custom`; de-duplicated, configured first; empty when nothing is configured. `custom`'s
  `RegisteredProvider` entry is refreshed from that source so `providers()`, `models()`,
  `providerDescriptor()`, `defaultSelectionProblem()`, `resolveSelection()`, `initialize()` and
  `selectProvider()` all see the same list. Remove `custom` from `DEFAULT_MODEL_FOR` and
  `DEFAULT_LLM_MODELS`; update `.env.template` and JSDoc.
- **C5:** Mark the active provider in the catalogue response: add optional `active?: boolean` to
  `LlmProviderDescriptor` (`src/shared/llm/decorators.ts`), set `active: true` on the descriptor
  whose id matches the active provider in `LlmSelector.providers()` (`this.config.provider` when
  ready, else `resolveConfiguredLlmProvider()`). `WorkspaceService.modelsOf` orders the active
  provider's models first (stable sort) before flattening/deduping, so `loadModels`'s `models[0]`
  is the active provider's default model (`pdm` on `custom`, `deepseek-flash` on `deepseek`) and
  the picker sends `provider: "Custom", model: "pdm"`.

### Footprint

- Files: `src/shared/llm/decorators.ts`, `src/shared/llm/models.ts`, `src/core/llm/LlmService.ts`,
  `src/core/llm/LlmSelector.ts`, `.env.template`, `src/ui/harness/workspaces/workspace.service.ts`
  = 6 code/config files (+ `tests/unit/core/llm/selector.test.ts`, `PARITY.md`, README/SKILL docs).
- Blast radius: every `LlmSelector.providers()/models()/providerDescriptor()/resolveSelection()`
  consumer (server `/ai/providers`, plugins/providers default selection, agent default model
  registry, routing provider registration, CLI `model` command) — the `custom` provider's declared
  models become configuration-driven and the descriptor gains one optional field; the model picker
  defaults to the active provider's default model.

### Pros

- Fixes both halves at the boundary where the data enters: the catalogue owns the configured
  model/default, and the catalogue carries which provider is active; the picker defaults from the
  same source.
- Additive contract change (`active?: boolean`), no response shape change; `order` keeps its
  meaning.
- `defaultSelectionProblem` rejects a stale `custom` default that is not a configured model
  (e.g. `deepseek-flash` on `custom`), so `resolveSelection` falls back to the active configured
  model instead of running a 404 model.
- Existing unit tests cover `LlmSelector`; one small test guards the new behaviour.

### Cons

- `LlmProviderDescriptor` and `LlmProviderOptions` are in `src/shared`; touching the shared
  contract reaches plugins that declare `@llmProvider` (the new field is optional and derived, so
  no plugin code needs to change; `LlmProviderOptions` omits it).
- The picker's models now depend on the API marking `active`; a client seeing an old API degrades
  to today's ordering (`models[0]`, no crash).
- A `custom` provider with no configured model now lists no models and no default (instead of
  `deepseek-flash`); the `.env.template` documents that `HARNESS__LLM__MODEL` is required for
  `custom`.

### Risk

Low-medium. Shared core change with broad but additive consumers; covered by the LLM unit suite,
the server `/ai/providers` integration test, typechecks and the live browser proof.

---

### P3 — structural (removes the whole class of failure)

- **C4 class:** Turn the provider catalogue into one dynamic descriptor store whose model lists
  are always derived from configuration/contributions/overrides by construction (no static
  `RegisteredProvider.models` snapshot), and make the `@llmProvider` decorator and `LlmProviderOverride`
  share one model-list source for every provider, not only `custom`.
- **C5 class:** Add a dedicated `GET /ai/selection` (or extend `/ai/providers` response to
  `{ providers, active: { provider, model } }`) and make the picker initialize its selection from
  the server's resolved selection instead of positional order; validate the selected model against
  the resolved selection on send.

### Footprint

- Files: `LlmSelector.ts`, `decorators.ts`, `LlmProviderOverride` handling, `ai.controller.ts`,
  `workspace.service.ts`, `harness-api.client.ts`, plugin providers, CLI model command, tests =
  10+.

### Pros

- Removes the class of provider/descriptor drift for every provider; picker selection comes from
  the resolved server selection rather than ordering.

### Cons

- Response-shape change for `/ai/providers` breaks every existing consumer (`api.aiProviders`
  typed array, settings registry, tests) — a one-way door for the REST contract.
- Larger diff than the bug pair justifies; `TICKET-20-12-2026-01` (per-message model selection)
  is the natural home for a resolved-selection endpoint.

### Risk

High relative to the bugs. Not justified now.

---

## Side by side

| | P1 minimal | P2 boundary | P3 structural |
|:--|:--|:--|:--|
| Files (code) | 3-4 (BUG-03) + 4 (BUG-04) | 4 (BUG-03) + 6 (BUG-04) | 6-9 + 10+ |
| Fixes picker default to `pdm` | no (BUG-04) | yes | yes |
| Session scope in one create request | no (extra context call) | yes | yes |
| Reuses existing reopen path | partially | yes | new service |
| Public contract impact | `HarnessWorkspaceApi` extension | optional `active` on descriptor | `/ai/providers` shape |
| Risk | medium (BUG-04 proof still failing) | low-medium | high |
