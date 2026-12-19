# Implementer report — batch B15 (agent chat message family, 8 folders, standards-only)

Scope of this run: batch B15 only — `src/ui/agent/components/chat-message`,
`chat-message-editor`, `chat-nested-agent`, `chat-notification`, `chat-progress`,
`chat-reasoning`, `chat-reference-text`, `chat-structured-object`, their sibling specs, READMEs,
themes and templates, the new `tests/unit/frontend/harness-ui/b15-standards.test.ts`, and the
selector migration in `src/ui/agent/components/agent-chat/agent-chat.component.spec.ts` required
by removed class hooks. S1 and B1–B11 were not redone; `REPORT.md`, `tokens.css`,
`variables.css`, `angular.json` and other lanes' files were not touched or staged. Standards-only:
`evidence/ELEMENTS.md` lists no native-element swap for these folders (`chat-message` keeps native
`details`/`summary`; `chat-message-editor` keeps the `form` wrapper).

## What was built (batch B15)

- **S3 standards conversion (one pass per folder):**
  - Removed every BEM element/modifier hook (`dcf-chat-message__*`, `--*`,
    `dcf-chat-message-editor__*`, `dcf-chat-nested-agent__*`, `dcf-chat-notification__*`/`--*`,
    `dcf-chat-progress__*`/`--*`, `dcf-chat-reasoning__*`/`--*`, `dcf-chat-reference-text__*`/`--*`,
    `dcf-chat-structured-object__*`/`--*`) from theme maps, templates, specs and docs. Only the
    non-BEM root hooks remain (`dcf-chat-message`, `dcf-chat-message-editor`,
    `dcf-chat-nested-agent`, `dcf-chat-notification`, `dcf-chat-progress`, `dcf-chat-reasoning`,
    `dcf-chat-reference-text`, `dcf-chat-structured-object`) plus the shared `dcf-touch-target`
    utility.
  - Structure is exposed through `data-slot` attributes (`avatar`, `role`, `time`, `text`,
    `attachment`, `action-chip`, `tool`, `tool-*`, `caret`, `streaming`, `row`, `icon`, `label`,
    `percent`, `track`, `fill`, `message`, `empty`, `title`, `meta`, `content`, `run`, `chip`,
    `state-label`, `history*`, ...) and semantic attributes (`data-role`, `aria-busy`,
    `data-streaming="true"`, `data-status`, `data-severity`, `data-state="ghost"`,
    `data-reference-kind`, `data-action`). State is no longer carried by classes.
  - Native controls stay library components; `chat-message-editor` save/cancel are
    `ngx-decaf-button` with `data-action="save"`/`"cancel"` on the host and specs query the inner
    `<button>` (ARIA/data hooks asserted on the inner control). Both alerts carry explicit
    `aria-live="assertive"`; `chat-progress` root has `role="status" aria-live="polite"` on one line.
  - Runtime geometry (`chat-progress` fill width, `chat-structured-object` row indent) moved from
    `[style.*]` bindings to `[ngStyle]` object bindings; no `style=` or `[style.*]` remains.
  - Theme maps use Tailwind palette utilities with `dark:` pairs in the same string; every
    component folder keeps/uses `theme.ts`; all 8 components have `@Dynamic()`, `ngx-decaf-*`
    selectors, `templateUrl` and `styleUrl` (zero inline template/styles).
  - Dead slots removed with semantic attributes: `chatNestedAgentTheme.streaming` ->
    `data-streaming` on the text paragraph; `chatReasoningTheme.open` -> `data-open` on the section.
  - `chat-message` `bodyState.pending` changed from `opacity-70` to the additive `border-dashed`
    (no opacity on text; contrast unchanged); `rolePending` still replaces `role`.
  - `uid` defaults now generated for `chat-message-editor`, `chat-nested-agent` and
    `chat-reasoning` (ids still derive from `uid`, with existing per-instance fallbacks kept).
