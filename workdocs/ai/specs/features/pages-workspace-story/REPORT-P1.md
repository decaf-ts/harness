# REPORT P1 — story `Pages/Workspace` with the session "Sales report"

## Commits (branch `refactoring`)

- `db341dd2` DECAF-895 feat(storybook): add the Sales report session fixture
- `6cd0e487` DECAF-895 feat(storybook): add the fake harness server for the page stories
- `a804f6cf` DECAF-895 feat(storybook): boot the workspace page against the mock server
- `986fa954` DECAF-895 feat(storybook): add the Pages/Workspace story beside its page model
- `4a733b92` DECAF-895 fix(storybook): serve the icon sprite to the stories
- `6fb32ea8` DECAF-895 chore(storybook): ignore worktrees and temp scaffolds in the watcher
- `fb7874e0` DECAF-895 feat(storybook): extend the page mock for the Workspace panels
- `5824aa4b` DECAF-895 feat(storybook): answer the remaining Workspace routes and settings

No AI attribution line was added. Nothing under `workdocs/ai` was committed. The `plugins/voice` changes in the checkout belong to another session and were not touched or staged.

## Files

Created:
- `src/ui/stories/pages/session-fixture.ts` — `MockTurn`, `MockSession`, `ui`, `turnEvents`, `sessionEvents`.
- `src/ui/stories/pages/sessions/sales-report.ts` — Sales report data (four turns, four Gen UI fences).
- `src/ui/stories/pages/sessions/index.ts` — `SESSIONS`.
- `src/ui/stories/pages/mock-server.ts` — base class `MockServer` (fetch replacement, streams, sessions, live answer, core routes, `routes()` / `openPluginStream()` hooks).
- `src/ui/stories/pages/workspace-mock-server.ts` — `WorkspaceMockServer extends MockServer`: files, git, browser, voice, terminal, open-with, budget, settings/catalogue, session actions and usage routes.
- `src/ui/stories/pages/mock-app.ts` — `MockAppComponent`, `mockAppProviders(sessions, Server)`, `mockPage(Server)`.
- `src/ui/stories/pages/mock-app.spec.ts` — Vitest jsdom spec (4 cases).
- `src/frontend/src/app/pages/workspace/WorkspacePageModel.stories.ts` — story `Pages/Workspace` / `Default`.
- `tests/unit/plugins/gen-ui/story-sessions.test.ts` — jest guard proof for session fences and events.
- `workdocs/ai/artifacts/BUG-24-12-2026-07-transcript-autoscroll-stops-before-async-charts.md` — W2 finding.

Changed:
- `.storybook/main.ts` — page-stories glob; static dir for `@decaf-ts/for-angular/assets` (icons sprite); `server.watch.ignored` for `.claude/**`, `.creator-scaffold-*` and defaults.
- `.storybook/tsconfig.json` — include `../src/frontend/src/app/pages/**/*.stories.ts`; exclude `../src/ui/stories/**/*.spec.ts`.
- `tests/unit/structure/stories.test.ts` — `src/frontend/src/app/pages` in scanned folders; GU2 literal full story glob list.
- `src/frontend/src/app/pages/workspace/WorkspacePageModel.stories.ts` — new location per orchestrator; `component: WorkspacePageModel` for GU5.

## DEVIATIONS FROM THE PLAN

