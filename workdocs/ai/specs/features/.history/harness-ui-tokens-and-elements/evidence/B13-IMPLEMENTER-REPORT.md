# Implementer report — batch B13 (agent chat/artifact family, 8 folders)

Task page: `working/harness-ui-b13-b14-implementer.md` (page id `01a28c68-8536-7242-957c-f16d80c0efc4`,
`truncated: false`, 1,993 chars), following `working/harness-ui-b15-implementer.md`,
`working/harness-ui-b3-implementer.md` and `working/harness-ui-parallel-rules.md`. Scope: batch B13
only (standards-only) — `src/ui/agent/components/agent-chat`, `chat-agent-step`, `chat-approval`,
`chat-artifact-console`, `chat-artifact-diff`, `chat-artifact-skeleton`, `chat-artifact-toolbar`,
`chat-artifact-version-footer`, their sibling specs/themes/templates/READMEs, and the new
`tests/unit/frontend/harness-ui/b13-standards.test.ts`. B14 is committed separately. No B15
folder, `REPORT.md`, shared stylesheet, `angular.json`, or upstream file was edited.

## What was built (batch B13)

- **S3 standards conversion:** every `dcf-*__*` / `--modifier` hook was removed from the eight
  theme maps, templates, SCSS and specs. Only the non-BEM root hooks stay (`dcf-agent-chat`,
  `dcf-chat-agent-step`, `dcf-chat-approval`, `dcf-agent-artifact-console`,
  `dcf-agent-artifact-diff`, `dcf-agent-artifact-skeleton`, `dcf-agent-artifact-toolbar`,
  `dcf-agent-artifact-version-footer`) plus `dcf-touch-target`. State is exposed by attributes
  (`data-status`, `data-tool-call-suspended`, `data-level`, `data-kind`, `data-side`,
  `data-line-kind`, `data-role`, `data-active`/`data-aria` where already present) and stable
  `data-slot` hooks on the rendered element; library-button hooks are mirrored onto the inner
  `<button>` with `HarnessInnerAriaDirective` (`data-slot="clear"`, `"mode-side"`, `"mode-inline"`).
  `theme` was made public `readonly` in the 8 components that declared it protected, matching the
  current `IDecafComponent` contract (TS2420 gone in all B13 files).
- **SCSS rule map (R7):**
  - `chat-artifact-skeleton.component.scss` — `.dcf-agent-artifact-skeleton__bar` (`linear-gradient(90deg, transparent, currentColor, transparent)`, `background-size: 200% 100%`, `opacity: .18`) mapped to Tailwind utilities on `theme.bar`: `bg-linear-to-r from-transparent via-current/20 to-transparent bg-[length:200%_100%]` (the 18% opacity is carried by the `current/20` alpha so no opacity utility dims text; the host text colour inherits `text-gray-600 dark:text-gray-300`). SCSS reduced to `:host { display: block; }`.
  - `chat-history-item.component.scss` (B14, listed here for the shared item component) — the
    forced-colors `.dcf-chat-history-item--active` outline rule moved to utilities
    `forced-colors:outline-1 forced-colors:outline-[Highlight] forced-colors:outline-offset-[-1px]`
    on `theme.active`; SCSS reduced to `:host`.
  - `chat-agent-step`, `chat-approval` SCSS already comment-only; `agent-chat` and the artifact
    components keep only `:host` geometry; no rule was dropped without a mapping.
- **Template hooks and selectors:** `data-slot` added to templates (`banner`, `body`, `history`,
  `main`, `empty`, `message`, `message-content`, `typing`, `telemetry`, `structured`, `composer`,
  `composer-selectors`, `name`, `id`, `chip`, `error`, `header`, `title`, `tool`, `run-id`,
  `payload-title`, `run`, `stats`, `stat-added`, `stat-removed`, `modes`, `side`, `side-row`,
  `side-cell` + `data-side`, `line` + `data-line-kind`, `number`/`sign`/`text`/`sr`, `full`,
  `inline`, `bar`, `label`, `handle`, `grip`, `count`, `row`, `body`, `time`, `level`, `text`,
  `old`/`inline` mode buttons via inner hooks). Specs query those hooks/roles; no assertion was
  weakened (state checks moved to `data-role`/`data-slot`/theme-class tokens).
- **S4 accessibility:** removed `opacity-80` from the agent-chat system-message text and the
  console level text; added explicit same-line `aria-live="assertive"` to the two agent-chat error
  banners, `aria-live="assertive"` to the agent-step error and `aria-live="polite"` to both
  artifact-skeleton status regions (one `aria-live` per element). `chat-artifact-console`
  `[style.height.px]` was replaced by `[ngStyle]="{ height: height() + 'px' }"` to satisfy R2
  while preserving the rendered `style` height the spec asserts. Decorative icons gained
  `aria-hidden="true"` where the template exposed them as decoration.
