# Implementer report — batch B11 (dsw -> agent shell rename + standards + element swaps)

Scope: batch B11 only — the four former `dsw-*` agent shell folders (`agent-composer-shell`,
`agent-session-header`, `agent-settings-drawer`, `agent-sidebar`), the repo-wide `dsw` identifier
occurrences assigned to B11 by `evidence/DSW-RENAME.md` §3.1 (`src/ui/agent/index.ts`,
`src/ui/agent/README.md`, `src/ui/agent/components/agent-chat/README.md`,
`src/ui/harness/styles/variables.css`, `en.json`, `pt.json`, `tokens-css.test.ts` folder paths,
e2e prose), the new `tests/unit/frontend/harness-ui/b11-standards.test.ts`, and this report.
`REPORT.md` was not edited; `upstream/` and other batches' folders were not touched.

## Preconditions (verified first, `evidence/DSW-RENAME.md` §4)

- `git status --porcelain src/ui/agent/components/dsw-*` -> empty output.
- `git log --oneline | grep 11ac144` -> `11ac144 update` present.
- S1 (`tokens.css`/`variables.css` token layer) already committed.

## What was built

### Rename (DSW-RENAME.md §1)

- Used `git mv` for the four folders and every file:
  - `dsw-composer-shell/` -> `agent-composer-shell/` (`agent-composer-shell.component.{ts,html,scss,spec.ts}`, `agent-composer-slot.directive.ts`)
  - `dsw-session-header/` -> `agent-session-header/` (`agent-session-header.component.*`)
  - `dsw-settings-drawer/` -> `agent-settings-drawer/` (`agent-settings-drawer.component.*`)
  - `dsw-sidebar/` -> `agent-sidebar/` (`agent-sidebar.component.*`)
- Selectors: `ngx-decaf-dsw-{composer-shell,session-header,settings-drawer,sidebar}` ->
  `ngx-decaf-agent-{composer-shell,session-header,settings-drawer,sidebar}`.
- Symbols: `DcfDsw*Component` -> `DcfAgent*Component`; `DswComposerSlotDirective` ->
  `AgentComposerSlotDirective`; `DswSessionStatus` -> `AgentSessionStatus`; `DswSettingsModel` ->
  `AgentSettingsModel`; `DswSidebarPluginState` -> `AgentSidebarPluginState`;
  `DswSidebarPluginStatus` -> `AgentSidebarPluginStatus`; `IDsw*Theme` -> `IAgent*Theme`;
  `dsw*Theme` -> `agent*Theme`.
- Slot markers: `dswComposer*`, `dswSessionHeader*`, `dswSidebar*` -> `agentComposer*`,
  `agentSessionHeader*`, `agentSidebar*` (directive selector, content queries, templates, specs,
  READMEs).
- `uid` defaults: `dcf-agent-composer-shell-<id>`, `dcf-agent-session-header-<id>`,
  `dcf-agent-settings-drawer-<id>`, `dcf-agent-sidebar-<id>`.
- i18n: flattened `agent.dsw.{sidebar,session,composer,settings}.*` into
  `agent.{sidebar,session,composer,settings}.*` in `en.json` and `pt.json` with values unchanged;
  component defaults and specs point at the new keys.
- `src/ui/agent/index.ts` export paths updated; the three READMEs and
  `src/ui/harness/styles/variables.css` (`ngx-decaf-dsw-sidebar` -> `ngx-decaf-agent-sidebar`)
  updated.

### S3 standards conversion (one pass per folder)

- All four folders keep `theme.ts`; every component has `@Dynamic()`, an `ngx-decaf-*` selector,
  `templateUrl`/`styleUrl`, public `readonly theme` (`IDecafComponent` contract) and zero inline
  templates/styles, `style=` attributes or `[style.*]` bindings.
- BEM/state/legacy hooks removed from templates, theme maps, scss and specs: every `dcf-dsw-*__*`/
  `--*` token is gone; structure is exposed through `data-slot` attributes and semantic
  `data-running`, `data-status`, `data-variant`, `data-collapsed`, `data-state` attributes.