- **Story location and meta component.** The story lives at `src/frontend/src/app/pages/workspace/WorkspacePageModel.stories.ts` (orchestrator change). `meta.component` is `WorkspacePageModel`, not `MockAppComponent`, so GU5 stays unchanged (the file sits beside the class it shows). Rendering is still `mockPage(WorkspaceMockServer)` with `<harness-mock-app [url]>`.
- **`provideIonicAngular()` in `mockAppProviders`.** Added next to `provideRouter` so `ion-router-outlet` receives its own input binder in the Storybook/test bundle; without it route data did not reach the page inputs (page rendered empty). The application library's `provideDecafPageTransition()` lives in a separate module copy in that bundle, like `preview.ts` already provides Ionic itself. In the Angular application build there is one copy.
- **Mock server as a base class.** Per owner decision `mock-server.ts` is the base `MockServer` class and `workspace-mock-server.ts` extends it for plugin routes. Base has no plugin routes; the subclass has no `any` and uses the types published by each plugin's `*/shared` (and core `@decaf-ts/harness/shared`). `/ai/budget` has no shared type (only the server model `src/backend/server/models/budget.model.ts`); `BudgetView` is declared locally in `workspace-mock-server.ts`. `WorkspaceFilesRevealResult`, `FilesExtraSummary`, etc. come from `@decaf-ts/harness-files/shared`; `TerminalInfo`, etc. from `@decaf-ts/harness-terminal/shared`; `Git*` from `@decaf-ts/harness-git/shared`; browser/voice/open-with/webhook/hooks/commands/usage/providers/memory/modlens/genui from their `*/shared`.
- **`provideRouter([], withDisabledInitialNavigation())` kept before `appConfig.providers`.** As in the plan.
- **Files read route.** Plan shorthand `/files/read` is the real route `/workspaces/:id/files/read`; implemented at the real path, plus the files-plugin routes (`/files/tree`, `/files/content`, `/files/meta`, `/files/search`, `/files/raw`, `/files/download`, `/files/open`, `/files/preview`, `PUT /files/content`, `/files/content/page`).
- **Base route state.** Base `MockServer` preserves the committed version's mutable settings (`/settings`, `/general-settings`, `/workspace-settings`, `/files/settings`, `/providers/default`).
- **Catalog override in the subclass.** Base `/plugins/ui-contributions` stays empty as committed; `WorkspaceMockServer` overrides it with the settings sections of the published settings plugins (browser, genui, memory, modlens, git, terminal, workflow) so every Settings page appears.
- **jsdom spec limits.** ApexCharts cannot draw in jsdom (`HTMLCanvasElement.getContext()` not implemented): the spec asserts the three Gen UI echart nodes, the table, the streamed fourth echart node and the doubled line-chart title, not `ngx-decaf-apex-*` elements. The apex elements are proven in Storybook/real browser. The spec also waits for the workspace data load (`!loading() && activeWorkspaceId === 'ws-ops'`) before clicking; clicking while `initialize()` is still in flight is overwritten by the initial `applyRouteSelection()` (starts a draft). Not changed in the application.

## W1–W8

- **W1 — icons.** Fixed by serving `@decaf-ts/for-angular/assets` under `/assets` in `staticDirs` (contains `icons-sprites.svg`). Needs Storybook restart to pick up `.storybook/main.ts`; owner restarts it.
- **W2 — scroll stops before end.** Finding reported in `BUG-24-12-2026-07-transcript-autoscroll-stops-before-async-charts.md`: `DcfHarnessChatConversationComponent` autoscrolls only on `messages()`/`running()` changes once in `ngAfterViewChecked`; ApexCharts grows asynchronously with no follow-up scroll/observer. Same components run in the real application, so it behaves the same. Not patched from the story.
- **W3 — unanswered routes.** All listed routes are answered in `WorkspaceMockServer`: `/open-with/apps` (and launch/launch-path), `/voice/status`, `/files/extras`, `/files/sessions/:id/quotes`, `/browser/sessions/:id/tabs`, `/ai/budget`, `/workspaces/:id/files/tree`, `/workspaces/:id/git/status`, `/git/branches` (as `/workspaces/:id/git/branches`), `/git/worktrees`, `/git/suggest` (GET + POST), with believable git branch, two commits, three changed files and diffs so Changes has content.
- **W4 — terminal.** `/terminal/live/:client` is now an SSE stream that sends `ready`, `settings`, `list`; attach returns a `TerminalInfo` and sends a `replay` prompt plus `data` "Mock terminal ready. Type a command."; input echoes and adds a new prompt on CR; resize/watch/park/close/skip-wait/pin, `/terminal/status` and `/terminal/settings` answer. Visual terminal rendering not verified in jsdom; owner walks it.
- **W5 — MOCKREQ lines.** Removed from `mock-server.ts` (and never re-added); grep finds none.
- **W6 — ram adapter warning.** The warning comes from decaf-angular `getModelAndRepository` when the renderer resolves a model with no DB adapter. `src/frontend/src/app/app.config.ts` has no `provideDecafDbAdapter`/`provideDecafEnvironment` yet (comment in the file), and the page story runs the same `appConfig.providers`; so the real application logs it too. Not mock-specific; not hidden.
- **W7 — walk with the mock.** Routes for right-panel data are answered: Session info (`/ai/cost/totals`, `/ai/budget`), Files (tree/content/page/search/meta/raw/download/preview/open/settings/extras/quotes/git marks-lines-blame/open-with apps, `/files/preview`, `/files/extras/events` stream), Terminal (above), Browser (`/browser/chrome/status` → `no-chrome`, `/browser/sessions/:id/tabs`, `/browser/settings`), Changes (git status/branches/worktrees/config/log/graph/diff/commit-diff/show/file/marks/lines/blame/suggest/preview/actions/settings), Sites and Side conversation are stubs (no HTTP). New session + message, Search sessions (client filter), model/permission menus (`/sessions/:id/settings`, `/sessions/:id/context`, `/sessions/:id/permission`, `/approvals/access`, `/approvals/session`), attach (`/attachments`, `/attachments/:id`, `/attachments/:id/content`), Fork and Roll back (`POST /sessions/:id/fork`, `POST /sessions/:id/rewind`), Settings and each page: catalogue sections, `/memory/settings`, `/genui/settings`, `/modlens/settings`, `/workflow/settings`, `/hooks/sources|settings|entries|trust`, `/webhooks/settings`, `/providers`, `/providers/default`, `/workspace-settings/pin` (+`/check`), `/branding/:target` (GET/PUT/DELETE), `/custom-commands` (+`/projects`), `/skills/library` routes, `/settings`, `/general-settings`, `/workspace-settings`, `/files/settings`, `/voice/*`, `/terminal/*`, `/git/settings`, `/browser/settings`, plugin enable/disable. **Session menu rename/pin/delete:** no UI component or route exists for session rename/pin/delete in this checkout; backend has only workspace-session archive/unarchive/pin/unpin (mock routes added). Flagged for the owner. Full browser walk by the owner still needed for visual confirmation.
- **W8 — watcher.** `.storybook/main.ts` `server.watch.ignored` adds `**/.claude/**` and `**/.creator-scaffold-*` (with `node_modules`/`.git` defaults). Committed alone in `6fb32ea8`. Needs Storybook restart.