- **Contrast fixes (AA in both themes):**
  - `chat-approval`: approve button `bg-success`/`hover:bg-success-shade` white-on-green was
    3.30:1 light / 1.74:1 dark -> `bg-success-700` + `hover:bg-success-700/90` (8.48:1 light /
    5.20:1 dark); status chip pending `text-warning-shade` (2.7:1 on light) -> `text-warning-800`
    dark pair kept; approved `text-success-shade` (2.99:1 light) -> `text-success-700`.
  - `chat-agent-step`: error paragraph dark text on light `bg-danger-tint` was 1:1 in dark ->
    `dark:bg-danger/10 dark:border-danger/40 dark:text-danger-tint`; running/success/failed/
    suspended status backgrounds that stayed light tints in dark (`dark:bg-*-tint`) became
    dark-surface tints (`dark:bg-success-500/10`, `dark:bg-danger/10`, `dark:bg-warning/10`) with
    dark borders; icon/id `text-gray-500` on tinted surfaces -> `text-gray-600 dark:text-gray-400`.
  - `chat-artifact-diff`: line number `text-gray-500` on `red-50` (4.43:1) -> `text-gray-600
dark:text-gray-400`. `chat-header` and `chat-history-item` belong to the B14 row and are
    reported in `B14-IMPLEMENTER-REPORT.md`.
- **Tests and docs:** `b13-standards.test.ts` (7 tests: `theme.ts` present, `@Dynamic()`/
  `ngx-decaf-*`/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy-prefix/inline
  styles/unexpected native elements/colour literals/`prefers-color-scheme`, `data-testid` count
  never below `11ac144`, uid-derived ids, single `aria-live` per tag and no text opacity, tests
  and specs free of removed B13 hooks across `tests/e2e`, `tests/parity`, `tests/unit` and
  `src/ui/**/*.spec.ts`). READMEs updated where behaviour changed
  (`chat-artifact-skeleton/README.md` gradient note; `chat-history-item/README.md` belongs to B14).
  JSDoc summaries of `agent-chat` theme updated (root hook only).

### Reference Map

- Targets: `src/ui/agent/components/{agent-chat,chat-agent-step,chat-approval,chat-artifact-console,chat-artifact-diff,chat-artifact-skeleton,chat-artifact-toolbar,chat-artifact-version-footer}/*`.
- Analogs: B8 `src/ui/agent/components/chat-artifact/{theme.ts,chat-artifact.component.html}` and
  `chat-artifact-document/chat-artifact-document.component.spec.ts` (data-slot hooks, public
  `theme`, theme slot assertions); B7 `chat-message-actions/chat-message-actions.component.html`
  and `.spec.ts` (`HarnessInnerAriaDirective` inner-control data hooks, unstyled buttons); B10
  `genui-gantt/theme.ts` (state maps and `[ngStyle]` geometry); B9 `genui-node/theme.ts` (AA-safe
  muted ink on tinted surfaces).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-empty-state`, `ngx-decaf-spinner`,
  `DcfChatIconComponent` (`ngx-decaf-chat-icon`), `DcfTranslatePipe`, `Dynamic`,
  `HarnessInnerAriaDirective` (`src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:1-55`).
- Styles/tokens inherited: harness entry `src/ui/harness/styles/variables.css:1-3` +
  `tokens.css`; Tailwind palette utilities (`gray-*`, `neutral-*`, `primary-*`, `success-*`,
  `warning-*`, `error-*`, `danger`, `amber/red/green/teal-*`) with `dark:` pairs and
  `.dcf-palette-dark`; no hex/rgb/oklch literals in component themes.
- Rules applied: `AGENTS.md` Frontend rules; `evidence/STANDARDS.md` §5 R1–R10, §6 B13 row, §7
  greps; `evidence/ELEMENTS.md` §2–§4 B13 (standards-only); parallel-lane rules (exact-pathspec
  commit, no `REPORT.md` edit); B1/B2/B7/B8/B10 review lessons.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: readonly theme -> public readonly theme in the 8 B13 components vs keeping protected — the rebuilt for-angular dist requires a public theme on IDecafComponent; ng build reported TS2420 on every B13 component before the change and zero B13 errors after (same decision approved in B7/B8/B9/B10).`

`DECISION FLAGGED FOR REVIEW: chat-artifact-skeleton bar shimmer moved from component scss linear-gradient to Tailwind bg-linear-to-r from-transparent via-current/20 to-transparent bg-[length:200%_100%] vs keeping the scss rule under a non-BEM hook — utilities express the static gradient and size; the 18% opacity is carried by the via-current/20 alpha (no opacity utility on text); scss is host-only.`

