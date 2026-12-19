# Implementer report — batch B10 (genui-gantt, genui-map, genui-schedule, genui-social-post)

Task page: `working/harness-ui-b10-implementer.md` (page id `01a28c57-385c-7a81-ac02-306b00595ef6`,
`truncated: false`, 1,833 chars), following `working/harness-ui-b3-implementer.md` with the B10
substitutions and `working/harness-ui-parallel-rules.md` (the parallel rules win on commit method,
`REPORT.md` and `ng build`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base head when this batch started: `d9ef446`; concurrent lane commits `c47f935` (B9 review round 2)
  and `a3e58c5` (B8) landed during the run. `a3e58c5` accidentally swept the four changed
  `genui-map` component files (`genui-map.component.{html,scss,ts}`, `theme.ts`) into the B8
  commit; their current content is the B10 implementation (verified `git show a3e58c5 --name-only`),
  and this batch commit carries the remaining B10 files. No other lane file was staged, edited or
  reverted.

### What was built (batch B10)

- **Native-element swaps (S2, ELEMENTS.md batch B10):**
  - `genui-gantt`: 3 `<button>` -> unstyled `ngx-decaf-button` (group toggle, milestone control,
    task bar control). `(click)` -> `(clickEvent)`; `aria-label`/`aria-expanded` move to the inner
    native button through `[ariaLabel]`/`[ariaExpanded]`; hover/focus tracking uses host
    `mouseenter`/`mouseleave`/`focusin`/`focusout`; `data-genui-schedule-event` and the style/state
    attributes stay on the host.
  - `genui-map`: 1 `<button>` (location list option) -> unstyled `ngx-decaf-button` with
    `[ariaPressed]` and `(clickEvent)`. The live MapLibre pins stay imperative native buttons
    created in `renderMarkers` (MapLibre requires an `HTMLElement` marker); they are styled by the
    `theme.pin` / `theme.pinSelected` class strings directly on the element (no `::ng-deep`) and
    carry `data-genui-map-pin`.
  - `genui-schedule`: 1 `<button>` (event control) -> unstyled `ngx-decaf-button` with
    `[ariaLabel]`, `[ariaExpanded]`, `(clickEvent)` and host state/style attributes.
  - `genui-social-post`: 3 `<button>` (see-more x2, device switch options) -> unstyled
    `ngx-decaf-button` with `[ariaExpanded]` / `[ariaPressed]` / `(clickEvent)`; the inline
    see-more host carries `class="inline [&>div]:inline"` so the button stays inline in the post
    text. 4 `<img>` (avatars and attachment images) -> `ngx-decaf-image` with `[className]` and
    `[width]` for the avatars; the avatar box/initials size and media-cell fill are Tailwind
    utilities. `details`/`summary`, `<a>`, `<svg>`, `<foreign>`-free SVG canvas/rect/polyline,
    `<form>` were not present or remain allowed exceptions; the acceptance grep over B10 templates
    returns zero hits for the replaced tags.
- **S3 standards conversion (same folders):** every `genui-*` class hook was removed from templates,
  theme maps, scss and specs; every visual rule that was in the four stylesheets moved to Tailwind
  palette utilities in `theme.ts` with `dark:` pairs in the same class string (no hex/rgb/oklch
  literals, `.dcf-palette-dark` only). `theme` is public `readonly` to satisfy the current
  `IDecafComponent` contract. All `[style.*]` bindings became `[ngStyle]` custom-property maps or
  removed inline styles (geometry via `[ngStyle]`, validated model colours via `--event-color` /
  `--bar-ink`). State travels through `data-*`, ARIA, `data-slot` hooks and full replacement
  slots. `genui-map`, `genui-social-post` scss keep only `:host` geometry + the dark mixin;
  `genui-gantt` and `genui-schedule` keep only `:host` geometry, the irreducible `@container`
  rules (commented as chart internals, R7) and the dark mixin. `_genui-palette.scss` untouched.
- **S4 accessibility:** every swapped control has its accessible name/state on the inner native
  button; the social counter keeps `role="status"` with an explicit inline `aria-live="polite"`;
  the social verified check mark no longer uses a literal `#fff` (uses `fill-white
  dark:fill-gray-950`); labels/icons remain hidden from AT where decorative; focus-visible rings
  use palette tokens and `dark:` pairs; scrollable regions keep `role="region"` + `tabindex=0`.

### Selector → slot mapping (every original scss selector accounted for)

#### genui-gantt (1,133 lines → 84 lines host/container-query scss)

| Original selector(s) | Mapping |
| --- | --- |
| `.genui-gantt` (layout + `--gantt-*` vars) | `theme.root` (`dcf-genui-gantt m-0 min-w-0` + static `[--gantt-left-col/head-height/row-height]` utilities; font-dependent clamp terms had fixed fallbacks, so the resolved clamp/row/head values are used) |
| `__header`, `__title`, `__summary`, `__summary-now`, `__summary-now-dot`, `__empty` | `header`, `title`, `summary`, `summaryNow`, `summaryNowDot`, `empty` |
| `__shell`, `__viewport` (+`:focus-visible`), `__board` | `shell` (group for scrolled shadow), `viewport` (focus ring + scroll padding), `board` (runtime `--gantt-ticks`/`--gantt-tick-step`/`--gantt-track-pad` via `[ngStyle]`) |
| `__axis-row` + `__group-row` + `__group-axis-row` + `__task-row` (grid), `__axis-heading`/`__group-heading`/`__task-cell` sticky + scrolled shadow | `axisRow`/`groupRow`/`groupAxisRow`/`taskRow` (`grid-cols-[var(--gantt-left-col)_minmax(0,1fr)]`), `axisHeading`/`groupHeading`/`taskCell*` (shared `STICKY_CELL`, scrolled shadow via `group-data-[scrolled]`) |
| `__ruler`, `__ruler-inner`, `__track-inner`, `__tick` + `::after`, `__day-label`, `__day-label--weekend`, `__day-today`, `__now-dot`, `__now-line`, `__weekend-band`, `__guide`/`__guide--edge` | `ruler`, `rulerInner`, `trackInner`, `tick` (`after:` variants), `dayLabel`/`dayLabelWeekend` (complete replacement), `dayToday`, `nowDot`, `nowLine`, `weekend`, `guide` (`--edge` was byte-identical to the base rule: dead modifier dropped) |
| `__group`, `__axis-row + __group`, `__group-toggle` (+hover/focus-visible), `__chevron` + `[data-collapsed]`, `__group-name`, `__group-count`, `__group-track`, `__summary-bracket` + `::before`/`::after` | `group`/`groupFlush` via `groupClass()` (`border-t-0!` on the first group under the shared axis), `groupToggle`, `chevron`/`chevronCollapsed`, `groupName`, `groupCount`, `groupTrack`, `summaryBracket` (`before:`/`after:` variants) |
| `__task-row` bg/transition, `:is(:hover,:focus-within)`, sibling rule, `__task-cell`, `__task-row--child __task-cell`, swatch/diamond shared `--tone-fill/--bar-fill/--bar-ink` + `[data-tone]` rules, `__swatch*` | `taskRow` (`[&+&]:border-t`), `taskCell`/`taskCellChild`, `swatch`/`swatchDiamond` + `fills`/`customFill` via `fillClass()`, tone map in `barBodyTones` |
| `__task-meta`, `__task-head`, `__task-label`, `__task-time` + `@container gantt-cell`, `__task-hint`, `__track` | `taskMeta`, `taskHead`, `taskLabel`, `taskTime` (`dcf-genui-gantt-time` hook + scss `@container` rule), `taskHint`, `track` |
| `__bar`, `__bar-body`, `[data-partial-progress] __bar-body`, hover/focus body rules, `__bar-progress`, `__bar-inside-label` + `[data-progress-inside]` max, `__bar-outside-label` + `[data-side]`, `@container gantt-bar` six rules + partial-not-inside rule | `bar` + hooks (`barPartial`, `barLong`, `barInside`) via `barClass()`, `barBody` + `barBodyTones`/`barBodyCustom` via `barBodyClass()`, `barProgress` + `fillClass()`, `barInsideLabel` (max-width via `group-data-[progress-inside]`), `barOutsideLabel` (`data-[side=...]`), container rules kept in scss under `dcf-genui-gantt-bar` |
| `__milestone`, `__diamond` (+hover/focus scale), `__milestone-label` + `[data-side]` | `milestone`, `diamond` (+ `fillClass()`), `milestoneLabel` (`data-[side=...]`) |
| `__jump-chip` and its `[data-dir]`/hover rules | Dead CSS: no template/theme/spec ever rendered a jump chip; dropped (documented) |
| `__tooltip` (base + position), `__tooltip-head/swatch/diamond/title/group/time/progress/progress-track/progress-fill/hint/action` | `tooltip` (position folded in), `tooltipHead`, `tooltipSwatch`, `tooltipDiamond`, `tooltipTitle`, `tooltipGroup`, `tooltipTime`, `tooltipProgress`, `tooltipProgressTrack`, `tooltipProgressFill` (+ `fillClass()`), `tooltipHint`, `tooltipAction` |

#### genui-schedule (461 lines → 57 lines host/container-query scss)

| Original selector(s) | Mapping |
| --- | --- |
| `.genui-schedule` (vars/layout), `__title`, `__empty`, `__shell`, `__viewport` + focus, `__board` | `root`, `title`, `empty`, `shell`, `viewport`, `board` (columns + `--minutes` via `[ngStyle]`; fixed 3rem axis literal replaces `--genui-schedule-axis`) |
| `__axis`, `__heading`, `__axis __heading`, `__ruler`, `__track`, `__tick` + first/last, `__guide` | `axis`/`axisTimeline`, `heading`/`headingTimeline`, `axisHeading`/`axisHeadingTimeline`, `ruler`/`rulerTimeline`, `track`/`trackTimeline`, `tick`/`tickFirst`/`tickLast` + timeline variants via `tickClass()`, `guide`/`guideTimeline` |
| `__row`, `__row + __row`, timeline axis/row grid/borders, timeline heading sticky, timeline ruler/track heights, timeline tick/guide/event geometry | `row`/`rowTimeline` + `rowDivider` in template, complete `*Timeline` slots via `timeline()`; the timeline board column rule is redundant with the inline `columns()` value and dropped |
| `__event`, tone `[data-tone]` rules, `:hover`, `:focus-visible` | `event`/`eventTimeline` + `tones` (leading `border-s-2` + `/10` tint + hover `/15`, complete state strings) / `eventCustom` (`--event-color` arbitrary properties) via `eventClass()`, geometry via `[ngStyle]` `eventStyle()` |
| `__event-content`, `__event-label/time/time-only/hint`, five `@container genui-schedule-event` rules | `eventContent`, `eventLabel`, `eventTime`, `eventTimeOnly`, `eventHint` (hooks + scss `@container` rules under `dcf-genui-schedule-event`) |
| `__tooltip`, timeline `__tooltip`, `__tooltip-time` | `tooltip`, `tooltipTimeline`, `tooltipTime` |

#### genui-map (187 lines → 15 lines host scss)

| Original selector(s) | Mapping |
| --- | --- |
| `.genui-map`, `__title`, `__canvas`, `__map`, `::ng-deep __marker-pin` (+focus-visible, `--selected`), `__surface`, `__route`, `__marker circle`, `__marker--selected circle` (`r: 3`) | `root`, `title`, `canvas`, `map`, `pin`/`pinSelected` (applied directly to the imperative pin element; `border-[3px]`/amber fill), `surface`, `route`, `marker`/`markerSelected` (`fill-*`), selected circle radius via `[attr.r]` |
| `__list`, `__list button` (+hover/focus-visible/small), `__list button.genui-map__item--selected`, `__note`, `.genui-empty` | `list`, `item`/`itemSelected` (unstyled `ngx-decaf-button` className), `itemDesc`, `note`, `empty` (`itemSelected` repeats the base classes and keeps its hover tint) |

#### genui-social-post (445 lines → 15 lines host scss)

| Original selector(s) | Mapping |
| --- | --- |
| `.genui-social` (tokens/border/bg/font), state ink declarations + dark overrides, `__avatar`, `__entity` | `root`, state inks folded into `counterNear`/`counterError`/`counterFillNear`/`counterFillError`/`summary`/`foldNote` full slots, `avatar` + `avatarX`/`avatarLi`, `entity` |
| `__media` + counts 1–4 + count3 `img:first-child`, `img` (`bg`), `__x-media`, `__li-media` | `media` (`data-[count=...]` grid utilities), `mediaImage`/`mediaImageSingle` + `mediaPlaceholder`, `xMedia`, `liMedia`; row-span on the first image host when `count=3` |
| `--x`/`--li` link vars + dark overrides, `__x-post` + sibling, `__x-gutter`, `__thread-line`, `__x-body`, `__x-header`, `__x-name`, `__x-meta`, `__verified`, `__x-text`, `__x-quote`, `__x-quote-text`, `__x-footer` | `rootX`/`rootLinkedIn`, `xPost`/`xPostFollow`, `xGutter`, `threadLine`, `xBody`, `xHeader`, `xName`, `xMeta`, `verified` + `verifiedCheck`, `xText`, `xQuote`, `xQuoteText`, `xFooter`; links use `text-secondary-light-700 dark:text-secondary-light-400` |
| `__counter`, `__counter-track`, `__counter-fill`, near/over/invalid fill & text rules, `__summary` | `counter`/`counterNear`/`counterError`, `counterTrack`, `counterFill`/`counterFillNear`/`counterFillError` (via `counterClass()`/`counterFillClass()`), `counterText`, `summary` |
| `__li-wrap` (+`[data-device="mobile"]`), `__li-header`, `__li-author`, `__li-name`, `__li-headline` (2-line clamp), `__li-meta`, `__globe`, `__li-text`, `__li-inline`, `__see-more` (+hover/focus-visible), `__li-actions` (+span +mobile) | `liWrap` (`group` + `data-device`), `liHeader`, `liAuthor`, `liName`, `liHeadline` (`line-clamp-2`), `liMeta`, `globe`, `liText`, `liInline`, `seeMore`, `liActions` (`group-data-[device=mobile]:text-xs`, child span padding) |
| `__fold-bar`, `__fold-note` + `[data-level="over"]`, `__device-switch` + button/focus/pressed/focus-pressed/pressed colours | `foldBar`, `foldNote` (`data-[level=over]` error ink), `deviceSwitch`, `deviceOption`/`deviceOptionActive` (full replacement; ink-aware focus ring) |

### Reference Map

- Targets: `src/ui/gen-ui/components/{genui-gantt,genui-map,genui-schedule,genui-social-post}/*`.
- Analogs: B9 `src/ui/gen-ui/components/genui-node/{theme.ts,genui-node.component.html,genui-node.component.ts,genui-node.component.scss}` (slot map conventions, `[ngStyle]` custom properties, modifier slots repeating base classes, host-only scss + dark mixin, `data-testid`/`data-slot` migrations); B7 `src/ui/agent/components/chat-message-actions/*` (unstyled `ngx-decaf-button`, `HarnessInnerAriaDirective` precedent); B8 `src/ui/agent/components/chat-artifact-document/*` (`ngx-decaf-image` usage).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-image`, `ngx-decaf-icon`, `NgStyle`, `Dynamic`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette utilities (`gray-*`, `white`, `primary-*`, `secondary-light-*`, `success-*`, `warning-*`, `error-*`) with `dark:` pairs; `.dcf-palette-dark`; `_genui-palette.scss` untouched.
- Rules applied: `evidence/STANDARDS.md` §5 R1–R10, §7 greps; `evidence/ELEMENTS.md` §2–§4 batch B10; AGENTS.md Frontend rules; parallel-lane rules (pathspec-only commit, no `REPORT.md` edit).

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: genui-map live marker pins stay imperative native buttons created in renderMarkers vs ngx-decaf-button — MapLibre Marker takes an HTMLElement to move/attach; the button is styled by theme.pin/theme.pinSelected applied directly (no ::ng-deep) and keeps title/aria-label/aria-pressed; the template buttons (list options) were converted to ngx-decaf-button.`

`DECISION FLAGGED FOR REVIEW: genui-map list options converted from intentionally native buttons to unstyled ngx-decaf-button (theme.item/itemSelected className, [ariaPressed]) vs keeping them native — ELEMENTS.md batch B10 requires button -> ngx-decaf-button and the class rules moved to the theme slots; the old README note was updated.`

`DECISION FLAGGED FOR REVIEW: gantt and schedule @container rules stay in the component scss under non-BEM dcf-genui-* hooks with a block comment vs trying Tailwind container variants — which label/line fits depends on the rendered cell/bar size combined with runtime data attributes; R7 lists chart internals as an irreducible exception. Six gantt-cell/bar rules and five schedule-event rules remain; everything else moved to utilities.`

`DECISION FLAGGED FOR REVIEW: genui-gantt dead .genui-gantt__jump-chip rules and .genui-gantt__guide--edge modifier dropped vs converting them — no template, theme slot or spec renders a jump chip, and the --edge selector carried byte-identical declarations to the base guide rule; mapped in the report table.`

`DECISION FLAGGED FOR REVIEW: genui-schedule timeline .genui-schedule__board grid-template-columns rule dropped vs keeping it — the template already binds the same timeline value through [ngStyle] columns(); the stylesheet duplicate had no other effect.`

`DECISION FLAGGED FOR REVIEW: dynamic model colours use [ngStyle] custom properties (--event-color/--bar-ink) and Tailwind arbitrary properties/color-mix referencing var(--event-color) vs no arbitrary properties — the colour is runtime model data validated by safeScheduleColor; arbitrary values carry no colour literals and preserve the sanitizer boundary; tone defaults are full palette classes in theme.ts (no raw color-mix chains from the old sheets).`

`DECISION FLAGGED FOR REVIEW: genui-social-post avatars/images now render through ngx-decaf-image and drop loading="lazy"/referrerpolicy="no-referrer" vs native <img> — ngx-decaf-image has no loading/referrerpolicy inputs; width is passed via [width] (40/48) and sizes/fills via className utilities; flagged as a library gap for a ticket if lazy media matters.`

`DECISION FLAGGED FOR REVIEW: genui-social-post see-more ngx-decaf-button host carries class="inline [&>div]:inline" vs letting the wrapper div block flow — the library button renders a wrapper <div>; this pairing keeps the toggle inline inside the post text flow without an scss rule.`

`DECISION FLAGGED FOR REVIEW: all four theme properties are public readonly vs protected — the rebuilt for-angular dist requires a public theme member on IDecafComponent (same finding as B7/B9); no behaviour change.`

`DECISION FLAGGED FOR REVIEW: social counter near/error inks and fills moved from raw color-mix custom properties to palette tone classes (text-warning-700 dark:text-warning-400, text-error-700 dark:text-error-400; stroke equivalents) and the gantt summary-now chip uses dark:text-secondary-light-300 vs dark:text-secondary-light-400 — contrast_checker showed secondary-light-400 (#6696f5) on its own 15% dark tint (#2a364f) is 4.17:1 (FAIL); secondary-light-300 (#91b5fa) is 5.86:1 PASS.`

`DECISION FLAGGED FOR REVIEW: component specs under src/ui are not executable through the repo's jest/ng-test config (same accepted environment note as B9; tsconfig.spec only includes src/frontend/src); they were typechecked with a temporary tsc config (no B10 errors beyond missing vitest globals) and reviewed statically, and the four components compiled with ngc strictTemplates with zero B10 diagnostics.`

`DECISION FLAGGED FOR REVIEW: another lane's B8 commit a3e58c5 swept the four changed genui-map component files into its commit while this run was in progress (pathspec mistake by that lane); the content is the B10 implementation and this batch commit carries the remaining B10 files; the B8 commit was not rewritten.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `./node_modules/.bin/ngc -p /tmp/b10-tsconfig.json` (temporary config over the four component+theme pairs, strictTemplates, deleted after) -> only 3 pre-existing `social-text.ts` TS7031 diagnostics; `grep -cE 'genui-(gantt|map|schedule|social-post)'` -> **0** B10 diagnostics.
- Temporary spec typecheck (`tsc -p /tmp/b10-spec-tsconfig.json`, deleted after) -> no B10 spec errors beyond missing vitest globals (existing `genui-*` protected-theme drift on untouched genui folders only).
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD=1`, **69** `ERROR` blocks, all accepted environment drift (rebuilt for-angular dist protected-theme contract and other components); `grep -nE 'genui-gantt|genui-map|genui-schedule|genui-social-post' /tmp/b10-ng2.log` -> **0** lines.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 10 passed, 11 total; Tests: 2 failed, 110 passed, 112 total`; only failures are `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected baseline); `b10-standards.test.ts` **11/11 passed**; `b1`–`b9` suites passed.
- `./node_modules/.bin/eslint` on all changed/new TS/spec/test files -> `ESLINT=0`.
- `git diff --check` -> `CHECK=0`.
- Standards greps over the four folders (§7): zero BEM `__`/`--` class hooks, zero `is-`/`has-` state hooks, zero `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` prefixes, zero inline `template:`/`styles:`, zero `style=` attributes, zero `[style.*]` bindings, zero non-`ngx-decaf` selectors, zero native target tags in templates, zero legacy `genui-` class hooks in `class` attributes; every folder has `theme.ts`; all scss files keep `@use "../genui-palette"` + `@include genui-palette.dark-palette`.
- `data-testid` counts never decrease vs `11ac144` (b10-standards test passes).
- Accessibility scan: `python3 .../accessibility-audit/scripts/a11y_scanner.py <folder> --format text` per folder -> each reports only `landmark-no-main`, `landmark-no-skip-link` (serious) and `landmark-no-nav` (moderate) triaged as fragment/page-level false positives for reusable gen-ui renderers rendered inside the app shell (same triage as B5/B6/B9); `genui-social-post` additionally reported `aria-live-missing` on the counter `role="status"`, fixed with inline `aria-live="polite"` on the same tag and rescanned to the 3 landmark findings only.
- Contrast proofs (`contrast_checker.py` on resolved palette values; light page `#fafafa`/white `#ffffff`/gray-50 `#f9fafb`/gray-100 `#f3f4f6`; dark page `#181819`/card `#212223`/gray-800 `#1e2939`): gantt fills light `#ffffff/#2563eb` 5.17, `#ffffff/#075925` 8.52, `#ffffff/#6b2014` 11.40, `#ffffff/#9d0006` 8.62, `#ffffff/#4a5565` 7.56; dark `#030712/#6696f5` 6.95, `#030712/#4ade80` 11.55, `#030712/#f06445` 6.34, `#030712/#fb4934` 5.85, `#030712/#99a1af` 7.74; summary-now light `#103483/#d9e4fd` 8.94, dark `#91b5fa/#2a364f` 5.86 (old 400 pair 4.17 FAIL fixed); muted light `#4a5565/#f9fafb` 7.23, `#4a5565/#f3f4f6` 6.87, `#6a7282/#ffffff` 4.84, `#6a7282/#f9fafb` 4.63; dark `#99a1af/#212223` 6.13, `#99a1af/#181819` 6.82, `#99a1af/#1e2939` 5.64; tooltip dark `#d1d5dc/#1e2939` 9.96; social error light `#560002/#ffffff` 15.04, dark `#ff8975/#212223` 6.90 / `#ff8975/#181819` 7.68; warning light `#6b2014/#ffffff` 11.40, dark `#fa967f/#212223` 7.39; links light `#103483/#ffffff` 11.41, dark `#6696f5/#212223` 5.50; partial tint light `#101828/#d9e4fd` 13.92, dark `#ffffff/#2a364f` 12.08. All listed pairs >= 4.5:1 (UI rules >= 3:1). Same-pair grep over the batch for `text-gray-500 dark:text-gray-400` used only on neutral surfaces; `text-gray-600 dark:text-gray-400/300` used on tinted/head/tooltip/link surfaces.