- **S4 accessibility / AA contrast fixes** (all verified with `contrast_checker.py`, light + dark):
  - `chat-message`: avatar icon `text-neutral-600 dark:text-neutral-300`; muted meta/role/time/
    tool summary/attachment meta `text-neutral-600 dark:text-neutral-400` (AA on all body bubble
    surfaces: white, primary-50, neutral-50, error-50 and dark counterparts); streaming label and
    tool status accents moved to AA pairs across every body surface (`text-success-700
    dark:text-success-400`, `text-error-700 dark:text-error-300`, `text-warning-600
    dark:text-warning-400`); caret adds `dark:bg-gray-200`; tool summary focus outline adds
    `dark:focus-visible:outline-primary-300`.
  - `chat-message-editor`: both button focus outlines add `dark:focus-visible:outline-primary-300`.
  - `chat-nested-agent`: error block and status maps (`running`, `success`, `failed`, `suspended`,
    `waiting`) now own their text colours and dark palettes (`dark:bg-error-950`,
    `dark:bg-warning-950`, `dark:text-error-100`, `dark:text-warning-100`,
    `dark:bg-gray-900 dark:text-success-400`); error/failed/suspended/running borders use AA UI
    pairs; muted run/ancestry/icon text `text-neutral-600 dark:text-neutral-400`; caret adds dark
    fill.
  - `chat-notification`: error severity border `border-error-500 dark:border-error-400`.
  - `chat-progress`: track border `border-gray-500 dark:border-gray-400` (3:1 against root
    surface), primary fill `bg-primary-600 dark:bg-gray-200`, completion fill `bg-success-600
    dark:bg-success-400` (all >=3:1 UI against the track in both palettes).
  - `chat-reasoning`: meta `text-neutral-600 dark:text-neutral-400`, streaming
    `text-success-700 dark:text-success-400`, content rule `border-gray-500 dark:border-gray-400`,
    trigger focus outline adds `dark:focus-visible:outline-primary-300`.
  - `chat-reference-text`: file border `border-success-600 dark:border-success-400`, folder border
    `border-dashed border-gray-500 dark:border-gray-400`, skill accent
    `border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300`.
  - `chat-structured-object`: existing text pairs verified AA; hover/focus pairs verified; no
    colour change needed.
- **Docs/tests:** every README updated for `data-slot`/`data-action`/`data-*` hooks, the dropped
  BEM hooks and the AA colour/ngStyle decisions; theme JSDoc updated (`IChatMessageTheme` /
  `chatMessageTheme` state/bodyState/streaming/toolState, `IChatStructuredObjectTheme` state
  descriptions); public `theme` members documented. New `b15-standards.test.ts` (8 tests):
  `theme.ts` presence, `@Dynamic()`/`ngx-decaf-*`/`templateUrl`/`styleUrl` + files exist, zero
  BEM/state/legacy-prefix/inline-style/unexpected-native/colour-literal/`prefers-color-scheme`,
  `data-testid` count never below `11ac144`, uid-derived generated ids, `data-slot` present +
  single `aria-live` per element, reviewed AA colour decisions, and a stale-hook scan over
  `tests/e2e`, `tests/parity`, `tests/unit` and `src/ui/**/*.spec.ts`.

### Reference Map

- Targets: `src/ui/agent/components/{chat-message,chat-message-editor,chat-nested-agent,chat-notification,chat-progress,chat-reasoning,chat-reference-text,chat-structured-object}/*`.
- Analogs: `src/ui/agent/components/chat-message-actions/theme.ts:1-28` and
  `chat-message-actions.component.html:1-59` (B7 converted agent theme + `data-action` host /
  inner-button selector pattern, `HarnessInnerAriaDirective` usage);
  `src/ui/agent/components/chat-artifact/theme.ts:24-54` and
  `chat-artifact.component.html:1-64` (B8 public theme, root `dcf-*` hook, `data-*` state,
  `dcf-touch-target`); `src/ui/gen-ui/components/genui-node/theme.ts` / template (B9 `[ngStyle]`
  runtime geometry pattern, flagged in `B9-IMPLEMENTER-REPORT.md`);
  `tests/unit/frontend/harness-ui/b9-standards.test.ts:1-212` (standards test model).
- Kit primitives used (unchanged): `ngx-decaf-chat-icon`, `ngx-decaf-icon`, `ngx-decaf-spinner`,
  `ngx-decaf-button`, `ngx-decaf-text-area`, `ngx-decaf-empty-state`, `ngx-decaf-genui-fence`,
  `ngx-decaf-genui-block`, `ngx-decaf-chat-reasoning`, `ngx-decaf-chat-code-block`,
  `ngx-decaf-chat-skill-row`, `ngx-decaf-chat-reference-text`, `app-graph-io-viewer`,
  `NgStyle`/`CommonModule`, `Dynamic`, `TranslatePipe`, `IDecafComponent`.
- Styles/tokens inherited: `src/ui/harness/styles/variables.css:18-330` (palette scales and
  `color-mix` primary/success/warning/error steps), `src/ui/harness/styles/tokens.css` (light/dark
  `--dcf-harness-*` values, `.dcf-palette-dark`), Tailwind palette utilities with `dark:` pairs and
  `forced-colors:` variants; colours verified against `node_modules/@decaf-ts/for-angular/assets/core.css`
  utility rules.