## Next session example

Add `src/ui/stories/pages/sessions/monthly-plan.ts`:

```ts
import { ui, type MockSession } from '../session-fixture';

export const monthlyPlan: MockSession = {
  id: 'monthly-plan',
  title: 'Monthly plan',
  at: '2026-12-22T10:00:00Z',
  turns: [
    {
      ask: 'Draft the monthly plan.',
      words: ['plan', 'monthly'],
      answer: 'Here is the plan for January.' + ui({ items: [{ type: 'table', columns: ['Area', 'Owner'], types: ['text', 'text'], rows: [['Sales', 'Ana']] }] }),
    },
  ],
};
```

and add `monthlyPlan` to `SESSIONS` in `src/ui/stories/pages/sessions/index.ts`. A new page is one `*.stories.ts` beside the page model using `mockPage(SomeMockServer)`.

## Documented symbols touched (JSDoc)

- `session-fixture.ts`: `MockTurn`, `MockSession`, `ui`, `turnEvents`, `sessionEvents`.
- `mock-server.ts`: `MockServer`, `MockServerContract`, `MockServerConstructor`, `MockRouteContext`, `MockRoute`, `OpenStream`, `json`, `createMockServer` replaced by class methods/docs.
- `workspace-mock-server.ts`: `WorkspaceMockServer` and its routes.
- `mock-app.ts`: `MockAppComponent`, `mockAppProviders`, `mockPage`.
- `WorkspacePageModel.stories.ts`: module header.
- `tests/unit/plugins/gen-ui/story-sessions.test.ts`: module header.

## Tokens

- Implementer: not available (harness exposes none in this run; never estimated).

## Gates

- `tests/unit/plugins/gen-ui/story-sessions.test.ts` — PASS (3 tests).
- `src/ui/stories/pages/mock-app.spec.ts` (`npm run test:frontend -- ../../ui/stories/pages/mock-app.spec.ts`) — PASS (4 tests), no `[mock] ... has no answer` lines.
- `npm run storybook:types` — PASS.
- `cd src/frontend && npx ng run harness-client:build-storybook` — PASS, output in `dist/storybook` (Vite warning: `WorkspacePageModel.ts` also statically imported by the story; expected for a page story).
- `cd src/frontend && npx ng build --configuration development` — PASS.
- `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure` — 1 failure, 309 passed: `tests/unit/structure/plugin-structure.test.ts` fails on `plugins/voice` pending-table entries (`DcfHarnessVoiceAccelerationComponent`, `...CaptureTest`, `...Health`, `...Microphone`, `...Models`, `...Recognition`, `...Shortcut`, `...State`, `DcfHarnessVoiceCaptureBarComponent`), from the other session's voice changes (`9d3476ec`), untouched here. `tests/unit/structure/stories.test.ts` PASS (5/5).
- `npx eslint` on all written files + `.storybook/main.ts` — PASS (`ESLint: No issues found`).
- Known failure `GU32` of `chart-presets` not run (known, closed by another run).

## What has no proof

- Visual rendering in a browser of W3/W4/W7 routes: terminal prompt, Changes panel data, settings pages, Files file open, browser `no-chrome` state, session fork/rewind UI flow. Routes answer per code contracts; owner walk is the proof.
- ApexCharts elements in jsdom (canvas absent); proven in Storybook.
- `pages/workspace` story `component: WorkspacePageModel` runtime behavior in Storybook is only typechecked/built, not opened in browser here.

STATUS: DONE
