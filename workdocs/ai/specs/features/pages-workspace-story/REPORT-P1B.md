# P1B — Workspace story follow-up (X1–X7)

Branch `refactoring`, main checkout, after merge `491e7947`. Code commit: `2ba5caf` (`DECAF-895 fix(storybook): close turns and answer the remaining Workspace routes`). No server on 6006/3480/4210/6007 was stopped or started. `workdocs/ai` was not committed and `tests/unit/structure/plugin-structure.test.ts` was not touched.

## X1 — Fork showed "Working for 285901s" and an open last turn

**Cause.** `WorkspaceMockServer.forkSession` copied events up to the message event only, so the last copied event was inside a turn (no `turn/end`). `rewindSession` copied events before the retracted user message, which for the first turn also kept `turn/start` and `step/start` of the removed turn.

**Fix.** `forkSession` now copies through the closing `turn/end` of the matched turn; `closeLastTurn` appends a synthetic `turn/end` (`status: 'done'`, same turn id and usage) when a copied prefix still stops inside a turn. `rewindSession` copies only through the last `turn/end` before the retracted message (empty when the first turn is rolled back), so no open turn remains. `workspace-mock-server.spec.ts` proves fork by user message and by assistant message (6 events, last `turn/end`, `boundarySeq` 5), rollback of turn 2 (6 events, last `turn/end`) and rollback of turn 1 (empty).

## X2 — Browser panel view routes had no answer

**Cause.** The base mock answered `/browser/view/:id/stream` as an empty SSE stream (generic `*/stream`), so the panel never received `no-chrome`; `POST /browser/view/:id/open|resize|live` had no route and answered 404.

**Fix.** In `WorkspaceMockServer.openPluginStream`, `GET /browser/view/:id/stream` now sends one SSE `error` event `{ t: 'error', code: 'no-chrome', message, noChrome }` using the same `IBrowserNoChromeInfo` as `/browser/chrome/status` and closes the stream; the browser feed maps that to close 4503 and the panel shows its no-chrome screen. `POST /browser/view/:id/<command>` answers `{ ok: true }` for `open`, `resize` and `live`. `workspace-mock-server.spec.ts` reads the stream error frame and posts all three commands.

## X3 — Session info zeros and "No providers yet"

**Cause.** `WorkspaceMockServer` overrode `GET /ai/cost` with `[]`, and the base `GET /ai/cost/totals` returned zeros. `GET /providers` listed no row although the chat used the mock Demo provider.

**Fix.** Cost rows are now built from the durable session events (`assistant/message` payload `usage`, `stepId`, `provider`, `model`, `ts`): one row per assistant message with `inputTokens`, `outputTokens`, `totalTokens`, `stepId`, `provider: 'demo'`, `model: 'demo-large'`, `currency: 'USD'`, and a deterministic cost (`$3/M` input, `$15/M` output, the mock has no billing record). `GET /ai/cost?sessionId=` returns those rows; `GET /ai/cost/totals?sessionId=` aggregates the same rows (globally when no `sessionId`): cost, input tokens, output tokens and calls. `GET /providers` now lists the Demo provider (`id: 'demo'`, `label: 'Demo'`, `protocol: 'openai-completions'`, model `demo-large`, enabled, no credential). `workspace-mock-server.spec.ts` proves 4 rows for the sales report, nonzero token/cost totals matching the rows, and the Demo provider row.

## X4 — Bare `#/settings` opens Memory instead of General

**Application bug; not changed.** `src/frontend/src/app/components/settings-menu/settings-menu.component.ts` sets `DEFAULT_PLUGIN = 'memory'` (line 107) and `syncMain()` calls `loadMain(plugin ?? DEFAULT_PLUGIN)` (line 260); `pluginFromUrl('/settings')` returns `null` for the bare route and the default does not read the catalogue order (`this.entries()`, where General is first). Written as `workdocs/ai/artifacts/BUG-24-12-2026-08-bare-settings-route-opens-memory.md`. The mock does not affect this path.

## X5 — Visiting Settings persists the collapsed sidebar

