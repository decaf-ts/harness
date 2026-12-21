# Chat regression tests

**Approved**: 2026-12-20 - user: "testes de regressao, depois resolve os tickets de modelo e effort, fastmode ainda fora. time pdm" and earlier: "no final a gente cria as specs, faz code review e gera uma rodada para criar testes de regressão se o reviewer achar necessario." (team mode: plan review waived; verification is the team reviewer's)

## Problem

The chat pixel-parity delivery (spec archived at
`workdocs/ai/specs/features/.history/harness-chat-pixel-parity/`, base `7abdab3`, head `ce61666`) and
the follow-ups `244bf30` (Bypass danger text token) and `8151303` (Fast mode row behind
`fastModeEnabled`, default false) shipped with no automated test: the owner deferred tests to this
round, and the reviewer (`REVIEW.md`) proved ten defects (F1-F10) by hand on the running app. Every
one of those rules can now break silently: nothing fails when a shared theme slot changes, when the
context ring reads the wrong window, when a send without text is rejected, or when the gen-ui callers
lose their contextual args.

Today the repository cannot even run the tests that would guard them (evidence in `evidence/`):

- `npm run test:frontend` fails to build at base: 13 `TS2339` errors in the stale
  `src/frontend/src/app/components/shell/root-shell.component.spec.ts` (`infra-01`).
- Specs under `src/ui/**` are outside the test program and the runner's discovery; when added they
  fail on Vitest globals (`TS2593 Cannot find name 'describe'`, `infra-02`).
- Every `TestBed.createComponent` of a component that imports `@decaf-ts/for-angular` fails with
  `NG0203` (`BUG-17-12-2026-05`, still open; reproduced in `infra-06`). The dumped test bundle holds
  its own copy of `@angular/core` while `@angular/core/testing` is loaded as an external package
  (`infra-07`): two copies of the core.
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` does not load: its TOKEN-MAP path points at
  the pre-archive flow folder (`infra-09`).
- `npm run lint` crashes on the missing `angular-eslint` package (`infra-08`).

When this ships, each rule the delivery and its fixes established has a test that fails when the
rule breaks (shown once per test group by a mutation), the frontend runner compiles and runs the
`src/ui` regression specs with working `TestBed`, and the reviewer's manual probes are repeatable
with one command.

## Shape

It reuses the existing runners - the Angular `@angular/build:unit-test` target behind
`npm run test:frontend` (`bin/vite-runner.mjs`) for Angular code, and Jest (`jest.config.cjs`, with
the `installReporter`/`newReport`/`submitReport` helpers of `tests/unit/core/tools/support.ts` and
`itReportsOnFailure` from `@decaf-ts/for-testing`) for everything else - plus the existing WCAG
helpers of `tokens-css.test.ts` and the real RAM adapter pattern of
`tests/integration/server/session-default-model.test.ts`; nothing is mocked that a real adapter can
run. The rules under test already live where the tests reach them: pure functions and theme maps
(Jest), component and service classes (Angular specs beside the source, `TestBed`), and the server
services (Jest over a real `RamAdapter`).

Test placement follows `AGENTS.md`: Angular components and services get a spec beside the source;
the regression specs are new files named `<name>.regression.spec.ts`, so the stale specs beside them
stay untouched (`TICKET-20-12-2026-04`). Theme maps, pure utilities, shared folds and server
services are tested from `tests/` with `.test.ts`.

1. `npm run test:frontend -- <spec>` -> `bin/vite-runner.mjs` (exists) -> `ng test harness-client`
   (exists) builds the specs the `test` target discovers (`src/frontend/angular.json` test
   `include`/`exclude`, changed) inside the program `src/frontend/tsconfig.spec.json` declares
   (changed: Vitest globals types, the `src/ui` regression specs, the stale root-shell spec out)
2. the `test` target builds through `buildTarget` `harness-client:build:test` (new configuration of
   the existing `build` target) whose esbuild plugins keep `keepNames` and drop `peer-dedup`, so
   `@angular/*` stays one external copy (door 1)
3. Vitest (exists) runs with `globals: true` (`src/frontend/src/vitest.config.ts`, changed) and
   prints one line per test
4. `npx jest <files>` -> `Jest` (exists) runs the Jest tests under `tests/unit` and `tests/integration`
5. out: pass/fail lines (`Vitest` and `Jest`, exist) that `checks.md` proofs read; the implementer saves one mutation run per test
   group under `evidence/`

```mermaid
flowchart LR
    D[developer or reviewer] -->|1. npm run test:frontend -- spec| VR[bin/vite-runner.mjs exists]
    VR -->|1. ng test harness-client| UT[unit-test target exists, include/exclude changed]
    UT -->|2. buildTarget build:test door 1| BT[build target exists, test configuration new]
    BT -->|3. bundle| VT[Vitest exists, globals true]
    D -->|4. npx jest files| JE[Jest exists]
    VT -->|5. per-test lines| D
    JE -->|5. per-test lines| D
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| test configuration | `src/frontend/angular.json` test target gains `include` (`src/**/*.spec.ts`, `../ui/**/*.regression.spec.ts`, `../ui/agent/models/agent-chat-models.spec.ts`), `exclude` (the root-shell spec) and `buildTarget` `harness-client:build:test`; the `build` target gains a `test` configuration whose `plugins` list only the keep-names plugin. Production and development builds keep `peer-dedup` unchanged. |
| test configuration | `src/frontend/tsconfig.spec.json` adds `../../node_modules/vitest/globals` to `types` (the `typeRoots` restriction makes the bare `vitest/globals` unresolvable), the same `src/ui` spec globs, and excludes the root-shell spec; `src/frontend/src/vitest.config.ts` sets `test.globals: true` |
| test code | `tests/unit/frontend/harness-ui/tokens-css.test.ts` reads TOKEN-MAP from `workdocs/ai/specs/features/.history/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md` and gains the Bypass pairs in `WCAG_PAIRS`; its four unrelated failures stay (`BUG-20-12-2026-01`) |
| readers | every `src/frontend/src/**/*.spec.ts` keeps being discovered; the root-shell spec stops compiling until `TICKET-17-12-2026-11` repairs it; `bin/vite-runner.mjs` `--include` filters keep working |
| production code | none - no file under `src/` other than the three test-configuration files above and the new spec files changes |

Data: none - the tests create their own RAM stores and `localStorage` entries and drop them.

## Surface

None - nothing consumed outside; no route, export or stored shape changes.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. test build configuration | `src/frontend/angular.json`: `architect.build.configurations.test = { "plugins": ["./esbuild.test.config.mjs"] }` where `src/frontend/esbuild.test.config.mjs` exports only the keep-names plugin (imported from `esbuild.config.mjs`, which exports it by name); `architect.test.options.buildTarget = "harness-client:build:test"` | a second `@angular/build:application` target with no plugins (the bug's option 1) - it drops `keepNames`, and esbuild then renames colliding class names that decaf metadata keys on; making `peer-dedup` detect a test build - no reliable flag in the esbuild options |

- Nothing else in this change is hard to reverse: the rest is test code and test configuration

## Criteria

All values come from the archived plan (`AC n` of `harness-chat-pixel-parity/plan.md` is written
`pixel AC n`), the reviewer's measured proofs (`F1`-`F10` of its `REVIEW.md`) and the two follow-up
commits. Each test names, in its `describe`/`it` text, the criterion and finding it guards.

### S1: the frontend runner runs the src/ui regression specs with TestBed (P1)

**Acceptance Criteria**

1. WHEN `npm run test:frontend -- ../ui/agent/models/agent-chat-models.spec.ts` runs THEN the runner SHALL build with no compile error and report the existing spec's 12 tests passing, unchanged
2. IF a spec under `src/ui` uses `describe`, `it` or `expect` without importing them THEN it SHALL compile and run (no `TS2593`, no `describe is not defined`)
3. WHEN a regression spec calls `TestBed.createComponent` on a standalone component that imports `@decaf-ts/for-angular` THEN it SHALL not fail with `NG0203` (`BUG-17-12-2026-05`)
4. The `test` target SHALL not compile `src/app/components/shell/root-shell.component.spec.ts` and SHALL keep discovering every other `src/frontend/src/**/*.spec.ts`
5. The microphone button SHALL default to disabled: its button carries `aria-disabled="true"` and the theme's `disabled` slot (`cursor-not-allowed opacity-50`), and a click emits no `toggleEvent` (pixel AC 32-33)
6. WHERE the microphone button's `disabled` is `false` a click SHALL emit `toggleEvent` once and `aria-pressed` SHALL follow `recording` (pixel AC 34)

### S2: the shared composer keeps its defaults and holds the attachment (P1)

**Acceptance Criteria**

7. The shared theme maps SHALL keep every slot that existed at `7abdab3` in `chat-composer/theme.ts`, `chat-attachment-preview/theme.ts`, `chat-attachment-input/theme.ts` and `chat-model-selector/theme.ts` with the same class string at `HEAD`, except the composer `root` slot, which may only lose `bg-*`/`dark:bg-*` utilities (pixel AC 38, AC 43; replaces the interim `theme-defaults-unchanged.mjs`)
   - unchanged slot -> pass; a changed class in any pre-existing slot -> fail; composer `root` minus its `bg-white dark:bg-gray-900`-style utilities -> pass; a new slot -> pass
8. The composer SHALL default `labelOutOfFlow` to `false` - the `ngx-decaf-label` host has no `absolute` class - and WHEN `labelOutOfFlow` is `true` the host SHALL carry `absolute` (F10)
9. The composer SHALL default `background` to `none`, rendering the `<form>` with no class from the theme's `background` record beyond the empty `none` entry (pixel AC 43)
10. WHEN a host projects an element with the `chatComposerTop` attribute THEN that element SHALL be a descendant of the composer `<form>` and precede the textarea in document order (pixel AC 3, AC 6)
11. The composer Send SHALL be enabled WHEN the draft has non-blank text OR `hasAttachments` is `true`, and disabled WHEN the draft is blank and `hasAttachments` is `false` (pixel AC 35-36, F5)
    - "hi" + no file -> enabled; "" + file -> enabled; "   " + no file -> disabled
12. The attachment preview's `pillThumb` slot SHALL contain `size-6` and `rounded-[6px]` (pixel AC 3, F2)

### S3: approval modes and the Bypass danger token (P1)

**Acceptance Criteria**

13. WHEN the approval selector panel is open THEN it SHALL render four `menuitemradio` rows with `data-testid` `workspace-approval-mode-agent`, `-edits`, `-auto`, `-full` in that order, and only the `full` row's icon, title and description SHALL carry `text-[var(--dcf-harness-color-text-danger)]` (pixel AC 27, AC 29, `244bf30`)
14. The approval selector theme SHALL have no slot of `harness-workspace-approval-selector/theme.ts` that references `--dcf-harness-color-status-needs-you` (`244bf30`)
15. The token `--dcf-harness-color-text-danger` SHALL reach at least 4.5:1 against `--dcf-harness-color-bg-elevated`, `--dcf-harness-interactive-hover` and `--dcf-harness-interactive-active` (each resolved over `bg-elevated`), computed from `src/ui/harness/styles/tokens.css`, in light and in dark (pixel AC 29, F3)
16. The test `tests/unit/frontend/harness-ui/tokens-css.test.ts` SHALL load its TOKEN-MAP from the archived flow folder, so its C7 group runs

### S4: context meter and the workspace service (P1)

**Acceptance Criteria**

17. IF the context meter's `window` is `0` or less THEN it SHALL render nothing (pixel AC 12)
18. The context meter SHALL set `aria-valuenow` to the rounded percent and `stroke-dasharray` of its arc to `<arc> 100` (pixel AC 9)
    - used 93 / window 1000 -> `9`, `9.3 100`; used 1 / window 1000 -> `0`, `8 100`; used 0 / window 1000 -> `0`, `0 100`
19. The arc box SHALL carry the theme's `normal` slot below 0.7, `warn` from 0.7 to below 0.9, and `critical` from 0.9 (pixel AC 10)
    - 690/1000 -> normal; 700/1000 -> warn; 899/1000 -> warn; 900/1000 -> critical
20. The function `formatTokenCount` SHALL format with one-decimal K/M units and drop a trailing `.0` (pixel AC 9, AC 11)
    - 24100 -> "24.1K"; 258400 -> "258.4K"; 131072 -> "131.1K"; 1000000 -> "1M"; 999 -> "999"; -5 -> "0"; NaN -> "0"
21. The fold `projectSessionEvents(events, { sessionId, model: "mock-model" })` SHALL report `pressure.contextWindow` `131072` when the events' `turn/start` payload carries `model` as an object `{ provider, model }` (F6)
22. WHEN `WorkspaceService` loads the history of a session whose stored `model` is `mock-model` THEN `contextReading().window` SHALL be `131072`, not `1048576` (F6)
23. The constant `WORKSPACE_APPROVAL_MODES` SHALL equal `['agent', 'edits', 'auto', 'full']` and a new `WorkspaceService` SHALL start with `approvalMode()` `edits` (pixel AC 31, door 2)
24. WHEN `WorkspaceService.selectAutoCompact('200k')` runs for a session whose stored settings are `{ keep: 1 }` THEN the API SHALL receive `{ keep: 1, autoCompact: '200k' }` (pixel AC 58)
25. IF that settings post rejects THEN `autoCompact()` SHALL return to its previous value and the chat error SHALL be set (pixel AC 25)

### S5: auto-compact on the server (P1)

**Acceptance Criteria**

26. WHEN `CompactionService` evaluates a session THEN its threshold SHALL follow the session's `settings.autoCompact` (pixel AC 57)
    - window 1,048,576, `200k`, projected 210,000 -> threshold 200,000, compact; window 1,048,576, `1m`, projected 900,000 -> threshold 1,000,000, keep; window 128,000, `1m`, projected 120,000 -> threshold 128,000, keep; `auto` or absent -> threshold `floor(thresholdOccupancy x window)` (or `config.thresholdTokens` when set), unchanged decision
27. IF `SessionsApiService.setSettings` receives `settings.autoCompact` other than `auto`, `200k` or `1m` THEN it SHALL throw a `HarnessError` with status `400` and code `ValidationError`, and the stored settings SHALL stay as they were (pixel AC 56)
    - "5k" -> 400; 200 (number) -> 400; "auto"/"200k"/"1m" -> stored

### S6: provider marks, favourites and the Fast mode row (P1)

**Acceptance Criteria**

28. The function `resolveProviderMark` SHALL map provider id and base URL host to a mark (pixel AC 46-48)
    - `mock` -> none; `deepseek` -> DeepSeek image; custom provider, base URL host (https scheme) api.openai.com with path /v1 -> OpenAI; host eu.api.openai.com -> OpenAI; host chatgpt.com -> OpenAI; hosts api.anthropic.com and claude.ai -> Claude; host api.githubcopilot.com -> Copilot; host api.x.ai -> Grok; host generativelanguage.googleapis.com -> Gemini; host api.deepseek.com -> DeepSeek; host openai.example.com -> icon `cloud-code`; no base URL -> icon `cloud-code`; a base URL that is not a URL (`not a url`) -> icon `cloud-code`
29. WHEN `WorkspaceService.toggleFavorite` stars a model THEN `localStorage['dcf-harness.chat.model-favorites']` SHALL hold `[{ provider, model }]` in starring order, a new service instance SHALL read the same list, and toggling it again SHALL remove it (pixel AC 49, AC 51)
30. IF the stored favourites value is not a JSON array of `{ provider, model }` strings THEN a new service SHALL start with no favourites (pixel AC 51)
    - `"x"` -> `[]`; `{}` -> `[]`; `[{ "provider": 1 }]` -> `[]`
31. The model selector SHALL list the active provider's favourites first in starring order, then the rest in catalogue order (pixel AC 50)
32. The model selector SHALL hide the row `data-slot="fast-mode-row"` by default even for a model with `supportsFast`, show it WHERE `fastModeEnabled` is `true` and the effective model has `supportsFast`, and hide it WHERE `fastModeEnabled` is `true` and the model lacks `supportsFast` (`8151303`, pixel AC 20)

### S7: sending text, files or both (P1)

**Acceptance Criteria**

33. WHEN `SessionsApiService.sendMessage` receives non-blank text, or blank text with at least one attachment object THEN it SHALL accept the message (`accepted: true`) (pixel AC 36, F5)
34. IF the content is blank and no attachment object is given THEN `sendMessage` SHALL throw a `HarnessError` with status `400` and the message "A message must carry non-empty content or at least one attachment" (F5)
    - `""` -> 400; `{ content: "  ", attachments: [] }` -> 400; `{ content: "", attachments: [null] }` -> 400
35. WHEN a caller uses the positional form `sendMessage(sessionId, "text", ctx)` (the gen-ui callers) THEN the context SHALL reach the turn - the turn runner receives `ctx` - exactly as with `sendMessage(sessionId, { content: "text" }, ctx)` (F9)

## Out of scope

| Excluded | Why |
| --- | --- |
| Fast mode behaviour (toggle, carry-over, `fastMode` in the request, fast-tier detection AC 21-22, 53-55) | owner: fast mode stays out; only the row's visibility switch (AC 32) is tested |
| Model and effort delivery to the server | owner: separate tickets resolved after this round |
| Pixel measurements: card 130 px, editor 16 px, pill 26 px, 390 px toolbar containment, 16 px marks, panel layout (F1, F4, F7, F8) | jsdom has no layout; the browser gate of the reviewer keeps them; only the theme classes and DOM order (AC 10-12) are tested |
| Repairing stale existing specs (`root-shell.component.spec.ts`, `chat-composer.component.spec.ts`, `chat-model-selector.component.spec.ts`, the rest of `src/ui/**/*.spec.ts`) | unrelated failures; `TICKET-17-12-2026-11`, `TICKET-20-12-2026-04` |
| The four other failures of `tokens-css.test.ts` (C2, C14, C26, C27) | unrelated to this delivery's checks; `BUG-20-12-2026-01` |
| `npm run lint` | needs a dependency install (forbidden here); `BUG-20-12-2026-02`; the scoped `eslint` run is the gate |
| `axe-core` and the `genui-node` template errors | `TICKET-20-12-2026-04` |
| Any production code change | this round adds tests and test configuration only; a test that finds a defect stops the slice and is reported |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Regression spec file names | new `<name>.regression.spec.ts` beside the source | keeps the stale specs untouched and lets the runner include exactly this round's specs | n |
| NG0203 fix shape | door 1 (test configuration without `peer-dedup`) | `infra-07`: the bundle carries its own `@angular/core` while `@angular/core/testing` is external; the plugin is what forces peer imports into the bundle; the probe that would prove the fix was refused (scratch mirror), so S1's first proof is the check | n |
| Root-shell spec | excluded from discovery and program, not repaired | stale since the left sidebar left the shell; `TICKET-17-12-2026-11` owns it | n |
| Contrast composite rows | hover/active tokens (`color-mix(in oklch, <c> <p>%, transparent)`) are `<c>` at alpha `p/100` composited over `bg-elevated` in sRGB, through a small helper added to `tokens-css.test.ts` (the existing `resolveColor` handles only `color-mix in srgb` without `transparent`) | the panel is the only surface those rows sit on; the reviewer measured the rendered rows the same way (F3 re-probe: dark active 5.05:1) | n |
| Mutation proof | each test group is shown failing once against a named mutation in the working tree, output saved under `evidence/mutation-<check>.txt`, mutation reverted before commit | the deliverable is tests; a test that never failed proves nothing | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no binding capture; the archived plan's captures are judged by the browser gate, not here.

## Sources

- `workdocs/ai/specs/features/.history/harness-chat-pixel-parity/plan.md` - binding - the AC values each test asserts
- `workdocs/ai/specs/features/.history/harness-chat-pixel-parity/REVIEW.md` - binding - F1-F10 and the measured proofs
- `workdocs/ai/specs/features/.history/harness-chat-pixel-parity/REPORT.md` `## Regression test` - binding - the list of tests owed
- commits `244bf30`, `8151303` - binding - Bypass danger token, Fast mode switch
- `workdocs/ai/artifacts/BUG-17-12-2026-05-frontend2-testbed-ng0203-every-component.md` - binding - resolved by S1
- `evidence/infra-01` to `infra-09` - the planner's runner probes at base `e8e0544`
