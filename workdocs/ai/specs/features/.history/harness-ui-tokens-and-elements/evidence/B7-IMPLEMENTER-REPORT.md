# Implementer report — batch B7 (agent chat-composer family, 7 folders)

Scope of this run: batch B7 only — `src/ui/agent/components/chat-composer`,
`src/ui/agent/components/chat-knowledge-base-selector`,
`src/ui/agent/components/chat-message-actions`,
`src/ui/agent/components/chat-model-selector`,
`src/ui/agent/components/chat-skill-row`,
`src/ui/agent/components/chat-slash-commands`,
`src/ui/agent/components/chat-visibility-selector`, their sibling specs and READMEs, the new
`tests/unit/frontend/harness-ui/b7-standards.test.ts`, and the selector migrations under
`tests/e2e/**` / `tests/parity/**` / `agent-chat.component.spec.ts` required by removed class
hooks. S1 and B1–B6 were not redone; `tokens.css`, `variables.css`, `angular.json` and
`REPORT.md` were not touched. The four `dsw-*` shells stay for B11. No `ng build` in the
shared build directory was run outside the advisory `flock` lock.

## What was built (batch B7)

- **Native-element swaps (S2):**
  - `chat-composer`: native `<label>` -> linked `ngx-decaf-label`; the `<form>` wrapper stays
    native (documented exception: no library form equivalent). Added stable data hooks
    (`data-testid="chat-composer"`, `data-running`, `data-testid="chat-composer-input"` on the
    text-area host, `data-testid="chat-composer-actions"`, `data-testid="chat-composer-hint"`,
    `data-role="start"` / `"end"`).
  - `chat-knowledge-base-selector`: native row `<input type="checkbox">` -> `ngx-decaf-checkbox`
    with `[for]` / `[name]` ids derived from `uid` (`entryCheckboxId()`), `[checked]`, and the
    distinct translated `"Select: <name>"` accessible name applied to the inner input through
    `HarnessInnerAriaDirective`. Stable `data-testid="chat-knowledge-base-*"` hooks added for
    every spec-asserted region.
  - `chat-message-actions`: remaining native overflow trigger and menu-item buttons (and the
    two menu items) -> unstyled `ngx-decaf-button`; `role="menuitem"`, `data-action`,
    `data-destructive` land on the inner native button through `HarnessInnerAriaDirective`;
    the overflow trigger uses `[ariaHasPopup]`, `[ariaExpanded]`, `[ariaLabel]`; `#moreButton`
    focus restoration targets the inner button. `data-testid` hooks added for overflow,
    backdrop and menu.
  - `chat-model-selector`: all 10 native buttons (compact triggers, main trigger, root rows,
    model rows, effort rows, back controls) -> unstyled `ngx-decaf-button`; `role="menuitem"`,
    `data-model-id`, `aria-current` on the inner native button through
    `HarnessInnerAriaDirective`; triggers use `[ariaLabel]`, `[ariaExpanded]`,
    `[ariaHasPopup]`; `triggerElement()` resolves the inner trigger button; row internals use
    `data-slot` hooks.
  - `chat-skill-row`: native trigger button -> unstyled `ngx-decaf-button` with
    `[disabled]`, `[ariaExpanded]`, `[ariaControls]` and `(clickEvent)`; `contentId` is now a
    computed uid-derived id (`<uid>-instructions`) instead of a module sequence; spans use
    `data-slot` hooks and the name carries `data-running`.
  - `chat-slash-commands`: native option buttons -> unstyled `ngx-decaf-button`; inner native
    button receives `id`, `role="option"`, `aria-selected`, `data-command-index` and
    `data-command` through `HarnessInnerAriaDirective`; `optionId()` now derives from `uid`;
    name/description/plugin spans use `data-slot`.
  - `chat-visibility-selector`: native trigger and option buttons -> unstyled
    `ngx-decaf-button`; trigger uses `[ariaExpanded]`, `[ariaHasPopup]="'listbox'"`,
    `[ariaLabel]`; inner option buttons receive `role="option"`, `aria-selected`,
    `data-visibility` through `HarnessInnerAriaDirective`.
