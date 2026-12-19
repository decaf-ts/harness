# Implementer report — batch B9 (genui-node, 1 folder)

Scope of this run: batch B9 only — `src/ui/gen-ui/components/genui-node` (`genui-node.component.*`,
`theme.ts`, `README.md`, the sibling `genui-node.component.spec.ts`), the two cross-component spec
selector migrations it required (`genui-block.component.spec.ts`, `genui-fence.component.spec.ts`),
and the new `tests/unit/frontend/harness-ui/b9-standards.test.ts`. S1 and B1–B6 were not redone;
`tokens.css`, `variables.css`, `angular.json`, `_genui-palette.scss` and other folders were not
touched (the two spec selector migrations are the documented exception).

### What was built (batch B9)

- **Native-element swaps (S2, ELEMENTS.md batch B9):**
  - 13 buttons -> unstyled `ngx-decaf-button` (`[unstyled]`, `[className]`, `(clickEvent)`,
    `[disabled]`, `[ariaPressed]`): table export, copy, quiz options, quiz submit/reset, choices
    options/submit, submit, reset, segmented options, node button, entity-card actions.
  - 8 inputs -> `ngx-decaf-input` (text/email/number/color types and typed `date` for the
    date-picker node), `ngx-decaf-password-field` when `inputType === "password"`,
    `ngx-decaf-checkbox` (checkbox and `[switcher]="true"` switch), `ngx-decaf-radio` (radio
    node), `ngx-decaf-range` (slider).
  - 2 textareas -> `ngx-decaf-text-area` (`[autoGrow]="false"`, rows, label, input/blur outputs).
  - 1 select + 2 options -> `ngx-decaf-select` with computed `selectOptions()`/`selectValue()`.
  - 8 labels, 1 fieldset + 1 legend -> library labels (visible or sr-only) and `ngx-decaf-radio`
    (`role="radiogroup"`); 4 `<img>` -> `ngx-decaf-image`.
  - `details`/`summary`, `<a>`, `<audio>`, `<video>`, `<svg>`, `<canvas>`, `<form>` remain the
    allowed native exceptions. The table node keeps its native table (flagged).
- **S3 standards conversion (same folder):** all 1,111 scss lines and every `genui-*` class hook
  were removed; every visual rule moved to Tailwind palette utilities in `theme.ts` with `dark:`
  pairs in the same class string (no hex/rgb/oklch literals, `.dcf-palette-dark` only). The
  stylesheet now holds only the `:host { display: block; min-width: 0; }` geometry and the
  `_genui-palette.scss` mixin include (required by `genui-palette.spec.ts`). Runtime geometry
  (grid template columns/span, col gap/width, progress width/left, arrow length, compare height,
  carousel min-width, icon font size, model-authored colours) uses `[ngStyle]`; no `[style.*]`
  binding or `style=` attribute remains. State travels through `data-gated`, `data-tone`,
  `data-size`, `data-state`, `data-*`, ARIA (`aria-pressed`, `aria-disabled`, `role`) and complete
  theme-map slots selected by helper methods; the root keeps the non-BEM `dcf-genui-node` hook
  and stable `data-testid` hooks (`genui-node`, `genui-node-gate`, `genui-fallback`, `genui-text`,
  `genui-card*`, `genui-row`, `genui-grid*`, `genui-table`, `genui-steps*`, `genui-keyvalue`,
  `genui-timeline*`, `genui-quiz*`, `genui-button`, `genui-submit`, etc.).
- **S4 accessibility:** every native control is a library component with its own accessible name
  and label association; ids derive from `fieldId(key)` (`${uid}-${key}`) for external date
  labels and radio names; the radio node uses the uid-derived name for ungrouped radios; select
  carries a real accessible name (`[label]` or `[placeholder]` from label/id/`—`, never the bare
  "Select"); quiz result `role="status"` has one explicit `aria-live="polite"` on the same tag;
  progressbar carries `aria-label`; avatar got `role="img"`; the table got a sr-only `<caption>`
  and `th scope="col"`.
