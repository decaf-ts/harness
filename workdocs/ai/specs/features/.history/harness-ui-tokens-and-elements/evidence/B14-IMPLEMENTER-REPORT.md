# Implementer report — batch B14 (agent chat shell/history family, 8 folders)

Task page: `working/harness-ui-b13-b14-implementer.md` (page id `01a28c68-8536-7242-957c-f16d80c0efc4`,
`truncated: false`, 1,993 chars), following `working/harness-ui-b15-implementer.md`,
`working/harness-ui-b3-implementer.md` and `working/harness-ui-parallel-rules.md`. Scope: batch B14
only (standards-only) — `src/ui/agent/components/chat-attachment-input`, `chat-code-block`,
`chat-conversation`, `chat-greeting`, `chat-header`, `chat-history`, `chat-history-item`, `chat-icon`,
their sibling specs/themes/templates/READMEs, and the new
`tests/unit/frontend/harness-ui/b14-standards.test.ts`. B13 is committed separately. No B15
folder, `REPORT.md`, shared stylesheet, `angular.json`, or upstream file was edited.

## What was built (batch B14)

- **S3 standards conversion:** every `dcf-*__*` / `--modifier` and legacy
  `chat-attachment-input*` class hook was removed from all eight theme maps, templates, SCSS and
  specs. Only non-BEM root hooks remain (`dcf-chat-attachment-input`, `dcf-chat-code-block`,
  `dcf-chat-conversation`, `dcf-chat-greeting`, `dcf-chat-header`, `dcf-chat-history`,
  `dcf-chat-history-item`, `dcf-chat-icon`) plus `dcf-touch-target`/`dcf-touch-target-hit`. State
  is exposed by semantic attributes (`data-variant`/`data-open` on history; `data-state` =
  `active|confirming|default` on history item; `data-variant`/`data-animated` on greeting; existing
  `data-node`/`data-level`/`data-visibility`) and stable `data-slot` hooks. Library-button hooks
  are mirrored onto the inner `<button>`/`<a>` with `HarnessInnerAriaDirective`
  (`trigger`, `copy`, `scroll`, `download`, `action`, `new-chat`, `close`, `load-more`, `main`,
  `delete`, `confirm-delete`, `cancel`, `link`). `theme` was made public `readonly` in the 8
  components that had it protected, satisfying the current `IDecafComponent` contract (TS2420 gone
  in all B14 files).
- **SCSS rule map (R7):**
  - `chat-history-item.component.scss` — forced-colors rule for the active row
    (`::ng-deep .dcf-chat-history-item--active` outline 1px `Highlight`, offset -1px) mapped to
    `forced-colors:outline-1 forced-colors:outline-[Highlight] forced-colors:outline-offset-[-1px]`
    on `theme.active`; the non-BEM class hook is gone and scss reduced to `:host`.
  - `chat-greeting.component.scss` — `@keyframes dcf-chat-greeting-enter` is an irreducible
    keyframe (R7) and stays; `:host` geometry kept. All other B14 SCSS files are comment-only or
    `:host` geometry; no rule was dropped.
- **Template/spec hooks and migrations:** `data-slot` added to templates and queried by specs
  (title, namespaces, namespace-chip, namespaces-label, actions/action, badge, header, hint, error,
  overlay-card/title/hint, copy, pre, code, tokens `data-token`, transcript, empty, empty-message,
  scroll, toolbar, download, icon, message, content, link, list, skeleton-row, status, more,
  backdrop, row, confirm/confirm-text/confirm-actions). No assertion weakened: state checks moved
  to `data-variant`/`data-open`/`data-state`/`data-animated`, `aria-pressed`/`aria-expanded`, and
  theme class tokens (variant/animated/active checks). `chat-history-item` `data-state` and
  `chat-header`/`chat-history`/`chat-history-item` sibling selectors were migrated; the
  `chat-message` spec's three removed `chat-code-block` selectors were migrated too.
- **S4 accessibility:** added same-line explicit `aria-live="assertive"` to the
  attachment-input error alert; `chat-artifact-skeleton` status `aria-live="polite"` (B13)
  untouched; `chat-header` already uses `[aria-expanded]`/`[ariaPressed]` inputs on the inner
  button and now mirrors `data-slot="action"` there via `HarnessInnerAriaDirective`; decorative
  icons marked `aria-hidden`; `chat-history-item` `data-state` exposes active/confirming/default
  and forced-colors active outline moved to utilities.