- Rules applied: `AGENTS.md` Frontend rules, `evidence/STANDARDS.md` §5 R1–R10, §6 B15 row, §7
  greps; `evidence/ELEMENTS.md` (no B15 native swaps); B7/B8/B9 review lessons (inner-control
  hooks, data-attribute state, `ngStyle` for runtime geometry, AA contrast proofs, stale-selector
  scan over specs); `working/harness-ui-parallel-rules.md`.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: theme made public readonly in the five components that had it protected (chat-message, chat-notification, chat-progress, chat-reference-text, chat-structured-object; documented on the other three) vs keeping protected — the current for-angular IDecafComponent contract requires a public theme member; same decision approved in B7/B8.`

`DECISION FLAGGED FOR REVIEW: AA contrast changes to existing B15 colour pairs vs preserving base classes byte-for-byte — S4/R9 requires every changed text/UI pair >=4.5:1 (text) / >=3:1 (UI) in both palettes: avatar/muted neutral text moved to neutral-600, streaming/tool-state accents moved to success-700/error-700/warning-600 with dark pairs, nested status/error surfaces gained dark palettes and AA borders, notification error border gained dark pair, progress track/fills gained AA pairs, reasoning meta/streaming/border/focus gained AA pairs, reference skill/folder/chip accents gained AA pairs, focus outlines gained dark pairs. All verified with contrast_checker.py (0 failures).`

`DECISION FLAGGED FOR REVIEW: runtime geometry uses [ngStyle] object bindings (chat-progress fill width, chat-structured-object row padding-inline-start) vs [style.*] bindings — removes every [style.*] binding and style attribute while keeping runtime px/percent values in Angular's style API (same flagged pattern as B5/B6/B9).`

`DECISION FLAGGED FOR REVIEW: chat-message bodyState.pending uses additive border-dashed instead of opacity-70 vs keeping opacity — no opacity on text per review lesson; text contrast stays AA on every body surface.`

`DECISION FLAGGED FOR REVIEW: dead theme slots chatNestedAgentTheme.streaming and chatReasoningTheme.open were removed and replaced by data-streaming / data-open attributes vs keeping inert utility strings (B8 kept 'block') — semantic attributes are the R5 state pattern and keep the slots honest; consumers only read them through the template.`

`DECISION FLAGGED FOR REVIEW: chat-message state map entries assistant/system/error/pending/active use the real flex-row utility after hook removal vs empty strings — keeps the theme contract non-empty/rendered and the existing expectSlotRendered walk meaningful without adding visual change (root already defaults to row).`

`DECISION FLAGGED FOR REVIEW: agent-chat.component.spec.ts was edited outside the B15 folders (5 selector lines only) vs leaving stale hooks — removed chat-message/structured-object hooks were queried there; selectors moved to [data-slot="text"], [data-slot="action-chip"], ngx-decaf-chat-message [data-role="user"] [data-slot="attachment"] and [data-slot="row"] without weakening assertions, as the parallel rules permit for removed class hooks.`

`DECISION FLAGGED FOR REVIEW: uid defaults for chat-message-editor, chat-nested-agent and chat-reasoning changed from '' to generated dcf-<component>-<random> values vs keeping empty defaults — ids must derive from the component uid and never collide across instances; existing fallback sequence/instance ids are kept.`

`DECISION FLAGGED FOR REVIEW: ng build reports 64 ERROR blocks (not the historical 3-error baseline) from the rebuilt shared for-angular dist and neighbouring lanes vs 0 errors — zero errors name a B15 file or B15 template after the changes; verified by grep over the build log.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development`
  -> `BUILD_EXIT=1`, 64 `ERROR` blocks (environment drift noted above);
  `grep -nE 'components/chat-(message|message-editor|nested-agent|notification|progress|reasoning|reference-text|structured-object)'`
  over the build log -> 0 matches; the only `agent-chat` match is the pre-existing
  `agent-chat.component.ts:122` protected `theme` contract, not a B15 file.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand`
  -> `Test Suites: 1 failed, 11 passed, 12 total`; `Tests: 2 failed, 119 passed, 121 total`; only
  failures are the accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]`
  (`ENOENT .../dist/client2/browser/styles.css`); `b15-standards.test.ts` 8/8 passed.
- `git diff --name-only -- '*.ts' | xargs ./node_modules/.bin/eslint` -> exit 1 with 5 pre-existing
  findings only: unused `EVENTS_URL` in `agent-chat.component.spec.ts:56`; unused
  `terminalEnvelope`/`options` in `chat-message-editor.component.spec.ts:109,291`; missing
  `@angular-eslint/no-output-native` rule definition in `chat-message-editor.component.ts:61` and
  `chat-reasoning.component.ts:57` (all present at base/untouched behavior).
