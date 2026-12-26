# Run C2 report: slices S2, S3 and S4

Branch `tmp/genui-slots-core`, worktree `genui-slots`. Not pushed, not merged.

## Commits

- `a1387529` `build(gen-ui): declare twitter-text`
- `fc5bc6a8` `refactor(gen-ui): take the generated UI out of the core UI` (S2)
- `5c0b8585` `refactor(gen-ui): one frame with the terminal look, in the plugin` (S3)
- `813ada3f` `refactor(gen-ui): draw the blocks with the library components` (S4)
- `9835bf47` `docs(gen-ui): say where the renderer components are`

## What changed and why

- S2: `GenuiActionEvents` moved to `src/ui/harness/workspaces/`, `HARNESS_MERMAID_RENDERER` added and used by the file preview, `provideGenui` and `GENUI_ENGINE_SOURCE` exported by the plugin `ui/shell`; `src/ui/harness` imports nothing of Gen UI.
- S3: `block`, `fence`, `panel-dock`, `action-provenance` moved to `plugins/gen-ui/src/ui/components/`, classes of the terminal look in `ui/helpers/terminal-classes.ts`; a docked block (`docked` input) draws no frame and no title. The four moved in one commit: `block` imports `action-provenance`, and `src/ui` may not import a plugin.
- S4: `node` moved and draws card, entity card, progress, chart, code, JSON and diff with library components; `choices` and `quiz` rows take the terminal option classes; hero has no border or gradient; node theme has no `text-[length:]`.
- Wiring: `ui/public-api.ts`, frontend `tsconfig` paths, `tailwind.css` source, translations `component.chart.*`, `component.agent.artifact_diff.*` (the library ships none) and `block.progressTarget`.
- `twitter-text` 3.1.0 and `@types/twitter-text` 3.1.10 declared in `plugins/gen-ui` and the root. `npm install` replaced the `for-angular` link with a registry copy; the link to `../../angular-lib` was restored (the copy was moved to the job temp folder).

## Commands and results

- `npx tsc -p tsconfig.json --noEmit`, `tsconfig.app.json`, `tsconfig.browser-app.json`: exit 0.
- `npx eslint . --ignore-pattern 'angular-lib/**'`: `1 problem (0 errors, 1 warning)`, the baseline warning.
- `npm --prefix plugins/core run build`, `npm --prefix plugins/gen-ui run build`: exit 0.
- `npx jest --testPathPatterns="structure/|unit/plugins/gen-ui|unit/frontend/gen-ui"`: `Tests: 1 failed, 541 passed, 542 total`.
- `test:frontend` of `run genuife`: `Test Files 39 passed (39)`, `Tests 492 passed (492)`.
- `npm run test:frontend` whole, at `813ada3f`: `Test Files 3 failed | 336 passed (339)`, `Tests 5 failed | 4289 passed (4294)`, `Errors 3 errors`.
- `npx jest --testPathPatterns="structure/|unit/plugins/|unit/frontend/|unit/server/boot"`: `Tests: 4 failed, 4 skipped, 1947 passed, 1955 total`.
- `ng build --configuration development`: exit 0, `Initial total | 14.46 MB` (same as run C1); `apexcharts` in a lazy chunk.

## Failures that are not from this run

- `usage-plugin-structure` C48: `BUG-23-12-2026-19`.
- 3 of `creator-scaffold`: `BUG-23-12-2026-20-creator-and-with-ai-unit-tests-fail`; no file they read changed.
- 3 of `harness-path-input`, 1 of `chat-message-editor`, 3 unhandled errors: as in run C1.
- 1 of `plugin-settings.registry` in the whole run only; 8 of 8 pass alone (`BUG-23-12-2026-21-front-end-specs-fail-only-in-some-full-runs`).

## Checks closed

C6 to C21 (each `GU<N>:` line seen passing). Marked in `checks.md` `## Handoff`. C22 to C43 not built.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: `plugin-list.test.ts` gains `GENUI_CONTRACT` for the two lines of `app.config.ts` that name the plugin vs leaving the test as is - criterion 10 orders the import and the test allows only listed contracts.
- DECISION FLAGGED FOR REVIEW: `ui/shell.ts` re-exports `provideGenui` and `GENUI_ENGINE_SOURCE` by relative path from `src/ui/gen-ui` vs moving config and services now - the plan moves services last and the barrel carries components.
- DECISION FLAGGED FOR REVIEW: `ui/public-api.ts` re-exports `GenuiMermaidComponent` from `@harness/gen-ui` for the mermaid loader vs `app.config.ts` reading `@harness/gen-ui` - "provided by the application from the plugin"; S7 changes only that line.
- DECISION FLAGGED FOR REVIEW: `plugins/gen-ui/src/ui/index.ts` removed vs kept - nobody imported it, and it pulled the shared guard into the strict browser compilation, which failed `ng build`.
- DECISION FLAGGED FOR REVIEW: charts, code blocks and diffs are inside `@defer` vs static imports - the `charts` entry imports `echarts` statically and `agent` brings code editor and diagrams into the first download. Cost: a test that mounts `node` calls `compileComponents()`.
- DECISION FLAGGED FOR REVIEW: translations for the library keys added to the harness catalogs vs waiting for the library.
- DECISION FLAGGED FOR REVIEW: card tone, `flat` and `accent` go through `className` with `!` utilities and a `--card-accent` variable vs dropping them.
- DECISION FLAGGED FOR REVIEW: correct and wrong quiz rows keep a tint over the terminal option class vs no tint.
- DECISION FLAGGED FOR REVIEW: progress `target` shows as text `Target: N%` vs dropping it.
- DECISION FLAGGED FOR REVIEW: chart colours are passed only when every datum has one vs filling gaps by hand.
- DECISION FLAGGED FOR REVIEW: no new peer dependency in the `chat` and `gen-ui` manifests vs declaring them - the lock would need an install the owner did not allow.
- DECISION FLAGGED FOR REVIEW: standards tests (`b9`, `b17`, `b18`), `genui-palette.spec.ts` and node specs follow the new files and criteria - old theme assertions replaced; moved components left the palette contract; its host test now mounts the SVG renderer.

## What the library lacks

- `ngx-decaf-apex-bar-chart`: one colour per datum. A bar chart with coloured data now paints every bar with the first colour.
- `ngx-decaf-progress`: target marker and custom value label.
- `ngx-decaf-card`: title padding by `size` (set through `theme`), accent colour, tone border.
- `@decaf-ts/for-angular/charts`: imports `echarts` statically, so an Apex consumer loads it.
- No `component.chart.*` nor `component.agent.artifact_diff.*` translations in its assets.
- `ICardTheme` is not exported.

## Deviations and difficulties

- `ng build` was run once although `checks.md` does not list it; it found the failure `tsc` did not.
- Card title is now the library `h3` (was `h4`); the `genui-card-title` test id is gone.
- Nothing looked at in a browser (the plan forbids it). The independent Verifier of `spec-lean` was not dispatched.

## Documented symbols

`HARNESS_MERMAID_RENDERER`, `GenuiActionEvents` (module tag), `HarnessFilePreviewComponent.mermaid`, `terminalClasses`, `DcfHarnessGenUiBlockComponent.docked`, `genuiBlockTheme` (`docked`), `genuiNodeTheme` (card slots), `cardClass`, `cardThemeOverride`, `chartRows`, `chartColors`, `chartConfig`, `ringRows`, module tags of `ui/public-api` and the moved themes, READMEs of the five moved components.

## Tokens

- implementer: not available

STATUS: DONE