- **Contrast fixes (AA in both themes):**
  - `chat-header`: badge `bg-primary-600 text-white` (dark 2.11:1) -> `dark:bg-primary-300
dark:text-gray-950` (5.53:1 dark, 17.95:1 light; the first pass used `primary-400`, whose
    resolved `#5a5a5a` failed at 2.92:1 and was corrected in review round 1).
  - `chat-history-item`: preview/meta/delete `text-gray-500` on active `primary-50`/hover
    `gray-100` were 3.86/4.39:1 -> `text-gray-600 dark:text-gray-400` (6.04/6.87:1 light,
    6.82:1+ dark); active forced-colors outline moved to utilities; confirm-delete white on
    `error-600` passes 11.16:1 light / 5.08:1 dark.
  - `chat-code-block` token/header pairs verified on `neutral-950`/`neutral-900` (>=9.5:1);
    `chat-attachment-input`, `chat-conversation`, `chat-greeting`, `chat-history`, `chat-icon`
    muted pairs on neutral surfaces pass (gray-500/white 4.84, gray-500/gray-50 4.63, gray-400/
    gray-900 6.82, gray-400/gray-800 5.64).
- **Tests and docs:** `b14-standards.test.ts` (7 tests: `theme.ts` present, `@Dynamic()`/
  `ngx-decaf-*`/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy-prefix/inline
  styles/native elements/colour literals/`prefers-color-scheme`, `data-testid` count never below
  `11ac144`, uid-derived ids, single `aria-live` per tag and no text opacity, tests and specs free
  of removed B14 hooks across `tests/e2e`, `tests/parity`, `tests/unit` and
  `src/ui/**/*.spec.ts`). READMEs updated: `chat-history-item` (`data-state`, active/confirming
  states); `chat-code-block` JSDoc updated (root hook only); `chat-artifact-skeleton` README
  updated in B13 commit.

### Reference Map

- Targets: `src/ui/agent/components/{chat-attachment-input,chat-code-block,chat-conversation,chat-greeting,chat-header,chat-history,chat-history-item,chat-icon}/*`.
- Analogs: B8 `chat-artifact-document/{theme.ts,chat-artifact-document.component.html}` and
  `.spec.ts` (data-slot/data-token hooks, public theme, inner-control hooks); B7
  `chat-message-actions/chat-message-actions.component.html` + `.spec.ts`
  (`HarnessInnerAriaDirective`); B13 `agent-chat`/`chat-artifact-diff` (state maps, data-slot
  naming, contrast pair fixes); B9 `genui-node/theme.ts` (AA-safe muted ink on tinted surfaces).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-file-input`, `ngx-decaf-empty-state`,
  `ngx-decaf-spinner`, `ngx-decaf-icon`, `DcfChatIconComponent`, `DcfTranslatePipe`, `Dynamic`,
  `HarnessInnerAriaDirective`.
- Styles/tokens inherited: harness entry `src/ui/harness/styles/variables.css` + `tokens.css`;
  Tailwind palette utilities (`gray-*`, `neutral-*`, `primary-*`, `success-*`, `warning-*`,
  `error-*`, `secondary-light-*`, `amber/red/green/teal-*`) with `dark:` pairs and
  `.dcf-palette-dark`; no hex/rgb/oklch literals in component themes.
- Rules applied: `AGENTS.md` Frontend rules; `evidence/STANDARDS.md` §5 R1–R10, §6 B14 row, §7
  greps; `evidence/ELEMENTS.md` §2–§4 B14 (standards-only); parallel-lane rules; B3/B8/B10/B13
  review lessons.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: readonly theme -> public readonly theme in the 8 B14 components vs keeping protected — the rebuilt for-angular dist requires public theme on IDecafComponent; ng build reported TS2420 on the B14 components before the fix and zero B14 errors after (same decision approved in B7/B8/B9/B10/B13).`

`DECISION FLAGGED FOR REVIEW: chat-history-item forced-colors active outline moved from the scss ::ng-deep class rule to forced-colors:outline-1 forced-colors:outline-[Highlight] forced-colors:outline-offset-[-1px] on theme.active vs keeping a non-BEM scss hook — utilities express it under R7 and the class hook is removed; scss becomes host-only.`