- **S3 standards conversion (same folders):** every `dcf-chat-*__*` / `--modifier`, legacy
  `chat-*` / `dcf-chat-*` BEM and `chat-*__*` hook was removed from all seven theme maps,
  templates and specs; only non-BEM root `dcf-*` hooks and utility classes remain. State is
  expressed by `data-state`, `data-running`, `data-running`, `data-destructive`,
  `data-persistent` and ARIA attributes. Module-private `theme` properties were made public
  (`readonly theme`) to match the current for-angular `IDecafComponent` contract.
- **S4 accessibility:** added explicit inline `aria-live="polite"` to the model-selector and
  slash-commands `role="status"` regions and `aria-live="assertive"` to the skill-row
  `role="alert"`; no duplicate `aria-live` per element; checkboxes have real names and
  uid-derived ids; icon-only controls keep translated names and titles.
- **Tests:** `tests/unit/frontend/harness-ui/b7-standards.test.ts` (8 tests: theme.ts
  presence, `@Dynamic()`/`ngx-decaf-*`/templateUrl/styleUrl + files exist, zero
  BEM/state/legacy-prefix/inline styles/native elements/theme colour literals/
  `prefers-color-scheme`, data-testid count never below `11ac144`, uid-derived ids, labelled
  controls and single `aria-live` per tag, e2e specs syntactically valid, tests free of removed
  B7 class hooks). Sibling component specs and READMEs updated to query inner controls,
  `data-slot`/`data-testid` hooks and uid-derived ids.

### Reference Map

- Targets: `src/ui/agent/components/{chat-composer,chat-knowledge-base-selector,chat-message-actions,chat-model-selector,chat-skill-row,chat-slash-commands,chat-visibility-selector}/*`.
- Analogs: `src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.html`
  (`ngx-decaf-checkbox` with `class`/`data-*`), `src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html`
  (`ngx-decaf-checkbox` + `[harnessInnerAria]`), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts`,
  `src/ui/agent/components/chat-tool/chat-tool.component.html` (unstyled `ngx-decaf-button`),
  `src/ui/harness/board/harness-board-page/harness-board-page.component.html` (B6 button/label
  conversion).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-label`, `ngx-decaf-text-area`,
  `ngx-decaf-input`, `ngx-decaf-checkbox`, `ngx-decaf-empty-state`, `ngx-decaf-file-input`,
  `HarnessInnerAriaDirective`, `DcfTranslatePipe`, `Dynamic`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities with `dark:` pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` §5 R1–R10 and §7, `evidence/ELEMENTS.md` B7 (minus
  the four B11 dsw shells), AGENTS.md Frontend rules.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: chat-knowledge-base-selector row checkbox converted from the documented native exception to ngx-decaf-checkbox with HarnessInnerAriaDirective vs keeping the native input — ELEMENTS.md B7 replaces every input and the directive preserves the distinct "Select: <name>" accessible name on the inner input; the README exception was removed and ids now derive from uid.`

`DECISION FLAGGED FOR REVIEW: chat-skill-row contentId changed from a module-sequence string to a computed uid-derived signal (contentId()) vs keeping the sequence string — the B1/B2 lesson requires ids derive from uid; specs and README updated; no external consumer referenced the old type.`

`DECISION FLAGGED FOR REVIEW: chat-slash-commands optionId now uses uid() instead of the module instance counter vs keeping the sequence — same uid-derived-id rule; ids stay unique per component instance.`

`DECISION FLAGGED FOR REVIEW: theme made public readonly in the seven B7 components vs keeping protected — the for-angular dist was rebuilt at 2026-12-18 23:03 and IDecafComponent now requires a public/InputSignal theme member in every implementation; B7 components must satisfy the current contract.`

`DECISION FLAGGED FOR REVIEW: tests/e2e/** and tests/parity/ui/capture.e2e.ts selector migrations (14 e2e + parity capture files), tests/unit/.../agent-chat.component.spec.ts (2 KB checkbox selectors), and chat-composer/slash-commands/visibility/model-selector data hooks added — required because B7 removed the old class hooks; migrated to data-testid/data-slot/role selectors without dropping assertions. The pre-existing stale .chat-composer--running selector was wired to the new data-running attribute on the composer root so its waits check the real running state.`