- **Tests:** `tests/unit/frontend/harness-ui/b9-standards.test.ts` (7 tests: `theme.ts` presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy-prefix/
  genui class hooks/inline styles/unexpected native elements with the documented table line,
  data-testid count never below `11ac144`, uid-derived ids, select names + single `aria-live` per
  tag, tests free of removed B9 class hooks). `genui-node.component.spec.ts`, `genui-block` spec
  and `genui-fence` spec selectors migrated to `data-testid`/`data-gated`/inner-button selectors
  without weakening assertions.

### Reference Map

- Targets: `src/ui/gen-ui/components/genui-node/{genui-node.component.html,.ts,.scss,.spec.ts,theme.ts,README.md}`.
- Analogs: `src/ui/harness/board/harness-board-page/theme.ts:185-332` (complete slot maps and
  palette pairs), `src/ui/harness/workflow/harness-block-inspector/harness-block-inspector.component.html:20-37`
  (`ngx-decaf-label` + `ngx-decaf-input`), `:47-57` (`ngx-decaf-text-area`), `:211-220`
  (`ngx-decaf-select` with `[options]`/`[placeholder]`/`(changeEvent)`),
  `src/ui/harness/studio/harness-agent-editor/harness-agent-editor.component.html:31-43`
  (label/input pairs), `src/ui/gen-ui/components/genui-node/genui-node.component.html:1-8`
  (root bindings).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-password-field`,
  `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-checkbox`, `ngx-decaf-radio`,
  `ngx-decaf-range`, `ngx-decaf-image`, `ngx-decaf-label`, `ngx-decaf-alert`,
  `ngx-decaf-badge`, `ngx-decaf-tab`, `NgStyle`, `Dynamic`.
- Library source read (read-only): `/home/demerson/development/pdm/decaf/for-angular/src/lib/components/{button,image,form-elements/{input-field,password-field,text-area,select,label,checkbox,radio,range,date-picker}}/*`
  and `directives/{form-field,form-selector-field,base}/*`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `white`, `primary-*`, `secondary-light-*`, `success-*`, `warning-*`,
  `error-*`) with `dark:` pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` §5 R1–R10, §7 greps; `evidence/ELEMENTS.md` §2;
  AGENTS.md Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes,
  no BEM); parallel-lane rules (commit pathspec only, no `REPORT.md` edit).
- Gaps recorded (no library edits made): `ngx-decaf-input`/`ngx-decaf-text-area` do not forward
  host `aria-label` (labels come from `[label]` or linked `ngx-decaf-label`); `ngx-decaf-image`
  has no `loading` input (the previous `loading="lazy"` was dropped); `ngx-decaf-fieldset` is
  model/CRUD-driven so the radio node replaced the fieldset/legend with `ngx-decaf-radio`'s
  labelled radiogroup.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: table node keeps its native <table> vs converting to ngx-decaf-table — per-cell bar/ring/spark/index renderers and computed totals do not fit the model-driven DcfListComponent column shape without data-shape work; ELEMENTS.md says flag when the data shape does not fit; it now carries a sr-only caption and column scope attributes.`

`DECISION FLAGGED FOR REVIEW: runtime geometry and model-authored colours use [ngStyle] object bindings vs [style.*] bindings — grid template columns/cell span, col gap/width, progress width/left, arrow length, compare height, carousel min-width, icon font size and authored colour overrides are runtime px/percent/colour values that cannot be static utilities; the change removes every [style.*] binding and style attribute while keeping geometry in Angular's style API (same flagged pattern as B5/B6).`

`DECISION FLAGGED FOR REVIEW: date-picker node uses ngx-decaf-input type="date" vs ngx-decaf-date-picker — the flatpickr date-picker ignores min/max on its inner input and does not re-sync an externally reset value, while the typed input keeps the native date semantics, min/max constraints and reset behaviour; ELEMENTS.md batch B9 lists input -> ngx-decaf-input typed date/password/etc.; flagged for review.`

`DECISION FLAGGED FOR REVIEW: the ungrouped radio node name is derived from the component uid (fieldId('radio')) vs the old depth-based 'genui-radio-' + depth name — two radio node instances at the same depth would otherwise share one browser radio group; grouped radios still use the authored group name.`

`DECISION FLAGGED FOR REVIEW: onText/onNumber/onSelect/onToggle accept unknown event details ({ value }) or native events and extract the value; onSwitch/onRadio added for the library checkbox/radio changeEvent contracts vs keeping Event-typed handlers — library fields emit { value, event } details and do not forward native (input)/(change) events; behaviour and payloads are preserved.`

`DECISION FLAGGED FOR REVIEW: date range start/end labels are distinct ("… (start)" / "… (end)") and the single date fallback is "date" vs the old duplicated aria-label on both range inputs — one accessible name per control; literals match the old fallback strings (no new i18n keys).`

`DECISION FLAGGED FOR REVIEW: video node keeps no <track kind="captions"> — the GenuiVideo schema has only src/alt/poster/loop/muted/aspectRatio and no caption source, so the scanner's media-no-captions finding is flagged as a schema gap rather than adding an empty invalid track.`

`DECISION FLAGGED FOR REVIEW: ngx-decaf-image drops loading="lazy" vs native <img loading="lazy"> — the library image component exposes no loading input; ELEMENTS.md replacement table requires ngx-decaf-image.`

`DECISION FLAGGED FOR REVIEW: tests/e2e and other tests had no genui-node class selectors; two cross-component specs in other batches' folders were edited for selector migration only — genui-block.component.spec.ts (genui-node hooks -> data-testid/data-gated) and genui-fence.component.spec.ts (.genui-button -> [data-testid="genui-button"] button) — required because B9 removed those class hooks; no other file outside the B9 folder changed.`

`DECISION FLAGGED FOR REVIEW: the cross-entry genui-visual-wiring.spec.ts inside the genui-node folder still queries .genui-visual__*/genui-panel__* hooks owned by B17 — left untouched (not B9 classes); b9-standards.test.ts excludes *.spec.ts from the production-code hook scan and its stale-selector test targets only B9-removed hooks.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> exit 1 with 74 errors, **none naming genui-node**; the environment's `node_modules/@decaf-ts/for-angular` dist symlink was rebuilt concurrently at 23:03 local (IDecafComponent now requires a public `theme` member) so every committed B1–B6 component (and other-genui components) reports `TS2420 Property 'theme' is protected ... but public`; the app bundle does not import genui-node, so `ngc` was run over the file with a temporary tsconfig (`../ui/gen-ui/components/genui-node/genui-node.component.ts`): **0 diagnostics in genui-node files**; the only diagnostics were the same protected-theme TS2420 on the 11 other genui components and `social-text.ts` (pre-existing environment drift). The temporary tsconfig was deleted. Re-run after waiting gave the same environment drift (74 errors, no genui-node).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` -> 1 failed suite / 8 passed, 2 failed / 89 passed / 91 total (3.132 s); only failures are `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected baseline because the build cannot emit); `b9-standards.test.ts` 7/7 passed and `b1`–`b6` standards tests passed.
- `./node_modules/.bin/eslint <changed TS/spec/test files>` -> exit 0.
- `git diff --check` on changed files -> exit 0.
- Standards greps over `src/ui/gen-ui/components/genui-node` (production files) -> BEM 0, state 0, legacy prefixes 0, inline `template:`/`styles:` 0, `style=` 0, `[style.*]` 0, non-`ngx-decaf` selectors 0, hex literals in theme.ts 0, missing theme.ts 0; HTML class hooks `genui-*` 0; acceptance grep `<button|input|textarea|select|label|option|table|img|fieldset|legend>` returns only `genui-node.component.html:264 <table [class]="theme.table" data-testid="genui-table">` (documented exception); data-testid count increased (0 -> 42).
- Accessibility scanner (`python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py src/ui/gen-ui/components/genui-node --format text`) -> 4 findings: 1 critical `media-no-captions` (video node; schema has no caption source — flagged) and 3 serious fragment/page-level (`landmark-no-main`, `landmark-no-skip-link`, `heading-missing-h1`) triaged because genui-node is a reusable fragment rendered inside the app shell, matching the B5/B6 fragment triage. `aria-live-missing` was resolved before closing (explicit `aria-live="polite"` on the quiz result status).
- `contrast_checker.py` representative pairs (all AA Normal Text PASS): light accent button `#ffffff/#2563eb` 5.17, dark accent button `#030712/#86b0f9` ~9.20, light danger `#ffffff/#5c0002` 14.42, dark danger `#030712/#fb4934` 5.85, light success `#ffffff/#075925` 8.52, dark success `#030712/#4ade80` 11.55, muted light `#ffffff/#6b7280` 4.83, muted dark `#030712/#9ca3af` 7.93, alt surface `#101828/#f3f4f6` 16.13, success tint `#075925/#d7edda` 6.90.

