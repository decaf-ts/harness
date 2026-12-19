# Implementer report — batch B12 (harness leftovers, 3 folders)

Task page: `working/harness-ui-b12-b16-implementer.md` (page id
`01a28c7a-1dc3-71f0-a9a7-2a932e002d11`, `truncated: false`, 2,273 chars), following
`working/harness-ui-b13-b14-implementer.md`, `working/harness-ui-b15-implementer.md`,
`working/harness-ui-b3-implementer.md` and `working/harness-ui-parallel-rules.md`. Scope:
batch B12 only (standards-only) — `src/ui/harness/graph/run-graph-mini`,
`src/ui/harness/memory/harness-memory-skills`,
`src/ui/harness/workspaces/harness-workspaces-list`, their sibling specs/themes/templates/READMEs,
and `tests/unit/frontend/harness-ui/b12-standards.test.ts`. B16 is committed separately. No
other batch folder, `REPORT.md`, shared stylesheet, `angular.json` or upstream file was edited.

## What was built (batch B12)

- **S3 standards conversion:** every BEM hook was removed from the three folders:
  `dcf-harness-run-graph-mini__*` in `run-graph-mini`, `hms`/`hms__*`/`hms--*` in
  `harness-memory-skills`, and `dcfh-workspaces-list`/`dcfh-workspaces-list__*` in
  `harness-workspaces-list`. Only non-BEM root hooks remain (`dcf-harness-run-graph-mini`,
  `dcf-harness-memory-skills`, `dcf-harness-workspaces-list`), plus the new non-BEM
  `dcf-harness-workspaces-grid` hook that scopes the irreducible library `ion-list` grid rule.
  `theme` was made public `readonly` in the four components so the current `IDecafComponent`
  contract is satisfied; the card component gained a `styleUrl` and a minimal `:host` SCSS file.
  Dead hook-only theme slots (`panel`, `grid`, `startButton`) were dropped and the templates
  expose stable `data-slot` hooks.
- **SCSS rule map (R7):**
  - `harness-workspaces-list.component.scss` — `:host` geometry, the library custom-element
    overrides (`ngx-decaf-searchbar`, `ngx-decaf-select`, `ngx-decaf-harness-workspace-card`),
    the table action cursor rule and the card stagger rule stay (all target library inner DOM).
    The `.dcfh-workspaces-list__grid .dcf-list-rows > ion-list` responsive grid rule now targets
    `.dcf-harness-workspaces-grid` (non-BEM hook), with the comment stating why utilities cannot
    express it. The `dcfh-fade-rise` keyframe reference was replaced by a local
    `@keyframes dcf-harness-workspaces-enter` block (utilities cannot declare keyframes),
    the `cardEnter` slot uses it, and a `prefers-reduced-motion: reduce` rule disables the card
    animation. The untouched shared `src/frontend/src/global.scss` keyframe is not referenced
    from this batch.
  - `run-graph-mini` and `harness-memory-skills` SCSS stay `:host` geometry only.
- **S4 accessibility:** added explicit `aria-live="assertive"` to every `role="alert"` and
  `aria-live="polite"` to every `role="status"` in the three templates (10 tags across
  `run-graph-mini`, `harness-memory-skills`, `harness-workspaces-list`); added the missing
  preview-table caption in `harness-memory-skills` (reusing the existing
  `harness.memory.skills.tableCaption` key and visually-hidden slot).
- **Contrast:** text opacity removed from `harness-memory-skills` disabled buttons and
  `chat-suggested-actions` style equivalents (B12 only: memory-skills `disabled:opacity-60` ->
  explicit `disabled:bg-gray-50 disabled:text-gray-500 dark:disabled:bg-white/[0.02]
dark:disabled:text-gray-400`, including primary/danger variants); `run-graph-mini` edge and
  node strokes raised from `stroke-gray-400`/`stroke-gray-300` to `stroke-gray-500`/
  `stroke-gray-600` light and `stroke-gray-400`/`stroke-gray-300` dark (>=3:1 graphics).
- **Tests and docs:** new `b12-standards.test.ts` (8 tests: theme.ts present, `@Dynamic()`/
  `ngx-decaf-*`/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy-prefix/inline
  styles/colour literals/text opacity/`prefers-color-scheme`, `data-testid` count never below
  `11ac144`, uid-derived ids, single `aria-live` per element + `data-slot`, reviewed hooks/scss
  map/AA decisions, stale B12 hooks free across `tests/e2e`, `tests/parity`, `tests/unit` and
  `src/ui/**/*.spec.ts`). READMEs updated for the memory-skills hooks and the workspaces grid
  hook + keyframes.

### Reference Map