`DECISION FLAGGED FOR REVIEW: dsw-composer-shell.component.scss was not edited — its ::ng-deep rules still target the removed .chat-composer, .chat-composer__input and .chat-composer__action--send hooks; that folder is owned by B11, so B11 must update those selectors (e.g. .dcf-chat-composer, [data-testid="chat-composer-input"] textarea, [data-action="send"]). Touching it here would violate the folder-disjoint parallel-lane rule.`

`DECISION FLAGGED FOR REVIEW: chat-message-actions persistent modifier class replaced by data-persistent on the root (state.persistent/hidden removed) vs keeping a BEM-free class — state is expressed as a data attribute per R5 and no CSS rule consumed the old hooks.`

`DECISION FLAGGED FOR REVIEW: ng build now reports 74 errors instead of the accepted 3-error baseline — the for-angular symlink dist was rebuilt mid-run (23:03) adding the public theme requirement and concurrent lanes have in-flight edits; zero errors name any B7 file. B7 fixed its one template error (data-command-index now string) and its own theme visibility.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development`
  -> exit 1 with 74 errors (environment drift above); 0 errors mention any B7 file
  (`grep "components/chat-(composer|knowledge-base-selector|message-actions|model-selector|skill-row|slash-commands|visibility-selector)"` = 0).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand`
  -> 1 failed suite / 8 passed, 2 failed / 89 passed / 91 total; only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b7-standards.test.ts` 8/8 passed and `b1`–`b6` standards tests pass.
- `./node_modules/.bin/eslint <changed B7 TS/spec/e2e/b7-test files>` -> no new findings; only
  pre-existing missing `@angular-eslint/no-output-native` rule definitions (4 lines in
  message-actions/skill-row/slash-commands) and pre-existing unused `EVENTS_URL` in
  `agent-chat.component.spec.ts`.
- Standards greps over the seven folders (BEM, state, legacy prefixes, inline styles,
  `template:`/`styles:`, non-`ngx-decaf` selectors, native elements, theme colour literals,
  `prefers-color-scheme`) -> 0 hits; `b7-standards.test.ts` proves the same; data-testid
  count never below `11ac144` per folder.
- Accessibility scanner: `python3 .../a11y_scanner.py src/ui/agent/components/<unit> --format text`
  per B7 folder -> chat-composer 3, chat-knowledge-base-selector 4, chat-message-actions 3,
  chat-model-selector 3, chat-skill-row 3, chat-slash-commands 3, chat-visibility-selector 3;
  all remaining findings are fragment landmark checks (landmark-no-main, landmark-no-skip-link,
  landmark-no-nav) and the KB dialog's `heading-missing-h1` (dialog `<h2>` inside the app
  shell), triaged as reusable embedded components; zero `aria-live-missing` after the inline
  fixes.
- `contrast_checker.py` representative pairs all AA Normal Text PASS: `#ffffff/#101828`,
  `#101828/#e5e7eb`, `#ffffff/#0e7490`, `#030712/#22d3ee`, `#b42318/#ffffff`,
  `#fda29b/#101828`, `#4b5563/#ffffff`, `#d1d5db/#101828`, `#134e4a/#ccfbf1`,
  `#ccfbf1/#134e4a`, `#075985/#ffffff`, `#bae6fd/#0c4a6e`, `#ffffff/#1e3a8a`.

### Accessibility audit

B7 row summary: global skill `accessibility-audit` scanner + `contrast_checker.py` on B7
palette pairs; booster static review (`fixing-accessibility`, `baseline-ui`; no motion
changes). Zero unresolved real Critical/Serious findings; remaining are reusable-fragment
landmark/page checks on components embedded in the app shell/dialog host.

### Visual verification

`not visually verified`: the shared build cannot emit a bundle in this environment (current
for-angular/lane drift as noted above). Owner must check in the running app, light and dark,
wide and 390 px: chat composer (label/send/stop/focus ring/projected slots), knowledge-base
dialog (select-all, row checkboxes, upload queue, footer), message-actions toolbar and overflow
menu, model selector (compact and full triggers, search, model/effort panes, keyboard focus),
skill row (expand/collapse/error), slash palette (option selection, plugin badge, empty state)
and visibility selector (listbox options, selected state). Pair screenshots at base for
BEFORE/AFTER.

### Files changed