### Accessibility audit

| Batch | Skill commands | Result | Resolved real violations | Triaged false positives / schema gaps |
| --- | --- | --- | --- | --- |
| B9 `genui-node` | `a11y_scanner.py src/ui/gen-ui/components/genui-node --format text`; `contrast_checker.py` on 10 representative light/dark palette pairs | 4 findings (1 critical, 3 serious); contrast pairs all AA PASS | quiz `role="status"` missing explicit `aria-live` fixed; progressbar/avatar/date-label accessible names and table caption/scope added during conversion | `landmark-no-main`, `landmark-no-skip-link`, `heading-missing-h1` = reusable fragment inside app shell (same as B5/B6); `media-no-captions` = GenuiVideo schema has no caption track source (flagged decision) |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (for-angular dist drift / accepted baseline errors). Owner must check in the running app, light and dark, wide and 390 px: all genui-node vocabulary surfaces (`text`, row/col/grid/card, callout, badge, hero/stat, progress ring/bar, divider, avatar, arrow, icon, blocks, list, table with typed cells/export/total/wrap, charts donut/line/bars, tabs, steps, keyvalue, timeline, file-tree, diff, json/code, copy, accordion, breadcrumb, quiz with grade states, radio grouped/local, checkbox/switch, choices selected/recommended/disabled, submit/reset, input/password/textarea/editor/slider/select/segmented/date single+range, button tones/sizes/full, link, image/image-group/compare, audio/video, carousel, entity-card, popover) and their gated state; confirm dark palette tokens and focus rings.

