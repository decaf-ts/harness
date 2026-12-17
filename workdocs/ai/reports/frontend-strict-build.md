# Frontend strict build report

- Files changed (14): esbuild.config.mjs; chat/{chat.page.ts,chat.page.html,session-involvement.ts,session-panel/session-panel.component.ts,session-panel/session-trajectory.ts}; settings/{settings.page.ts,settings.support.ts}; terminal/terminal.page.html; usage/harness-budget-editor.component.{ts,html}; utils/translate-params.pipe.ts (new); src/shared/session/{models.ts,projections.ts}.
- Non-mechanical: TranslateParamsPipe mirrors DecafTranslatePipe because its typings declare `...args: []` (4 template TS2554); peer-dedup skips directory resolutions; terminal notice narrowed via `@if (...; as noticeText)`; 52 TS4111 fixed with bracket access in the shared session fold (behaviour unchanged).
- `cd src/frontend && npx ng build`: bundle generation complete (4.7s, 0 ERROR, output dist/client), but the CLI process never terminates after printing "Output location" (exit 124 under `timeout 590`). Pre-existing: a build started 1h46 before these edits hangs identically, with its esbuild service child alive.
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: exit 2, 7 TS6059 only (rootDir src/frontend vs path-mapped `../shared/*` and `plugins/creator/src/*`) — unfixable without tsconfig edits, listed not fixed.
- Root `npx tsc -p tsconfig.json --noEmit`: exit 0 (src/shared still compiles for the backend).
- STATUS line below reflects the hang; no tsconfig, angular.json or upstream file touched.

STATUS: BLOCKED - ng build completes with 0 errors but the process never exits (timeout 590s -> 124); builder hang predates these edits