`DECISION FLAGGED FOR REVIEW: chat-artifact-console dynamic height [style.height.px] -> [ngStyle]="{ height: height() + 'px' }" vs removing height binding — R2 bans inline [style.*] bindings; ngStyle preserves the rendered style attribute the existing height spec asserts and is the B10 precedent for runtime geometry.`

`DECISION FLAGGED FOR REVIEW: chat-artifact-diff sideCellPrevious/sideCellCurrent hooks replaced by data-side="previous|current", with the two theme slots kept as harmless 'min-w-0' utilities vs deleting the slots — keeps the existing theme-slot contract test meaningful while state is carried by data-side.`

`DECISION FLAGGED FOR REVIEW: chat-artifact-skeleton variant hooks 'dcf-agent-artifact-skeleton--full/inline' replaced by 'flex-col'/'items-center' utilities vs empty strings — keeps the variant slot assertion (classList.contains) meaningful after hook removal; the existing full/inline slots carry the complete layout.`

`DECISION FLAGGED FOR REVIEW: chat-approval and chat-agent-step status colours changed to AA-safe palette utilities vs preserving base colour pairs — S4/R9 requires >=4.5:1 text in both themes; approved status chip/button and pending chip failed in light/dark, and agent-step dark status backgrounds/danger text failed in dark; contrast_checker.py proves the replacements pass.`

`DECISION FLAGGED FOR REVIEW: agent-chat.component.spec.ts already had uncommitted B15-lane selector migrations (chat-message data-slot) when this batch started; editing the file for B13's own hooks carries those pre-existing selector lines in the B13 commit vs leaving them uncommitted — the file belongs to B13 and its own selectors had to move; no B15 implementation file was touched.`

`DECISION FLAGGED FOR REVIEW: ng build reports 50 errors outside this batch (TS2420 protected theme in neighbouring lanes/other folders, Model<false>, etc.) vs the historical 3-error baseline — zero errors name any B13 file after the public-theme fix; verified by grep over /tmp/b13-b14-ng3.log.`

`DECISION FLAGGED FOR REVIEW: component specs under src/ui are not executable by the repo jest/ng-test config (tsconfig.spec includes src/frontend/src only); Angular build compiles templates with strictTemplates, TypeScript parse diagnostics clean, and specs were migrated statically as in B8/B10.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD=1`, 50 `ERROR` blocks, all outside B13 (`TS2420` other folders + `Model<false>` drift); grep for the eight B13 folders -> 0 matches. Before the public-theme fix the same build named 7 B13 components (TS2420), all cleared.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 13 passed, 14 total; Tests: 2 failed, 135 passed, 137 total`; only failures are the accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`); `b13-standards.test.ts` 7/7 passed.
- `./node_modules/.bin/eslint <changed TS/specs/tests>` -> only pre-existing diagnostics: unused `EVENTS_URL` in `agent-chat.component.spec.ts:56`, missing rule `@angular-eslint/no-output-native` in `chat-attachment-input.component.ts:59` and `chat-code-block.component.ts:314` (comments present at base).
- `git diff --check` -> exit 0.
- Standards greps (§7) over the eight folders: zero BEM `__`/`--` hooks, zero `is-`/`has-`/`ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` hooks, zero inline `template:`/`styles:`/`style=`/`[style.`, zero non-`ngx-decaf` selectors, every folder has `theme.ts`; stale-hook scan clean over tests/specs.
- `data-testid` counts never decrease vs `11ac144` (0 base per folder).
- Accessibility scanner per folder after fixes: only reusable-fragment findings (`landmark-no-main`,
  `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` on embedded `h2`/`h3`) — triaged
  as components rendered inside the app shell/page that owns the landmarks and h1; zero
  `aria-live-missing` remain (fixed on both agent-chat banners, agent-step error, both skeleton
  status regions, attachment-input error).