- `src/ui/agent/components/chat-composer/README.md`
- `src/ui/agent/components/chat-composer/chat-composer.component.html`
- `src/ui/agent/components/chat-composer/chat-composer.component.spec.ts`
- `src/ui/agent/components/chat-composer/chat-composer.component.ts`
- `src/ui/agent/components/chat-composer/theme.ts`
- `src/ui/agent/components/chat-knowledge-base-selector/README.md`
- `src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.html`
- `src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.spec.ts`
- `src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.ts`
- `src/ui/agent/components/chat-knowledge-base-selector/theme.ts`
- `src/ui/agent/components/chat-message-actions/README.md`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.html`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.spec.ts`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts`
- `src/ui/agent/components/chat-message-actions/theme.ts`
- `src/ui/agent/components/chat-model-selector/README.md`
- `src/ui/agent/components/chat-model-selector/chat-model-selector.component.html`
- `src/ui/agent/components/chat-model-selector/chat-model-selector.component.spec.ts`
- `src/ui/agent/components/chat-model-selector/chat-model-selector.component.ts`
- `src/ui/agent/components/chat-model-selector/theme.ts`
- `src/ui/agent/components/chat-skill-row/README.md`
- `src/ui/agent/components/chat-skill-row/chat-skill-row.component.html`
- `src/ui/agent/components/chat-skill-row/chat-skill-row.component.spec.ts`
- `src/ui/agent/components/chat-skill-row/chat-skill-row.component.ts`
- `src/ui/agent/components/chat-skill-row/theme.ts`
- `src/ui/agent/components/chat-slash-commands/README.md`
- `src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.html`
- `src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.spec.ts`
- `src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.ts`
- `src/ui/agent/components/chat-slash-commands/theme.ts`
- `src/ui/agent/components/chat-visibility-selector/README.md`
- `src/ui/agent/components/chat-visibility-selector/chat-visibility-selector.component.html`
- `src/ui/agent/components/chat-visibility-selector/chat-visibility-selector.component.spec.ts`
- `src/ui/agent/components/chat-visibility-selector/chat-visibility-selector.component.ts`
- `src/ui/agent/components/chat-visibility-selector/theme.ts`
- `src/ui/agent/components/agent-chat/agent-chat.component.spec.ts` (KB test selector migration)
- `tests/e2e/at-file-composer.e2e.ts`
- `tests/e2e/board-routing-chat-commands.e2e.ts`
- `tests/e2e/chat-command-catalogue.e2e.ts`
- `tests/e2e/p9v-ui-live-chat.e2e.ts`
- `tests/e2e/p9v-ui-live-settings.e2e.ts`
- `tests/e2e/p9v-ui-live-workspaces.e2e.ts`
- `tests/e2e/saa-4385-rewind.e2e.ts`
- `tests/e2e/saa-4390-recovery-card.e2e.ts`
- `tests/e2e/saa-4622-first-open-flow.e2e.ts`
- `tests/e2e/session-activities.e2e.ts`
- `tests/e2e/session-panel-journey.e2e.ts`
- `tests/e2e/settings-plugins-ui.e2e.ts`
- `tests/e2e/ui-i18n-screenshots.e2e.ts`
- `tests/e2e/workspace-sidebar-journey.e2e.ts`
- `tests/parity/ui/capture.e2e.ts`
- `tests/unit/frontend/harness-ui/b7-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B7-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `DcfChatComposerComponent` (theme visibility, template data hooks),
`DcfChatKnowledgeBaseSelectorComponent` (`entryCheckboxId`, theme visibility),
`DcfChatMessageActionsComponent` (`elementClass`, `closeMenu` focus target, theme visibility),
`DcfChatModelSelectorComponent` (`triggerElement`, theme visibility),
`DcfChatSkillRowComponent` (`contentId` uid-derived computed, JSDoc), `DcfChatSlashCommandsComponent`
(`optionId` uid-derived, JSDoc, theme visibility), `DcfChatVisibilitySelectorComponent` (theme
visibility), and the seven theme interfaces/constants' comments.

Commit: one batch commit `DECAF-895 refactor(ui-harness): batch B7 native elements and standards`
(exact-pathspec `git add --pathspec-from-file` + `git commit -m ... --only --pathspec-from-file`).

### Tokens

- implementer B7: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