- Targets: `src/ui/harness/graph/run-graph-mini/*`,
  `src/ui/harness/memory/harness-memory-skills/*`,
  `src/ui/harness/workspaces/harness-workspaces-list/*`.
- Analogs: B14 `chat-history/theme.ts` + `chat-history.component.html` (hook removal, data-slot,
  public theme); B13/B14 `b14-standards.test.ts` (standards test contract); B15
  `chat-progress`/`chat-message` (hook-free theme strings, no text opacity, data hooks).
- Kit primitives used: `ngx-decaf-container`, `ngx-decaf-card`, `ngx-decaf-card-title`,
  `ngx-decaf-searchbar`, `ngx-decaf-select`, `ngx-decaf-tab`, `ngx-decaf-list`,
  `ngx-decaf-table`, `ngx-decaf-empty-state`, `ngx-decaf-spinner`, `ngx-decaf-badge`,
  `ngx-decaf-icon`, `ngx-decaf-button`, `DcfTranslatePipe`, `Dynamic`, `IDecafComponent`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities with `dark:` pairs and `.dcf-palette-dark`; no hex/rgb/oklch literals in themes.
- Rules applied: `AGENTS.md` Frontend rules; `evidence/STANDARDS.md` §5 R1–R10, §6 B12 row,
  §7 greps; `evidence/ELEMENTS.md` (standards-only: no native-element swaps for B12);
  parallel-lane rules; B3/B8/B10/B13/B14 review lessons.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: readonly theme -> public readonly theme in the 4 B12 components vs keeping protected — the rebuilt for-angular dist requires public theme on IDecafComponent (same decision approved in B7-B14).`

`DECISION FLAGGED FOR REVIEW: harness-workspaces-card.component.ts gained styleUrl + a new minimal :host scss file vs leaving the component without styleUrl — R2 requires templateUrl/styleUrl on every component; the card markup is unchanged otherwise.`

`DECISION FLAGGED FOR REVIEW: dcfh-fade-rise keyframe reference replaced by a local dcf-harness-workspaces-enter keyframe in the component SCSS vs editing src/frontend/src/global.scss or keeping the dcfh- prefix — global.scss is out of scope and the dcfh- prefix is banned; same keyframe values preserved and reduced-motion respected.`

`DECISION FLAGGED FOR REVIEW: harness-memory-skills keeps its native buttons/inputs/table/fieldset/legend vs swapping to library controls — B12 is standards-only and evidence/ELEMENTS.md does not list this folder; README documents keeping them as the accessibility contract.`

`DECISION FLAGGED FOR REVIEW: preview table caption added using the existing harness.memory.skills.tableCaption key (visuallyHidden slot) vs a new i18n key — the key already ships in both catalogs and the table is a preview duplicate of the main table caption.`

`DECISION FLAGGED FOR REVIEW: run-graph-mini edge/node stroke colours raised to gray-500/gray-600 light and gray-400/gray-300 dark vs preserving base classes — WCAG 2.2 non-text contrast (>=3:1) and no text pair below AA; verified with contrast_checker.py (see below).`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD=1`, 43 `ERROR` blocks, all outside B12 (other lanes' `TS2420`/`Model<false>` drift); grep for the three B12 folders -> 0 matches.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 152 passed, 154 total`; only failures are the accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`); `b12-standards.test.ts` 8/8 passed (and after restoring the mutation test: 8/8).
- Mutation proof: reintroducing `dcf-harness-run-graph-mini__title` into `theme.ts` made the B12 standards test exit 1 (failed) before restoring.
- `./node_modules/.bin/eslint <changed B12 TS/specs/tests>` -> only pre-existing diagnostics: missing `@angular-eslint/*` rule definitions in comments and the pre-existing unused `EVENTS_URL` in the B13 `agent-chat.component.spec.ts`; zero new diagnostics in B12 files.
- `git diff --check -- <B12 paths>` -> exit 0.
- Standards greps (§7) over the three folders: zero BEM/state/legacy-prefix hooks, zero inline `template:`/`styles:`/`style=`/`[style.`, zero non-`ngx-decaf` selectors, every folder has `theme.ts`; stale-hook scan clean over tests/specs (including `tests/e2e` and `tests/parity`).
- `data-testid` counts never decrease vs `11ac144`.
- Accessibility scanner per folder after fixes: only reusable-fragment findings (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` on embedded `h2`/`h3`/`h4`) triaged as components rendered inside the app shell/page that owns the landmarks and h1; zero `aria-live-missing` after adding explicit `aria-live`; zero `table-no-caption` after the preview caption.
- Contrast correction (fix round 1): the resolved dark palette tokens are primary-400 `#5a5a5a`, primary-200 `#a9a9a9`, error-400 `#c26256`, error-300 `#d78f85` and error-600 `#7e0004`; the fix-round-1 report `evidence/B12-FIX1-IMPLEMENTER-REPORT.md` records the failing pairs and the AA-safe replacements.
- Contrast (`contrast_checker.py` on resolved token values, light / dark): success-700 `#075925/#ffffff` 8.52, `#075925/#f9fafb` 8.15, `#075925/#e7fbf6` 7.92, `#075925/#d9f8f3` 7.58 PASS; dark success `#4ade80/#101828` 10.18, `#d9f8f3/#101828` 15.78, `#d9f8f3/#162c31` 12.98, `#d1d5dc/#162c31` 9.91 PASS; warning-800 `#3f0f08/#ffffff` 16.37 PASS, dark warning-tint `#fff1d6/#101828` 15.89 PASS; danger-shade `#b91c1c/#ffffff` 6.47, `#b91c1c/#fef2f2` 5.91, `#b91c1c/#fee2e2` 5.30 PASS, dark danger-tint `#fef2f2/#101828` 16.22, `#fef2f2/#18202b` 14.99 PASS; gray-600 `#4a5565/#ffffff` 7.56, `#4a5565/#f3f4f6` 6.87, `#4a5565/#f5f5f5` 6.93, `#4a5565/#e5e7eb` 6.10 PASS; dark gray-300 `#d1d5dc/#364153` 7.00, gray-400 `#99a1af/#101828` 6.82, `#99a1af/#1e2939` 5.64 PASS; gray-500 `#6a7282/#ffffff` 4.84, `#6a7282/#f9fafb` 4.63 PASS; neutral-500 `#737373/#ffffff` 4.74 PASS; neutral-600 `#525252/#f5f5f5` 7.17 PASS; neutral-300 `#d4d4d4/#262626` 10.21 PASS; cyan `#ffffff/#007595` 5.28, `#ffffff/#005f78` 7.22, `#101828/#00d3f2` 9.80, `#101828/#53eafd` 12.30 PASS; dark focus/borders primary-600/300 verified against light/dark surfaces (>=3:1). All listed pairs >= 4.5:1 (UI rules >= 3:1).

### Accessibility audit (B12 row)

| Batch                                                                    | Skill commands                                                                                          | Result                                                                | Resolved real violations                                                                                                                                          | Triaged false positives / gaps                                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B12 `run-graph-mini`, `harness-memory-skills`, `harness-workspaces-list` | `a11y_scanner.py <folder> --format text` per folder; `contrast_checker.py` on resolved light/dark pairs | Only fragment/page-level landmarks remain; all AA contrast pairs pass | explicit `aria-live` on 10 alert/status elements; preview table caption added; text opacity removed from disabled buttons; graph edge/node stroke contrast raised | `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` = reusable components rendered inside the app shell/page (same triage as B5/B6/B8/B9/B10/B13/B14) |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (accepted
for-angular dist drift outside this batch). Owner must check light and dark, wide and 390 px:
run-graph-mini SVG nodes/edges/viewport focus; memory-skills table/panels/preview/history and
disabled buttons; workspaces list cards grid (375/640/1024 breakpoints), card entrance
animation and reduced-motion, table tab, bookmark/start/delete actions.

### Files changed (B12)

- `src/ui/harness/graph/run-graph-mini/{theme.ts,run-graph-mini.component.ts,run-graph-mini.component.html}`
- `src/ui/harness/memory/harness-memory-skills/{README.md,theme.ts,harness-memory-skills.component.ts,harness-memory-skills.component.html}`
- `src/ui/harness/workspaces/harness-workspaces-list/{README.md,theme.ts,harness-workspaces-list.component.ts,harness-workspaces-list.component.html,harness-workspaces-list.component.scss,harness-workspaces-card.component.ts,harness-workspaces-card.component.html,harness-workspaces-card.component.scss}`
- `tests/unit/frontend/harness-ui/b12-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B12-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `IHarnessRunGraphMiniTheme`/`harnessRunGraphMiniTheme`,
`IHarnessMemorySkillsTheme`/`harnessMemorySkillsTheme`, `IHarnessWorkspacesListTheme`/
`harnessWorkspacesListTheme`, public `theme` on `RunGraphMini`, `HarnessMemorySkillsComponent`,
`HarnessWorkspacesList`, `HarnessWorkspaceCardComponent`; README gotchas for memory-skills and
workspaces-list.

Commit: one batch commit via exact-pathspec `git add --pathspec-from-file` and
`git commit -m "DECAF-895 refactor(ui-harness): batch B12 decaf standards" --only --pathspec-from-file`
(never amended, never pushed).

### Tokens

- implementer B12: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