### Accessibility audit

| Batch | Skill commands | Result | Resolved real violations | Triaged false positives / gaps |
| --- | --- | --- | --- | --- |
| B10 `genui-{gantt,map,schedule,social-post}` | `a11y_scanner.py <folder> --format text` per folder; `contrast_checker.py` on resolved light/dark pairs above | Only fragment landmarks per folder; all resolved contrast pairs AA PASS | social counter `role="status"` missing explicit `aria-live` fixed; social verified check hex `#fff` replaced with palette `fill-white dark:fill-gray-950`; inner-control ARIA on all converted `ngx-decaf-button`s; gantt/schedule/map state colours and borders kept in both themes | `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav` = reusable renderer fragments rendered inside the app shell (same as B5/B6/B9); `ngx-decaf-image` has no `loading`/`referrerpolicy` inputs (flagged gap) |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (accepted
for-angular dist drift baseline). Owner must check in the running app, light and dark, wide and
390 px: gantt (clock/date/datetime axes, day/weekend labels and today chip, groups collapse/
summary bracket, custom-axis group, bars with tone fills and partial-progress tint/ring/ink,
inside/outside label breakpoints, milestones, tooltip, now markers), schedule (week and timeline
views, tone leading rules and tints, tick edge pinning, event content degradation by container
size, tooltips), map (schematic + live MapLibre markers/pins, selected amber pin/marker/list
option, empty/offline/loading notes), social-post (X thread cards, verified badge, quote,
counter ring/inks near/over/invalid, images grid counts 1–4, avatars image/initials, LinkedIn
fold/see-more inline flow, device switch pressed/neutral, error fold note).