### Files changed

- `src/ui/gen-ui/components/genui-node/README.md`
- `src/ui/gen-ui/components/genui-node/genui-node.component.html`
- `src/ui/gen-ui/components/genui-node/genui-node.component.scss`
- `src/ui/gen-ui/components/genui-node/genui-node.component.spec.ts`
- `src/ui/gen-ui/components/genui-node/genui-node.component.ts`
- `src/ui/gen-ui/components/genui-node/theme.ts`
- `src/ui/gen-ui/components/genui-block/genui-block.component.spec.ts` (selector migration only)
- `src/ui/gen-ui/components/genui-fence/genui-fence.component.spec.ts` (selector migration only)
- `tests/unit/frontend/harness-ui/b9-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B9-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `GenuiNodeComponent` class JSDoc and theme property, `LooseNode`,
`fieldId`, `textClass`, `rowClass`, `cardClass`, `progressClass`, `statValueClass`,
`arrowShaftClass`, `iconClass`, `blockCellClass`, `tableWrapClass`, `stepDotClass`,
`quizOptionClass`, `quizResultToneClass`, `choiceItemClass`, `buttonClass`, `nodeButtonClass`,
`segmentedOptionClass`, `segmentedActive`, `selectOptions`, `selectValue`, `selectPlaceholder`,
`radioOptions`, `radioValue`, `radioName`, `dateKey`, `dateLabel`, `sliderValue`, `compareClass`,
`onText`/`onNumber`/`onSelect`/`onToggle` (widened to library event details), `onSwitch`,
`onRadio`, `tableCellClass` (returns Tailwind class string); theme interface/const
`IGenuiNodeTheme`/`genuiNodeTheme` and its keyed type aliases.

Commit: one batch commit `DECAF-895 refactor(ui-harness): batch B9 native elements and standards`.

### Tokens

- implementer B9: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