- Theme maps are Tailwind utilities with `dark:` pairs in the same string; no hex/rgb/oklch
  literals, no `prefers-color-scheme`, no `opacity-*` on text.
- SCSS reduced to irreducible rules:
  - `agent-composer-shell`: `:host` geometry + one commented `::ng-deep` block that flattens the
    embedded chat composer, retargeted to the post-B7 DOM (`.dcf-chat-composer`,
    `[data-testid="chat-composer-input"] textarea:focus-visible`, `[data-action='send'] button`)
    with palette variables and `:host-context(.dcf-palette-dark)` pairs (the B7 report required
    B11 to update these stale hook selectors). Dead local `--gx-*` aliases dropped (inner composer
    uses Tailwind palette utilities after B7).
  - `agent-settings-drawer`: `:host` geometry + `@keyframes agent-settings-drawer-in` (keyframes
    cannot be utilities); the drawer variant references it through
    `motion-safe:animate-[agent-settings-drawer-in_200ms_ease_out_both]`, panel variant omits it.
    Undefined legacy `--ds-transition-duration-slow`/`--ds-ease-in-out` motion tokens replaced by
    concrete 200ms ease-out.
  - `agent-session-header`: `:host` geometry only.
  - `agent-sidebar`: `:host` geometry + the two sidebar width custom properties; root variants use
    `w-[var(--dcf-sidebar-width,260px)]` / `w-[var(--dcf-sidebar-rail-width,56px)]` so the renamed
    `ngx-decaf-agent-sidebar` token block still drives the width.
- Sidebar ids derive from `uid`: `sidebarId = computed(() => `${uid()}-sidebar`)`,
  `sessionsId = computed(() => `${sidebarId()}-sessions`)`; the module-level sequence counter was
  removed and specs assert the inner toggle `aria-controls` against the region id.

### S2 element swaps (`evidence/ELEMENTS.md` §3.2)

- Six native buttons -> `ngx-decaf-button` (`[unstyled]="true"`, `theme` class via `className`,
  `(clickEvent)`):
  - composer shell permissions trigger (1)
  - session header menu trigger (1)
  - settings drawer close button (1; `#closeButton` stays on the host and the focus effect targets
    its inner `<button>`)
  - sidebar toggle, new-session and per-plugin row triggers (3)
- ARIA/`data-slot` hooks land on the focusable inner control through `HarnessInnerAriaDirective`
  (`data-slot`: `permissions`, `menu`, `close`, `toggle`, `new-session`, `plugin-button`, and the
  plugin `title`); `ariaLabel`, `ariaPressed`, `ariaExpanded`, `ariaControls` use the library
  inputs that forward to the inner control. Unit specs query the inner `<button>`.
- Status messages (`role="status"`) carry explicit `aria-live="polite"` on the same line
  (composer notice, session-header status chip, settings-drawer empty state).

### Docs/tests

- READMEs of the three documented shells (`agent-composer-shell`, `agent-session-header`,
  `agent-settings-drawer`) updated for names, markers, i18n keys, `data-slot`/`data-*` hooks,
  theme maps and the scss/keyframes exceptions; `src/ui/agent/README.md` and
  `agent-chat/README.md` prose updated to agent shells. (`agent-sidebar` has no README at base or
  after B11.)
- Specs updated: `describe`/imports/theme/marker/i18n names, `data-slot` queries, inner-control
  queries, status/variant/collapsed assertions, and per-slot theme-token assertions
  (`expectTokens`) that fail when a slot binding is removed.
- New `tests/unit/frontend/harness-ui/b11-standards.test.ts` (9 tests): rename/export/i18n
  completeness, `@Dynamic()`/`ngx-decaf-*`/`templateUrl`/`styleUrl`/public theme, zero
  BEM/state/prefix/inline-style/native/colour-literal/opacity findings, base `11ac144`
  `data-testid` count never decreases, uid-derived ids, reviewed AA focus/colour and scss-exception
  decisions, stale-hook/old-identifier scan over `tests/e2e`, `tests/parity`, `tests/unit`,
  `src/ui/**/*.spec.ts`, agent sources and i18n catalogues, and renamed stylesheet/test references.