**Application bug; not changed in the app.** `RootShellComponent` skips `saveSidebar()` only when `menuHeader()` is set; on Settings `menuHeader()` is null, so the library `DcfIMenuComponent.handleNavigationEnd()` auto-collapses the desktop rail and emits `collapsedChange`, which `saveSidebar()` persists as `{"collapsed":true,"fixed":false}` in `harness.shell-sidebar.v1`. `PageSlotsService.publishLeftComponent()` and the root shell boot restore that stored state on Workspace entry, so Workspace opens as the rail without the session list. Written as `workdocs/ai/artifacts/BUG-24-12-2026-09-visiting-settings-persists-collapsed-workspace-sidebar.md`.

**Story mitigation.** `mock-app.ts` clears `harness.shell-sidebar.v1` once in the environment initializer and on every `NavigationStart` (one comment naming BUG-24-12-2026-09), so the mock page starts clean and returns to Workspace expanded. `mock-app.spec.ts` adds a check that a stored collapsed choice is ignored on boot (`NgxMenuService.collapsed() === false`, `fixed() === true`).

## X6 — Terminal ready line printed after the prompt

**Cause.** The attach route sent the replay prompt first and then the `data` event "Mock terminal ready. Type a command.", so it appended after `$` as typed text.

**Fix.** Attach now sends one `replay` payload containing `Mock terminal ready. Type a command.\r\n` followed by the prompt line; the separate `data` event was removed. `workspace-mock-server.spec.ts` reads the SSE `replay` frame and asserts the exact text order.

## X7 — `stories.spec.ts` did not scan `src/frontend/src/app/pages`

**Fix.** `src/frontend/src/stories.spec.ts` imports `./app/pages/workspace/WorkspacePageModel.stories`, adds it to `FILES`, and scans `src/frontend/src/app/pages` with `storyFiles` alongside `src/ui` and `plugins/*/src/ui`.

It cannot mount in the AOT story harness: its `meta.component` is the decorated page model `WorkspacePageModel`, not an Angular component, so `declareComponent` imports it as an NgModule and Angular rejects it (`Unexpected value 'WorkspacePageModel2' imported by the module 'StorybookComponentModule'`). It is listed in `NEEDS_BROWSER` with that true reason and points to `mock-app.spec.ts`, which boots the same real application with `WorkspaceMockServer` and covers the page in jsdom.

## Gates

- `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/plugins/gen-ui/story-sessions.test.ts` — PASS (3 tests).
- `npm run test:frontend -- ../../ui/stories/pages/mock-app.spec.ts` — PASS (5 tests; one added for X5 clean sidebar).
- `npm run test:frontend -- ../../ui/stories/pages/workspace-mock-server.spec.ts` — PASS (4 tests: X1, X2, X3, X6).
- `npm run test:frontend -- src/stories.spec.ts` — PASS (448 passed, 3 skipped; the Workspace story is skipped through `NEEDS_BROWSER` with the reason above and `mock-app.spec.ts`).
- `npx vitest run tests/unit/structure` — PASS (29 files, 307 tests). `tests/unit/structure/plugin-structure.test.ts` was not edited.
- `npm run storybook:types` — PASS.
- `cd src/frontend && npx ng run harness-client:build-storybook` — PASS, output in `dist/storybook` (existing warnings: large chunks and `WorkspacePageModel.ts` both statically imported by the story and dynamically by `AppRoutes.ts`).
- `cd src/frontend && npx ng build --configuration development` — PASS, output in `dist/client2`.
- `npx eslint src/ui/stories/pages/workspace-mock-server.ts src/ui/stories/pages/mock-app.ts src/ui/stories/pages/mock-app.spec.ts src/ui/stories/pages/workspace-mock-server.spec.ts src/frontend/src/stories.spec.ts .storybook` — PASS (`ESLint: No issues found`).
- `graphify update .` — run before commit; `graphify-out/` is gitignored, so nothing staged.

## What has no proof

- Visual walk in Storybook/browser of X1–X3, X5 and X6: the routes and stream payloads are covered by the new specs; the owner's walk is still the visual proof.
- X4 and X5 in the real application remain open as bug reports, per instruction; the story carries the clean-sidebar mitigation only.

## Tokens

- Implementer: not available (harness exposes none in this run; never estimated).

STATUS: DONE