### Files changed

- `src/ui/gen-ui/components/genui-gantt/{README.md,genui-gantt.component.html,genui-gantt.component.scss,genui-gantt.component.spec.ts,genui-gantt.component.ts,theme.ts}`
- `src/ui/gen-ui/components/genui-map/{README.md,genui-map.component.spec.ts}` (component implementation files were swept into `a3e58c5` by the B8 lane; content verified)
- `src/ui/gen-ui/components/genui-schedule/{README.md,genui-schedule.component.html,genui-schedule.component.scss,genui-schedule.component.spec.ts,genui-schedule.component.ts,theme.ts}`
- `src/ui/gen-ui/components/genui-social-post/{README.md,genui-social-post.component.html,genui-social-post.component.scss,genui-social-post.component.spec.ts,genui-social-post.component.ts,theme.ts}`
- `tests/unit/frontend/harness-ui/b10-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B10-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `GenuiGanttComponent` class JSDoc, public `theme`, `dayColumnStyle`,
`tickStyle`, `nowStyle`, `summaryStyle`, `boardStyle`, `eventColorStyle`, `toneOf`, `fillClass`,
`partialProgress`, `longTag`, `barClass`, `barBodyClass`, `groupClass`;
`GenuiMapComponent` class JSDoc, public `theme`; `GenuiScheduleComponent` class JSDoc, public
`theme`, `toneOf`, `eventClass`, `eventStyle`, `tickClass`; `GenuiSocialPostComponent` class JSDoc,
public `theme`, `counterClass`, `counterFillClass`; `IGenuiGanttTheme`/`genuiGanttTheme`,
`IGenuiMapTheme`/`genuiMapTheme`, `IGenuiScheduleTheme`/`genuiScheduleTheme`,
`IGenuiSocialPostTheme`/`genuiSocialPostTheme` and their keyed type aliases.

### Tokens

- implementer B10: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