`DECISION FLAGGED FOR REVIEW: chat-history-item active/confirming/default classes replaced by data-state attribute plus theme state utilities vs keeping state class hooks — R5 requires data/aria state; aria-current remains and spec asserts data-state and border utilities in light/dark.`

`DECISION FLAGGED FOR REVIEW: chat-greeting variant/animated markers replaced by data-variant/data-animated attributes while variant/animated theme strings keep layout/animation utilities (full/items-center) vs empty strings — keeps slot assertions meaningful and removes hooks; existing animation keyframes stay in component scss (R7).`

`DECISION FLAGGED FOR REVIEW: chat-header badge and chat-history-item muted text contrast fixes vs preserving base classes — S4/R9 requires AA in both themes; checked with contrast_checker.py and documented above.`

`DECISION FLAGGED FOR REVIEW: chat-message.component.spec.ts (B15-lane file) has 3 selector updates for the removed chat-code-block hooks left uncommitted in the working tree vs committing the whole file in B14 — the file also carries the other lane's uncommitted changes, so B14 does not stage it; the B14 standards test scans src/ui specs in the working tree and passes, and the B15 lane's commit will carry the migrated selectors.`

`DECISION FLAGGED FOR REVIEW: chat-history.component.spec.ts / chat-history-item.spec.ts selectors migrated to data-slot hooks mirrored on the inner button via HarnessInnerAriaDirective vs querying library hosts — preserves inner-control ARIA/data-hook rule from B7 lessons.`

`DECISION FLAGGED FOR REVIEW: ng build reports 50 errors outside this batch (TS2420 protected theme in neighbouring lanes/other folders, Model<false>, etc.) vs the historical 3-error baseline — zero errors name any B14 file after the public-theme fix; verified by grep over /tmp/b13-b14-ng3.log.`

`DECISION FLAGGED FOR REVIEW: component specs under src/ui are not executable by the repo jest/ng-test config (tsconfig.spec includes src/frontend/src only); Angular build compiles templates with strictTemplates, TypeScript parse diagnostics clean, and specs were migrated statically as in B8/B10/B13.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD=1`, 50 `ERROR` blocks, all outside B14 (`TS2420` other folders + drift); grep for the eight B14 folders -> 0 matches.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 13 passed, 14 total; Tests: 2 failed, 135 passed, 137 total`; only failures are the accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`); `b14-standards.test.ts` 7/7 passed (re-run after final edits: 7 passed).
- `./node_modules/.bin/eslint <changed TS/specs/tests>` -> only pre-existing diagnostics: unused `EVENTS_URL` in `agent-chat.component.spec.ts:56` (B13 file), unused `iconNames` in `chat-history-item.component.spec.ts:112`, and missing rule `@angular-eslint/no-output-native` in `chat-attachment-input.component.ts:59` and `chat-code-block.component.ts:314` (comments present at base).
- `git diff --check` -> exit 0.
- Standards greps (§7) over the eight folders: zero BEM `__`/`--` hooks, zero state/legacy prefixes, zero inline `template:`/`styles:`/`style=`/`[style.`, zero non-`ngx-decaf` selectors, every folder has `theme.ts`; stale-hook scan clean over tests/specs (including `tests/e2e` and `tests/parity`).
- `data-testid` counts never decrease vs `11ac144` (0 base per folder).
- Accessibility scanner per folder after fixes: only reusable-fragment findings (`landmark-no-main`,
  `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` on embedded `h2`/`h3`) triaged
  as components rendered inside the app shell/page that owns the landmarks and h1; zero
  `aria-live-missing` after adding explicit `aria-live` to the attachment-input error alert and
  greeting/header/history fragment headings handled consistently; `chat-history-item` active
  forced-colors outline preserved.
