# REPORT: workspace chat session scope and custom provider catalogue

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

Sources: workdocs/ai/artifacts/BUG-21-12-2026-03-workspace-chat-session-is-created-withou.md, workdocs/ai/artifacts/BUG-21-12-2026-04-custom-provider-offers-catalogue-models.md. Route: bug. Worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`, lane tag lane3.

## Playbook
bug-fix. small-fix does not fit: two bugs with one shared frontend file, a shared core contract change, and live browser plus API proof.

## Reproduction
evidence/REPRO.md: both reproduced at base cf7d325 with the real model (`custom`/`pdm`, env loaded into the API process only). BUG-03 reproduced twice (Runs 1-2, reset by reload); BUG-04 reproduced in Run 3 (`/ai/providers` and empty-model session default) and in the picker during Runs 1-2.

## Hypotheses
- H1 (BUG-03, unscoped session): KEPT. `POST /sessions` request body has no `workspaceId`; response and `GET /sessions` carry `workspaceId: null`; `GET /workspaces` `sessionIds` stays `[]`. Code: `harness-agent-chat.transport.ts:57` → `harness-api.client.ts:1024-1040` → `createSession({ sessionId, title })`; server already accepts/attaches when given (`SessionsApiService.ts:213-259`).
- H2 (BUG-03, sidebar stale): KEPT. After the turn, transcript has the reply but sidebar still says `No Historic Yet`; `HarnessWorkspaceSessionsList` self-loads once (`harness-workspace-sessions-list.component.ts:251`) and `WorkspaceService`'s post-turn `loadSessions` (`workspace.service.ts:312-324`) does not reach it.
- H3 (BUG-03, reload loses chat): KEPT. `newSession` navigates with `sessionId: null` (`workspace.service.ts:430-442`) and a direct send never writes the session id in the route; reload runs `applyRouteSelection` with no `sessionId` and resets. The reopen path with `?sessionId=` works (cross-check: `GET /sessions/:id/events` 200, transcript shown).
- H4 (BUG-04, custom catalogue): KEPT. `/ai/providers` returns custom `models: ["deepseek-flash","deepseek-v4-pro"]`, `defaultModel: "deepseek-flash"` despite `HARNESS__LLM__MODEL=pdm`; with an empty model `POST /sessions` persists `model: "deepseek-flash"`. Code: `LlmSelector.ts:69-99`, `models.ts:54-59`, `LlmService.ts:419-424`.
- H5 (BUG-04, picker default): KEPT. Selector trigger is `deepseek-flash`; provider menu lacks Custom because `modelsOf` (`workspace.service.ts:138-168`) dedupes by model id and puts deepseek first; `loadModels` takes `models[0]` (`:555-566`); message body carries `"provider":"DeepSeek","model":"deepseek-flash"`.
- H6 (BUG-04, server ignores message selection): KEPT as a fact but OUT OF SCOPE — already filed as `TICKET-20-12-2026-01`; the server uses the session's stored model (`SessionsApiService.sendMessage`), which is why the repro turn still succeeded on `pdm`.
- H7 (BUG-03, API rejects scope): DROPPED. `SessionsApiService.create` validates and attaches a supplied `workspaceId` (`:213-259`); `GET /workspaces/:id/branch` works; no server change needed.

## Decision
Proposals in evidence/PROPOSALS.md; planner runs on a subagent entry (no subagent of its own started), so the proposals were written by the planner. Chosen: **P2 (at the boundary)** for both bugs.

### BUG-21-12-2026-03 (workspace chat session)
1. **Transport passes the workspace id when creating the session.** `HarnessAgentChatTransport.send` (`src/frontend/src/app/transport/harness-agent-chat.transport.ts`) resolves `this.workspace()?.activeWorkspaceId()` (the transport already gets `WorkspaceService` lazily via the injector, `:128-133`) and calls `this.api.ensureSession(sessionId, titleOf(request.message), workspaceId ?? undefined)`.
2. **`ensureSession` forwards the scope.** `HarnessApiClient.ensureSession(sessionId, title?, workspaceId?)` (`src/frontend/src/app/services/harness-api.client.ts:1024-1040`) includes `...(workspaceId ? { workspaceId } : {})` in `createSession({ sessionId, title, ... })` (signature already accepts `workspaceId`, `:861-870`). Update the JSDoc of both methods.
3. **Sidebar reacts to the page's sessions.** `HarnessWorkspaceSidebarComponent` (`src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts`) adds an `effect` that reads `this.page.sessions()` and, in `untracked`, calls `this.sessions()?.refresh()` when the list `viewChild` is present. The reusable list component keeps its contract; no change to `harness-workspace-sessions-list.component.ts`.
4. **The route mirrors the active chat session (single writer: WorkspaceService).** In `src/ui/harness/workspaces/workspace.service.ts`:
   - `newSession()` navigates with the new session id (`await this.navigateToRoute(workspaceId, sessionId)`) instead of `null`, so a reload reopens it; update its JSDoc.
   - `sendMessage()`: when not running and `this.activeSessionId()` is null (user typed in the fresh workspace chat without pressing New session), adopt `this.chat.sessionId` as the active session (`activeSessionId.set`, `addTab({ sessionId, title: '' })`) and `await this.navigateToRoute(this.activeWorkspaceId(), sessionId)` before `this.chat.send(...)`. `applyRouteSelection` then sees `sessionId === activeSessionId` and does not reset the chat. Reload reopens through the existing `openSessionInternal` → `loadTranscript` path.
   - Do NOT auto-open the workspace's last session on a bare `/workspace/<id>` route: it would conflict with New session and change fresh-entry behaviour.

### BUG-21-12-2026-04 (custom provider catalogue + picker default)
1. **`src/shared/llm/decorators.ts`:** add optional `active?: boolean` to `LlmProviderDescriptor` (JSDoc: set on the `GET /ai/providers` list for the provider selected at boot, so clients default to its model); change `LlmProviderOptions` to `Omit<LlmProviderDescriptor, "pluginId" | "active">`.
2. **`src/shared/llm/models.ts`:** remove `custom` from `DEFAULT_MODEL_FOR` (keep `deepseek: "deepseek-flash"`); update the JSDoc (custom has no catalogue default; it comes from configuration).
3. **`src/core/llm/LlmService.ts`:** remove `custom` from `DEFAULT_LLM_MODELS`; update the JSDoc of `DEFAULT_LLM_MODELS` (lines ~411-424).
4. **`src/core/llm/LlmSelector.ts`:**
   - `builtinProviders()`: `custom` starts with `models: []` and no `defaultModel` (no DeepSeek catalogue).
   - Add one private helper (e.g. `refreshCustomProvider()`) that rebuilds the built-in `custom` entry's `models` and `defaultModel` from, in order, de-duplicated and trimmed: `this.config.model` when ready and `this.config.provider === "custom"`; `this.providerOverrides.get("custom")?.defaultModel`; `this.defaultSelection?.model` when its provider is `"custom"`; `resolveLlmConfig("custom").model` (which now returns `""` unless a custom model is configured in the environment — env provider must be `custom` for `HARNESS__LLM__MODEL`, or legacy `LLM__MODEL`). If the list is empty, delete `defaultModel`; otherwise `defaultModel = models[0]`. Do not touch a `custom` entry replaced by a plugin (`entry.create` undefined → return).
   - Call the helper from `providers()`, `models()`, `providerDescriptor()`, `defaultSelectionProblem()`, `resolveSelection()`, `setDefaultSelection()`, `selectProvider()` and `initialize()` before reading the `custom` entry (or whenever those read `registered.models`/`defaultModel`), so all of them see the same list. Existing generic fallback logic stays.
   - `providers()`: mark the active provider `active: true` on its descriptor only when the id matches `this.ready ? this.config.provider : resolveConfiguredLlmProvider()`. Update the JSDoc.
   - `LlmSelector.ts` is a class: keep one source of truth for the custom list; no static `deepseek-flash` fallback for `custom` anywhere.
5. **`.env.template`:** fix the `HARNESS__LLM__MODEL` comment: `deepseek` defaults to `deepseek-flash` when empty; `custom` has no default model and requires this value (never `deepseek-flash`).
6. **`src/ui/harness/workspaces/workspace.service.ts` → `modelsOf()`:** order the active provider's models first (stable sort on `provider.active === true`) before flattening and the existing id dedupe, so `loadModels()`'s `models[0]` is the active provider's default model (`pdm` on `custom`). Keep `isDefault` per provider as today. Update `modelsOf` JSDoc (it is a file-local helper; document the ordering in the service/README if needed).
7. Behaviour when `custom` is active with no configured model: list `models: []`, no `defaultModel`, no new boot error (flag below).

### Flagged decisions (never stop the flow)
- DECISION FLAGGED FOR REVIEW: include BUG-21-12-2026-04 (API/core change) in lane3 vs defer under the handoff rule "API problems become tickets; frontend problems are fixed" — the lane dispatch names both bugs in one task folder and the owner is asleep; both are planned.
- DECISION FLAGGED FOR REVIEW: additive `active?: boolean` on `LlmProviderDescriptor` (and active-provider-first ordering in `modelsOf`) vs reordering `/ai/providers` server-side or returning a new response shape — additive marker keeps `order` semantics and is backwards compatible.
- DECISION FLAGGED FOR REVIEW: custom models = configured model first + `providerOverrides["custom"].defaultModel` + `defaultSelection` for custom (deduped) vs env model only — lets operator overrides/default selection add models; configured model stays first/default.
- DECISION FLAGGED FOR REVIEW: reload reopens via `?sessionId=` mirrored in the route vs auto-opening the workspace's last session on `/workspace/<id>` — keeps a bare workspace entry blank and reuses the verified reopen path.
- DECISION FLAGGED FOR REVIEW: `custom` with no configured model lists no models and keeps boot permissive (empty model) vs failing boot with `ConfigurationError` — no new boot failure introduced; `.env.template` documents the requirement.
- DECISION FLAGGED FOR REVIEW: one task folder for both bugs named `BUG-21-12-2026-03-04-lane3-workspace-scope-and-custom-catalogue` vs one per bug — lane dispatch asked for one task folder and the folder name carries the lane tag.
- DECISION FLAGGED FOR REVIEW: full test suite not run locally as a gate — it takes ~18 min, requires building all plugin workspaces, and fails at base with 27 suites (`BUG-21-12-2026-10`); CI runs the full suite; affected suites + typecheck + builds are the gates.

## Files to change
- src/shared/llm/decorators.ts
- src/shared/llm/models.ts
- src/core/llm/LlmService.ts
- src/core/llm/LlmSelector.ts
- .env.template
- src/ui/harness/workspaces/workspace.service.ts
- src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts
- src/frontend/src/app/services/harness-api.client.ts
- src/frontend/src/app/transport/harness-agent-chat.transport.ts
- tests/unit/core/llm/selector.test.ts
- PARITY.md
- src/ui/harness/workspaces/harness-workspace-chat/README.md
- workdocs/ai/tasks/BUG-21-12-2026-03-04-lane3-workspace-scope-and-custom-catalogue/REPORT.md
- workdocs/ai/tasks/BUG-21-12-2026-03-04-lane3-workspace-scope-and-custom-catalogue/evidence/REPRO.md
- workdocs/ai/tasks/BUG-21-12-2026-03-04-lane3-workspace-scope-and-custom-catalogue/evidence/PROPOSALS.md

The list guides, it does not restrict: a file changed outside it is recorded in this file as a `DECISION FLAGGED FOR REVIEW` with the path and why. `IMPLEMENTER-PROMPT.md` and `REVIEWER-PROMPT.md` are git-ignored (never committed).

## Commits
Under `DECAF-895`, by explicit path (`git commit -- <paths>`), no AI attribution line, never push:
1. `DECAF-895 test(llm): reproduce the custom provider catalogue from configuration` — `tests/unit/core/llm/selector.test.ts` only; failing at base for the intended reason.
2. `DECAF-895 fix(llm): scope the custom provider catalogue to its configured model` — `src/shared/llm/decorators.ts`, `src/shared/llm/models.ts`, `src/core/llm/LlmService.ts`, `src/core/llm/LlmSelector.ts`, `.env.template`, `PARITY.md` (provider rows).
3. `DECAF-895 fix(workspace): scope chat sessions to the workspace, reopen them on reload and default the picker to the active model` — `src/frontend/src/app/services/harness-api.client.ts`, `src/frontend/src/app/transport/harness-agent-chat.transport.ts`, `src/ui/harness/workspaces/workspace.service.ts`, `src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts`, `PARITY.md` (workspace chat rows), `src/ui/harness/workspaces/harness-workspace-chat/README.md`.
4. `DECAF-895 docs: record the workspace chat and custom provider catalogue delivery` — the task folder files (`REPORT.md`, `evidence/REPRO.md`, `evidence/PROPOSALS.md` and any `evidence/after-*.md`). Prompts ignored.

## Baseline gates (measured at base cf7d325 in a `git archive HEAD` copy)

| Gate | Command | Base result | Time |
| --- | --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors | 3.0 s |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 2, 345 errors, all `TS6059` (rootDir, pre-existing), 0 others | 3.0 s |
| Root build | `npx build-scripts --dev` | exit 0 | 26.1 s |
| Frontend build | `cd src/frontend && npx ng build --configuration development --output-path <scratch>` | exit 0 | 15.2 s |
| ESLint root | `npx eslint <changed files>` | exit 0, no issues | ~1 s |
| ESLint frontend config | `cd src/frontend && npx eslint <file>` | crash: `ERR_MODULE_NOT_FOUND: Cannot find package 'angular-eslint'` (`BUG-20-12-2026-02`) | — |
| LLM + default-model unit suites | `npx jest --config jest.config.cjs --testPathPatterns="tests/unit/core/(llm/.*\|agent/agent-default-model)\.test\.ts"` | 12 suites, 118 tests passed | 2.3 s |
| Server provider + session default-model | `npx jest --config jest.config.cjs --testPathPatterns="tests/integration/server/(ai-providers-routing\|session-default-model)\.test\.ts"` | 2 suites, 6 tests passed (boots `lib`, so after `npx build-scripts --dev`) | 3.6 s |
| Frontend transport integration | `tests/integration/frontend/harness-agent-chat-transport.test.ts` | fails at base: `Library already @decaf-ts/ui-decorators registered with version 1.8.2` (and `@harness/ui` unresolved outside the worktree symlink); listed as pre-existing failing in `BUG-21-12-2026-10` | — |
| `src/ui` specs | `src/ui/**/*.spec.ts` | do not run at base (`TICKET-20-12-2026-04`) | — |
| Full suite | `npm run test:all` | not run: ~18 min, needs every plugin workspace built, 27 pre-existing failing suites (`BUG-21-12-2026-10`); CI runs it | — |
| Live proof | `evidence/REPRO.md` | broken in both bugs (Runs 1-3) | — |

## Complexity
Score: 6/10. 8 code/config files plus 2 test/doc files; two bugs in one task; shared core contract change (`LlmProviderDescriptor` additive `active`, `custom` catalogue driven by config) with consumers outside the task (server `/ai/providers`, providers plugin default selection, agent default model registry, routing, CLI, workspace picker); frontend transport/service/sidebar changes; live real-model browser proof required; no data migration, no breaking one-way door.

## Regression test
required: `tests/unit/core/llm/selector.test.ts` — guards BUG-21-12-2026-04's API contract: `custom` lists only its configured model(s) (configured first) and makes the configured model its default; unconfigured `custom` lists no DeepSeek catalogue models; the active provider descriptor carries `active: true`. Written first in its own failing commit (`test(llm): ...`), fails at base, passes at head.
not needed for BUG-21-12-2026-03: no cheap local test path at base — `src/ui` specs do not run (`TICKET-20-12-2026-04`) and `tests/integration/frontend/harness-agent-chat-transport.test.ts` fails at base from duplicate decaf metadata / `@harness/ui` resolution (`BUG-21-12-2026-10`). The check is the live REPRO browser run (workspaceId in `POST /sessions`, sidebar row, `?sessionId=`, reload shows the conversation), plus frontend typecheck and build.

## Out of scope (already filed)
- `TICKET-20-12-2026-01`: the composer-selected model does not reach the turn (server ignores `provider`/`model` in `POST /sessions/:id/messages`). Observed again in Runs 1-2; not duplicated.
- `BUG-20-12-2026-02`: frontend eslint config crashes on missing `angular-eslint`; not fixed here.
- `BUG-21-12-2026-10`: full integration suite needs every plugin workspace built; not fixed here.
- An existing unscoped session reopened by URL is not retroactively re-scoped on send (only new sessions get the scope); not in the bug's flow.

## Tokens
- planner: not available

PLANNER: DONE