- `git diff --check` -> `CHECK_EXIT=0`.
- Standards greps (§7) over the 8 folders: BEM `__`/`--`, `is-`/`has-`, `ct|pe|dsw|dsl|dcfh-`,
  inline `template:`/`styles:`, `style=`, `[style.`, non-`ngx-decaf` selectors, missing `theme.ts`,
  theme colour literals, `prefers-color-scheme` -> zero matches; `b15-standards.test.ts` proves
  the same and a stale-hook scan over `tests/e2e`, `tests/parity`, `tests/unit` and
  `src/ui/**/*.spec.ts` returns zero.
- Native-element grep over the 8 folders -> zero matches for
  `<button|input|textarea|select|label|option|table|img|fieldset|legend>` in non-spec files.
- `data-testid` counts: base `11ac144` = 0 per B15 folder; current = 0 (never decreased).
- Accessibility scanner per folder (after fixes):
  `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py src/ui/agent/components/<folder> --format text`:
  chat-message 3, chat-message-editor 3, chat-nested-agent 3, chat-notification 3,
  chat-progress 3, chat-reasoning 3, chat-reference-text 3, chat-structured-object 4.
  Every folder's remaining findings are the reusable-fragment landmarks (`landmark-no-main`,
  `landmark-no-skip-link`, `landmark-no-nav` on line 1) triaged as app-shell checks because these
  are embedded components, plus `heading-missing-h1` on `chat-structured-object.component.html:8`
  (`<h3>` inside a message panel owned by the page h1). Real findings fixed: explicit
  `aria-live="assertive"` added to the three `role="alert"` errors (`chat-message`,
  `chat-message-editor`, `chat-nested-agent`) and `chat-progress`'s `role="status"` /
  `aria-live="polite"` moved onto one line; zero Angular-binding false positives remained.
- `contrast_checker.py` over every B15 light/dark text and UI pair (resolved through Chromium from
  the shipped `core.css` + `tokens.css` + `variables.css`; 168 pair-modes over 84 pairs plus 7
  UI fill/outline pairs): 0 failures. Representative text proofs (light / dark):
  message body `#262626`/`#ffffff` 15.13 and `#f5f5f5`/`#171717` 16.44; muted meta `#525252`
  on white 7.81 / on primary-50 `#e6e6e6` 6.26 and dark `#a1a1a1`/`#171717` 6.94 / on
  neutral-800 `#262626` 5.86; streaming/tool status success `#075925` on `#e6e6e6` 6.83 and
  `#71bf81`/`#262626` 6.83; tool error `#560002`/`#ffffff` 15.04 and `#d78f85`/`#000000` 8.16;
  editor error `#b91c1c`/white 6.47 and `#fee2e2`/`#101828` 14.53; nested success `#075925`/
  `#ebf6ed` 7.68 and `#71bf81`/`#101828` 8.00, failed `#180000`/`#f8e8e6` 17.02 and
  `#f1d2cd`/`#040000` 14.76, suspended `#200502`/`#fbece9` 16.86 and `#f7dad4`/`#060100` 15.74;
  notification error border `#9d0006`/white 8.62 and `#c26256`/`#101828` 4.37 (UI);
  reasoning meta `#525252`/white 7.81 and `#a1a1a1`/`#171717` 6.94; reference skill text
  `#00786f`/`#f3f4f6` 4.87 and `#46edd5`/`#1e2939` 10.01; structured ghost label `#0c0c0c`/white
  19.56 and `#868686`/`#101828` 4.87. UI fills/outlines: progress fill `#171717`/`#f3f4f6` 16.29
  and `#e5e7eb`/`#1e2939` 11.85; fillDone `#0f823a`/`#f3f4f6` 4.46 (UI) and `#71bf81`/`#1e2939`
  6.62; track border `#6a7282`/white 4.84 and `#99a1af`/`#101828` 6.82; dark focus outline
  `#868686`/`#171717` 4.92.
- Boosters `fixing-accessibility` and `baseline-ui`: static review — every interactive control keeps
  a translated accessible name or visible label; no new hover-only action; focus indicators keep a
  visible outline with dark pairs; no motion added (existing `motion-reduce` preserved); no gradient
  or glow introduced.

### Visual verification