### Reference Map

- Targets: `src/ui/agent/components/{agent-composer-shell,agent-session-header,agent-settings-drawer,agent-sidebar}/*`.
- Analogs: `src/ui/agent/components/chat-suggested-actions/theme.ts:8-14` and
  `chat-suggested-actions.component.html:1-12` (B16 theme map + `data-slot` + unstyled
  `ngx-decaf-button` pattern); `src/ui/agent/components/chat-history/theme.ts:49-80` and
  `chat-history.component.html:1-60` (B14 panel/drawer theme variants + inner-button ARIA);
  `src/ui/agent/components/chat-artifact-console/theme.ts:24-64` (B13 dark palette pairs and
  keyframe/utility patterns); `tests/unit/frontend/harness-ui/b16-standards.test.ts` (standards
  test model).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-chat-composer`, `ngx-decaf-renderer`,
  `AgentTranslateFallbackPipe`, `HarnessInnerAriaDirective`, `NgxMediaService`, `Dynamic`,
  `IDecafComponent`.
- Styles/tokens inherited: `src/ui/harness/styles/tokens.css`, `variables.css` Tailwind palette
  scales (`gray-*`, `primary-*`, `success-*`, `error-*`, `white`), dark pairs, `forced-colors`
  variants; Tailwind arbitrary values for exact geometry (`min-h-[76px]`, `w-[min(420px,100vw)]`,
  `border-b-[0.5px]`).
- Rules applied: `AGENTS.md` Frontend rules, `evidence/STANDARDS.md` §5 R1–R10, §6 B11 row, §7
  greps; `evidence/ELEMENTS.md` B11 swaps; `evidence/DSW-RENAME.md` §1–§5;
  `working/harness-ui-parallel-rules.md`; B7/B13–B16 review lessons.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: the composer shell ::ng-deep block was retargeted from the removed `.chat-composer`/`.chat-composer__input`/`.chat-composer__action--send` hooks to the converted chat-composer DOM (`.dcf-chat-composer`, `[data-testid="chat-composer-input"] textarea:focus-visible`, `[data-action="send"] button`) and expressed with palette variables plus :host-context(.dcf-palette-dark) pairs, as the B7 report explicitly assigned to B11; dead local --gx-* aliases were dropped.`

`DECISION FLAGGED FOR REVIEW: theme.ts became public readonly in all four shells vs protected at base — the current for-angular IDecafComponent contract requires a public theme member (same decision approved in B7–B16).`

`DECISION FLAGGED FOR REVIEW: sidebar ids (sidebarId/sessionsId) changed from a module-level `dsw-sidebar-<seq>` counter to computed signals derived from `uid` vs keeping the sequence — ids must derive from uid and the stale dsw prefix had to go; no in-repo consumer reads sidebarId/sessionsId.`

`DECISION FLAGGED FOR REVIEW: settings drawer animation uses concrete `200ms ease-out` through the arbitrary utility `motion-safe:animate-[agent-settings-drawer-in_200ms_ease_out_both]` instead of the undefined legacy `--ds-transition-duration-slow`/`--ds-ease-in-out` variables; keyframes stay in the component scss as the documented R7 exception.`

`DECISION FLAGGED FOR REVIEW: sidebar width/padding moved from the removed BEM scss rules to theme variant strings that still read `--dcf-sidebar-width`/`--dcf-sidebar-rail-width` (declared in the renamed ngx-decaf-agent-sidebar block of variables.css and :host scss), preserving the host width override API.`

`DECISION FLAGGED FOR REVIEW: small icon controls keep their 28px/32px/38px visual sizes (all >= 24x24 CSS px target floor) instead of growing via dcf-touch-target, preserving the shell geometry; no opacity-* text disabled state remains (sidebar disabled states use AA palette pairs).`

`DECISION FLAGGED FOR REVIEW: e2e files only had dsw prose (comments/test title) updated and tokens-css.test.ts folder paths migrated; the pre-existing dcfh-* e2e selectors (ngx-decaf-dcfh-composer-shell / ngx-decaf-dcfh-settings-drawer / .dcfh-composer-shell) predate B11, are not dsw identifiers and were left untouched.`