- Contrast (`contrast_checker.py` on resolved token values, light / dark): approve white on
  `success-700` `#ffffff/#075925` 8.48 and dark `#ffffff/#257c45` 5.20 PASS; pending chip
  `#3f0f08/#fff1d6` 14.68 PASS; approved chip `#075925/#d9f8f3` 7.54 PASS; rejected chip
  `#b91c1c/#fee2e2` 5.30 PASS; danger error dark `#fee2e2/#271d29` PASS; success/danger/warning
  dark status backgrounds `#d1d5dc/#162c31`, `#d1d5dc/#18202b` PASS; diff active mode light
  `#ffffff/#171717` PASS; diff number `#4a5565/#fef2f2` PASS (6.9); history-item preview/meta
  `#4a5565/#e6e6e6` 6.04 and `#4a5565/#f3f4f6` 6.87 PASS; console/code-block dark surfaces
  (`#99a1af/#460809` 6.20, `#99a1af/#461901` 5.76, `#99a1af/#030712` 7.73, token colour pairs
  against `#0a0a0a` >=9.5) PASS. Same-pair grep over the batch for `text-gray-500` shows only
  neutral (white/gray-50/gray-900) or intentionally dark (console/code-block) surfaces.
  **Correction after review round 1:** the earlier `#030712/#e7e8e9` 16.38 claim used the dark
  `--dcf-harness-color-primary` (`#e7e8e9`), not the resolved `--color-primary-400` (`#5a5a5a`,
  which is identical in both palettes). The dark `primary-400` pairs actually failed AA
  (`#030712/#5a5a5a` 2.92 text; `#5a5a5a/#101828` 2.57 UI; `#5a5a5a/#1e2939` 2.13 UI;
  `#5a5a5a/#171717` 2.60 UI; `#5a5a5a/#0a0a0a` 2.87 UI) and were fixed in
  `evidence/B13-FIX1-IMPLEMENTER-REPORT.md` with `primary-300` (`#868686`):
  `#030712/#868686` 5.53 text, `#868686/#101828` 4.87 UI, `#868686/#1e2939` 4.03 UI,
  `#868686/#171717` 4.92 UI, `#868686/#0a0a0a` 5.44 UI.

### Accessibility audit (B13 row)

| Batch                                                                                                                                                                                  | Skill commands                                                                                          | Result                                                                | Resolved real violations                                                                                                                                                                                                                                                                           | Triaged false positives / gaps                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B13 `agent-chat`, `chat-agent-step`, `chat-approval`, `chat-artifact-console`, `chat-artifact-diff`, `chat-artifact-skeleton`, `chat-artifact-toolbar`, `chat-artifact-version-footer` | `a11y_scanner.py <folder> --format text` per folder; `contrast_checker.py` on resolved light/dark pairs | Only fragment/page-level landmarks remain; all AA contrast pairs pass | explicit `aria-live` added on two agent-chat error banners, agent-step error, both skeleton status regions; text opacity removed; approved/pending chips and approve button and agent-step dark status/error backgrounds contrast-fixed; inner-control `data-slot` via `HarnessInnerAriaDirective` | `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` = reusable components rendered inside the app shell/page (same triage as B5/B6/B8/B9/B10) |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (accepted
for-angular dist drift outside this batch). Owner must check light and dark, wide and 390 px:
agent-chat error banners/system message/structured panel; agent-step status backgrounds and error;
approval approve/reject buttons and status chips; artifact console resize/height, level tints and
live region; diff mode toggle, inline/side rows and stats; skeleton bars/gradient/inline label;
toolbar active state; version footer; plus the B14 components in the B14 report.

### Files changed (B13)

- `src/ui/agent/components/agent-chat/{theme.ts,agent-chat.component.ts,agent-chat.component.html,agent-chat.component.spec.ts}` (spec also carries pre-existing B15-lane chat-message selector migration lines)
- `src/ui/agent/components/chat-agent-step/{theme.ts,chat-agent-step.component.html,chat-agent-step.component.spec.ts}`
- `src/ui/agent/components/chat-approval/{theme.ts,chat-approval.component.html,chat-approval.component.spec.ts}`
- `src/ui/agent/components/chat-artifact-console/{theme.ts,chat-artifact-console.component.ts,chat-artifact-console.component.html,chat-artifact-console.component.spec.ts}`
- `src/ui/agent/components/chat-artifact-diff/{theme.ts,chat-artifact-diff.component.ts,chat-artifact-diff.component.html,chat-artifact-diff.component.spec.ts}`
- `src/ui/agent/components/chat-artifact-skeleton/{theme.ts,chat-artifact-skeleton.component.ts,chat-artifact-skeleton.component.html,chat-artifact-skeleton.component.scss,chat-artifact-skeleton.component.spec.ts}`
- `src/ui/agent/components/chat-artifact-toolbar/{theme.ts,chat-artifact-toolbar.component.ts,chat-artifact-toolbar.component.html,chat-artifact-toolbar.component.spec.ts}`
- `src/ui/agent/components/chat-artifact-version-footer/{theme.ts,chat-artifact-version-footer.component.ts,chat-artifact-version-footer.component.html,chat-artifact-version-footer.component.spec.ts}`
- `tests/unit/frontend/harness-ui/b13-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B13-IMPLEMENTER-REPORT.md` (new)

Commit: one batch commit via exact-pathspec `git add --pathspec-from-file` and
`git commit -m "DECAF-895 refactor(ui-harness): batch B13 decaf standards" --only --pathspec-from-file`
(never amended, never pushed).

### Tokens

- implementer B13: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