`not visually verified`: the shared build environment emits no bundle (64 environment-drift errors,
none in B15). Owner must check in the running app, light and dark, wide and 390 px: chat message
roles/default/user/system/error/pending/streaming states, tool card details/error/status accents,
attachment and action chips; message editor save/cancel/error/disabled; nested-agent statuses,
ancestry, streaming caret and tool errors; notification severities, action and dismiss buttons;
progress running/done/empty with percentage and track/fill; reasoning collapsed/expanded, inline
and standalone, streaming/meta; reference chips file/folder/skill; structured-object empty,
compact, ghost, committed, raw, history and hover/focus states. Pair BEFORE/AFTER screenshots at
base.

### Files changed

- `src/ui/agent/components/agent-chat/agent-chat.component.spec.ts`
- `src/ui/agent/components/chat-message/README.md`
- `src/ui/agent/components/chat-message/chat-message.component.html`
- `src/ui/agent/components/chat-message/chat-message.component.spec.ts`
- `src/ui/agent/components/chat-message/chat-message.component.ts`
- `src/ui/agent/components/chat-message/theme.ts`
- `src/ui/agent/components/chat-message-editor/README.md`
- `src/ui/agent/components/chat-message-editor/chat-message-editor.component.html`
- `src/ui/agent/components/chat-message-editor/chat-message-editor.component.spec.ts`
- `src/ui/agent/components/chat-message-editor/chat-message-editor.component.ts`
- `src/ui/agent/components/chat-message-editor/theme.ts`
- `src/ui/agent/components/chat-nested-agent/README.md`
- `src/ui/agent/components/chat-nested-agent/chat-nested-agent.component.html`
- `src/ui/agent/components/chat-nested-agent/chat-nested-agent.component.spec.ts`
- `src/ui/agent/components/chat-nested-agent/chat-nested-agent.component.ts`
- `src/ui/agent/components/chat-nested-agent/theme.ts`
- `src/ui/agent/components/chat-notification/README.md`
- `src/ui/agent/components/chat-notification/chat-notification.component.html`
- `src/ui/agent/components/chat-notification/chat-notification.component.spec.ts`
- `src/ui/agent/components/chat-notification/chat-notification.component.ts`
- `src/ui/agent/components/chat-notification/theme.ts`
- `src/ui/agent/components/chat-progress/README.md`
- `src/ui/agent/components/chat-progress/chat-progress.component.html`
- `src/ui/agent/components/chat-progress/chat-progress.component.spec.ts`
- `src/ui/agent/components/chat-progress/chat-progress.component.ts`
- `src/ui/agent/components/chat-progress/theme.ts`
- `src/ui/agent/components/chat-reasoning/README.md`
- `src/ui/agent/components/chat-reasoning/chat-reasoning.component.html`
- `src/ui/agent/components/chat-reasoning/chat-reasoning.component.spec.ts`
- `src/ui/agent/components/chat-reasoning/chat-reasoning.component.ts`
- `src/ui/agent/components/chat-reasoning/theme.ts`
- `src/ui/agent/components/chat-reference-text/README.md`
- `src/ui/agent/components/chat-reference-text/chat-reference-text.component.html`
- `src/ui/agent/components/chat-reference-text/chat-reference-text.component.spec.ts`
- `src/ui/agent/components/chat-reference-text/chat-reference-text.component.ts`
- `src/ui/agent/components/chat-reference-text/theme.ts`
- `src/ui/agent/components/chat-structured-object/README.md`
- `src/ui/agent/components/chat-structured-object/chat-structured-object.component.html`
- `src/ui/agent/components/chat-structured-object/chat-structured-object.component.spec.ts`
- `src/ui/agent/components/chat-structured-object/chat-structured-object.component.ts`
- `src/ui/agent/components/chat-structured-object/theme.ts`
- `tests/unit/frontend/harness-ui/b15-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B15-IMPLEMENTER-REPORT.md`

Documented symbols updated: `IChatMessageTheme`/`chatMessageTheme`, `IChatMessageEditorTheme`/
`chatMessageEditorTheme`, `IChatNestedAgentTheme`/`chatNestedAgentTheme`, `IChatNotificationTheme`/
`chatNotificationTheme`, `IChatProgressTheme`/`chatProgressTheme`, `IChatReasoningTheme`/
`chatReasoningTheme`, `IChatReferenceTextTheme`/`chatReferenceTextTheme`,
`IChatStructuredObjectTheme`/`chatStructuredObjectTheme`, public `theme` members of the 8
component classes, the `uid` default docs and all 8 READMEs.

Commit: one batch commit via exact-pathspec `git add --pathspec-from-file` and
`git commit -m "DECAF-895 refactor(ui-harness): batch B15 decaf standards" --only --pathspec-from-file`
(never amended, never pushed). Commit hash: __COMMIT_HASH__.

### Tokens

- implementer B15: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