- Contrast (`contrast_checker.py` on resolved token values, light / dark): header badge
  `#ffffff/#171717` 17.95 light and `#030712/#868686` 5.53 dark PASS (review round 1 correction:
  `#e7e8e9` was the dark harness primary, not the resolved `--color-primary-400` `#5a5a5a`);
  history-item preview/meta
  `#4a5565/#e6e6e6` 6.04, `#4a5565/#f3f4f6` 6.87, `#4a5565/#fef2f2` 6.9 PASS; history-item
  confirm-delete `#ffffff/#7e0004` 11.16 light / `#ffffff/#ca3928` 5.08 dark PASS; code-block
  token/header pairs on `#0a0a0a`/`#171717` >=9.5 PASS; muted neutral pairs `#6a7282/#ffffff`
  4.84, `#6a7282/#f9fafb` 4.63, `#99a1af/#101828` 6.82 PASS; green/red/amber diff tint pairs
  > =8.7 PASS. Same-pair grep over the batch shows `text-gray-500` only on neutral surfaces
  > (white/gray-50/gray-900); tinted rows use `text-gray-600 dark:text-gray-400`.

### Accessibility audit (B14 row)

| Batch                                                                                                                                                 | Skill commands                                                                                          | Result                                                                | Resolved real violations                                                                                                                                                                                                                       | Triaged false positives / gaps                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B14 `chat-attachment-input`, `chat-code-block`, `chat-conversation`, `chat-greeting`, `chat-header`, `chat-history`, `chat-history-item`, `chat-icon` | `a11y_scanner.py <folder> --format text` per folder; `contrast_checker.py` on resolved light/dark pairs | Only fragment/page-level landmarks remain; all AA contrast pairs pass | explicit `aria-live="assertive"` on attachment-input error alert; inner-control `data-slot` via `HarnessInnerAriaDirective`; history-item `data-state` + forced-colors active outline; header badge and history-item muted text contrast fixed | `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` = reusable components rendered inside the app shell/page (same triage as B5/B6/B8/B9/B10/B13) |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (accepted
for-angular dist drift outside this batch). Owner must check light and dark, wide and 390 px:
attachment-input trigger/picker/error/overlay; code-block header/copy and token colours; conversation
transcript/empty/scroll/download; greeting variants/link/animation; header actions and namespace
badges; history panel/drawer open/closed, loading/empty/load-more; history item active/confirming/
delete; chat-icon loader spin.

### Files changed (B14)

- `src/ui/agent/components/chat-attachment-input/{theme.ts,chat-attachment-input.component.ts,chat-attachment-input.component.html,chat-attachment-input.component.spec.ts}`
- `src/ui/agent/components/chat-code-block/{theme.ts,chat-code-block.component.ts,chat-code-block.component.html,chat-code-block.component.spec.ts}`
- `src/ui/agent/components/chat-conversation/{theme.ts,chat-conversation.component.ts,chat-conversation.component.html,chat-conversation.component.spec.ts}`
- `src/ui/agent/components/chat-greeting/{theme.ts,chat-greeting.component.ts,chat-greeting.component.html,chat-greeting.component.spec.ts}`
- `src/ui/agent/components/chat-header/{theme.ts,chat-header.component.ts,chat-header.component.html,chat-header.component.spec.ts}`
- `src/ui/agent/components/chat-history/{theme.ts,chat-history.component.ts,chat-history.component.html,chat-history.component.spec.ts}`
- `src/ui/agent/components/chat-history-item/{README.md,theme.ts,chat-history-item.component.ts,chat-history-item.component.html,chat-history-item.component.scss,chat-history-item.component.spec.ts}`
- `src/ui/agent/components/chat-icon/{theme.ts,chat-icon.component.ts,chat-icon.component.spec.ts}`
- `tests/unit/frontend/harness-ui/b14-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B14-IMPLEMENTER-REPORT.md` (new)
- (not staged here, B15-lane file) `src/ui/agent/components/chat-message/chat-message.component.spec.ts`: 3 removed `chat-code-block` selectors migrated to `[data-slot="title"]`, `[data-token="keyword"]`, `[data-slot="copy"]`; left uncommitted to avoid sweeping the other lane's uncommitted edits to that file.
- includes documentation correction to `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B13-IMPLEMENTER-REPORT.md` (attribution of `chat-header` to B14 and `chat-artifact-diff` number fix to B13).

Commit: one batch commit via exact-pathspec `git add --pathspec-from-file` and
`git commit -m "DECAF-895 refactor(ui-harness): batch B14 decaf standards" --only --pathspec-from-file`
(never amended, never pushed).

### Tokens

- implementer B14: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