## Gates and proofs

- Preconditions: `git status --porcelain src/ui/agent/components/dsw-*` -> empty; `git log --oneline | grep 11ac144` -> `11ac144 update`.
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand`
  -> `Test Suites: 1 failed, 18 passed, 19 total; Tests: 2 failed, 182 passed, 184 total`; the only
  failures are the accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` (missing compiled bundle);
  `b11-standards.test.ts` 9/9 passed and `[C14]` passes at the committed head.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)`
  -> `BUILD_EXIT=1`, 39 `ERROR` blocks (accepted environment drift from rebuilt for-angular dist and
  other lanes); the only error naming a B11 file is the pre-existing baseline `TS2322`
  `Model<false>` incompatibility at `agent-settings-drawer.component.html:49` (formerly
  `dsw-settings-drawer.component.html:46`, recorded in `B6-IMPLEMENTER-REPORT.md`); the other three
  B11 folders have zero build errors.
- `./node_modules/.bin/eslint` on changed TS/spec/test files (excluding the renamed directive with
  the pre-existing missing-rule disable comment) -> exit 0; `agent-composer-slot.directive.ts:21`
  keeps the base file's `// eslint-disable-next-line @angular-eslint/directive-selector` comment
  (rule is not defined in this repo's eslint config; pre-existing, unchanged).
- `git diff --check d377dee~1 d377dee` -> clean (`DIFFCHECK=0` before commit).
- Standards greps over the four folders: native-element grep
  `rg -n '<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b'` -> 0 matches;
  BEM/state/prefix/inline-style/colour-literal/`prefers-color-scheme`/`opacity-` checks are encoded
  in `b11-standards.test.ts` (all pass), equivalent of `STANDARDS.md` §7 greps -> zero matches.
- Rename greps: `ngx-decaf-dsw-|DcfDsw|dswComposer|dswSessionHeader|dswSidebar|dcf-dsw-|dsw-settings-drawer-in|agent\.dsw`
  over `src/`, `plugins/`, `tests/` (excluding `.enc`/`.svg`) -> 0 matches outside the negative
  assertions of `b11-standards.test.ts`; `src/ui/agent/**` + i18n catalogues -> 0 matches.
- `data-testid` counts: base `11ac144` = 0 per shell folder; current = 0 (never decreased).
- Contrast: Chromium probe over `tokens.css` + `variables.css` (same cascade as the app) resolved
  every palette pair and `contrast_checker.py` verified all 76 text/UI pair-modes in light and dark:
  **0 failures**. Representative pairs (light / dark): notice gray-700 on gray-100 `#364153`/`#f3f4f6`
  9.36 and gray-300 on gray-800 `#d1d5dc`/`#1e2939` 9.96; permissions light gray-700 on white 10.30,
  active primary-700 on primary-50 `#0c0c0c`/`#e6e6e6` 15.67, dark gray-300 on gray-900 12.05,
  active primary-200 on primary-950 18.06; focus outlines primary-600 on white 17.93 and
  primary-300 on gray-900 15.31 (`primary-300` resolves to `#eeeeef` in the dark palette through
  `--dcf-color-primary`); send button white on primary-600 17.93 and dark gray-950 on primary-300
  17.36; status dots (UI 3:1) idle 4.39/5.64, running 16.29/12.65, done 4.46/10.03, error
  10.10/6.35; sidebar disabled gray-600 on gray-100 6.87 and dark gray-300 on gray-800 9.96;
  plugin dots 4.70/13.77, 4.63/7.74, 10.64/8.71. No `primary-400` or `dark:*text-error-400` exists in
  the four themes (enforced by `b11-standards.test.ts`).
- Accessibility scanner (`a11y_scanner.py <folder> --format text`):
  - `agent-composer-shell`: 3 findings — `landmark-no-main`, `landmark-no-skip-link` (app-shell
    checks for an embedded fragment), `landmark-no-nav` (moderate); triaged as reusable-fragment
    landmarks. Explicit `role="status" aria-live="polite"` fixed the former `aria-live-missing`.
  - `agent-session-header`: 3 — same landmark triage; status chip has explicit `aria-live="polite"`.
  - `agent-settings-drawer`: 4 — landmark triage plus `heading-missing-h1` on the embedded dialog
    `<h2>` (owned by the page h1, same triage as B15); empty state has explicit `aria-live="polite"`.
  - `agent-sidebar`: 2 — `landmark-no-main`, `landmark-no-skip-link` (app-shell triage).
  Zero unresolved real scanner violations; boosters `fixing-accessibility`/`baseline-ui` static
  review: accessible names on every control (icon-only menu/close/toggle get translated
  `ariaLabel` + host `title`), inner-control ARIA, decorative glyphs/dots `aria-hidden`,
  `aria-expanded`/`aria-controls` on sidebar toggle, Escape/scrim/focus behavior preserved, targets
  >= 24x24, reduced-motion preserved (`motion-reduce:*` + global rule), no hover-only actions.

### Visual verification

`not visually verified`: the shared build environment emits no bundle (39 environment-drift errors,
only the pre-existing Model<false> baseline error naming a B11 file). Owner must check in the
running app, light and dark, wide and 390 px: composer shell notice/dock/card/accessory/tools/
footer/permissions default+active and the flattened chat composer inside it (focus ring and send
button in both themes); session header title/subtitle/status chip all four states/menu/leading/
actions; settings drawer open/closed, drawer vs panel variant, scrim, card renderer, empty state,
Escape/close/focus; sidebar expanded/collapsed, brand/slot, toggle/new-session enabled+disabled,
sessions region, plugin rows with three dot states, footer.

### Files changed

- `src/ui/agent/components/dsw-*/...` -> `src/ui/agent/components/agent-*/...` (four folders renamed
  with `git mv`; old paths deleted, new paths added/modified)
- `src/ui/agent/index.ts`
- `src/ui/agent/README.md`
- `src/ui/agent/components/agent-chat/README.md`
- `src/ui/harness/styles/variables.css`
- `src/frontend/src/assets/i18n/en.json`
- `src/frontend/src/assets/i18n/pt.json`
- `tests/unit/frontend/harness-ui/tokens-css.test.ts`
- `tests/unit/frontend/harness-ui/b11-standards.test.ts`
- `tests/e2e/at-file-composer.e2e.ts`
- `tests/e2e/chat-command-catalogue.e2e.ts`
- `tests/e2e/ui-i18n-screenshots.e2e.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B11-IMPLEMENTER-REPORT.md`

Documented symbols updated: `IAgentComposerShellTheme`/`agentComposerShellTheme`,
`AgentComposerSlotDirective`, `DcfAgentComposerShellComponent`, `IAgentSessionHeaderTheme`/
`agentSessionHeaderTheme`, `AgentSessionStatus`, `DcfAgentSessionHeaderComponent`,
`IAgentSettingsDrawerTheme`/`agentSettingsDrawerTheme`, `AgentSettingsModel`,
`DcfAgentSettingsDrawerComponent`, `IAgentSidebarTheme`/`agentSidebarTheme`,
`AgentSidebarPluginState`, `AgentSidebarPluginStatus`, `DcfAgentSidebarComponent`, and the public
`theme` members of the four components.

Commit: one batch commit via exact-pathspec `git add --pathspec-from-file` (existing paths) whose
old-path deletions were already staged by `git mv`, then
`git commit -m "DECAF-895 refactor(ui-harness): batch B11 rename dsw shells to agent, standards and elements" --only --pathspec-from-file`
with old and new paths in the pathspec file (never amended, never pushed). Commit hash:
`d377dee`.

### Post-commit verification (quoted before STATUS: DONE)

`git log --oneline -3`:

```
d377dee DECAF-895 refactor(ui-harness): batch B11 rename dsw shells to agent, standards and elements
6820ea5 DECAF-895 fix(ui-harness): batch B17 review round 1
c40877b DECAF-895 docs(ui-harness): batch B18 review doc fixes
```

`git status --short -- <B11 folders and touched paths> src/frontend/src/assets/i18n`:

```
(empty output — nothing of B11 left uncommitted)
```

### Tokens

- implementer B11: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
