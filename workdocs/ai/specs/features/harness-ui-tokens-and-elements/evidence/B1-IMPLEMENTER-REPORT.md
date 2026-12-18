## Implementer report — batch B1 (shell + 9 small folders)

Scope of this run: the S3 shared-styles audit (audit only, no edits) and batch B1 only
(`harness-decisions`, `harness-rewind-confirm`, `session-activities`, `command-palette`,
`harness-breadcrumb`, `harness-rail`, `harness-shell`, `harness/workspaces` (the
`harness-workspace-session` page), `harness-file-preview`, `harness-workspace-files-tab`).
S1 commit `73ef8b0` (`variables.css`, `tokens.css`, `angular.json`, README, `tokens-css.test.ts`)
was not touched.

### S3 shared-styles audit (audit only, no edits)

- `src/ui/gen-ui/components/_genui-palette.scss` (43 lines): one `@mixin dark-palette` with a
  single `:host-context(.dcf-palette-dark)` custom-property block; zero class selectors, zero
  BEM (`__`/`--`), state (`is-`/`has-`) or legacy-prefix class hooks. It stays the shared dark
  palette mixin consumed by gen-ui (B9/B10/B17/B18); not edited.
- `src/ui/harness/theme/_tokens.scss` (282 lines): seven legacy scope selectors (`.harness-ui`,
  `[data-harness-ui]`, `.harness-board`, `.harness-projects`, `.harness-project-settings`,
  `.harness-workspaces`, `.harness-graph`) and `--dcf-alias-*` custom properties; zero BEM/state/
  prefix class hooks to convert. Pre-existing debt tracked in `TICKET-18-12-2026-03`; out of
  scope and untouched.

### What was built (batch B1)

- **Native-element swaps (S2, continuation of the B1 element batch):**
  - `harness-decisions`: both option buttons and the discuss button -> `ngx-decaf-button`
    (`[unstyled]`, `[className]`, `[disabled]`, `(clickEvent)`), testids kept
    (`harness-decisions.component.html:29`, `:67`).
  - `harness-rewind-confirm`: backdrop button -> unstyled `ngx-decaf-button` with `ariaLabel`;
    data-testids added for title/body/facts (`harness-rewind-confirm.component.html:2`, `:110`,
    `:121`).
  - `harness-session-activities`: toggle `<button>` -> `ngx-decaf-button` with `ariaExpanded`
    and `(clickEvent)` (`harness-session-activities.component.html:9`).
  - `command-palette`: search `<input>` -> `ngx-decaf-input` with a visually hidden
    `ngx-decaf-label` tied by `[for]`; `(inputEvent)="onQuery($event.value)"`, keydown kept on the
    library host (`harness-command-palette.component.html:18-39`).
  - `harness-breadcrumb`: button branch -> `ngx-decaf-button` (`harness-breadcrumb.component.html:21`).
  - `harness-rail`: each item button -> `ngx-decaf-button` (`harness-rail.component.html:16`).
  - `harness-shell`: inspector close and mobile toggle -> `ngx-decaf-button` with
    `ariaLabel`/`ariaControls`/`ariaExpanded` (`harness-shell.component.html:42`, `:71`).
  - `harness-file-preview`: image -> `ngx-decaf-image` (`harness-file-preview.component.html:10`).
  - `harness-workspace-files-tab`: up, retry, entry, preview-close and preview-retry buttons ->
    `ngx-decaf-button` (`harness-workspace-files-tab.component.html:5`, `:25`, `:47`, `:70`, `:88`).
  - `harness/workspaces` session page: the session list button and the four tab buttons ->
    `ngx-decaf-button` (`harness-workspace-session.page.html:87`, `:231`).
- **S3 standards conversion for the same ten folders:**
  - Removed all BEM (`__`/`--`), `rw-*`, `harness-file-preview__*` and
    `harness-workspace-session*` class hooks from templates, theme maps and specs; kept only the
    stable non-BEM root selectors (`dcf-harness-decisions`, `dcf-harness-rewind-confirm`,
    `dcf-harness-session-activities`, `dcf-harness-breadcrumb`, `dcf-harness-rail`,
    `dcf-harness-shell`, `dcf-harness-file-preview`, `dcf-harness-workspace-files`) and Tailwind
    utilities with `dark:` pairs from palette tokens.
  - State classes (`is-active`, `is-user`, `is-error`, `is-done`, `is-add`, `is-del`,
    `is-file`, `is-input`, `is-output`, `is-reasoning`) replaced by complete theme slots or
    `data-*`/`aria-*` attributes.
  - `harness/workspaces`: split the inline template into
    `harness-workspace-session.page.html`, the inline `styles:` block into
    `harness/workspaces/theme.ts` (Tailwind utilities) + minimal
    `harness-workspace-session.page.scss` (`:host` geometry only), added `@Dynamic()`, removed
    `host: { class: 'harness-workspace-session' }`, added `theme.ts`; preserved selector,
    inputs/outputs, i18n keys and data-testids; token bar widths moved from
    `[style.width.%]` to a precompiled 5%-step `theme.barWidth` map (`barStep()`).
  - `harness-rewind-confirm`: `rw-*` hooks replaced by data-testid hooks for specs;
    `harness-file-preview`: class hooks replaced by data-testids; `harness-session-activities`:
    `data-role` hooks for time/activity-status/dot.
  - Specs updated in the same batch for library button hosts/inner buttons, new data-testid/
    `data-role` selectors and the new `aria-live` attributes.
  - READMEs updated for all nine folders (hook classes -> stable root/data-testid, native
    controls -> library components).
  - Added explicit `aria-live="polite"`/`"assertive"` to role=status/alert regions touched in
    this batch.

### Reference Map

- Target: B1 templates/themes above; analog library usages:
  `src/ui/agent/components/chat-model-selector/chat-model-selector.component.html:150`
  (`ngx-decaf-input` + `(inputEvent)`),
  `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html:29`
  (`ngx-decaf-button [unstyled] [className] [ariaLabel] data-testid (clickEvent)`),
  `src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.html:15`
  (`ngx-decaf-select` pattern), `src/ui/agent/components/chat-message/theme.ts:1-60`
  (theme map + `dark:` pairs).
- Kit primitives used: `ngx-decaf-button` (`DcfButtonComponent`), `ngx-decaf-input`
  (`DcfInputFieldComponent`), `ngx-decaf-label` (`DcfLabelComponent`), `ngx-decaf-image`
  (`DcfImageComponent`); existing `ngx-decaf-spinner`, `ngx-decaf-run-graph-mini`.
- Styles/tokens inherited: S1 harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities with `dark:` pairs; `.dcf-palette-dark` class.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 replacement rules,
  AGENTS.md Frontend rules (no BEM/dsw/dcfh hooks, `dcf-` prefix, styleUrl only, library first).
- Gaps: `ngx-decaf-button` has no `aria-current`/`role` inputs; `ngx-decaf-input` does not
  forward combobox ARIA/data-testid/keydown to the inner `<input>` (see flagged decisions).

### Deviations and difficulties

- Build environment limit: `ng build --configuration development` exits with the 3 accepted
  baseline `Model<false>` TS errors (same 3 as baseline, no new errors), so no
  `dist/client2/browser/styles.css` is emitted. Consequently the S1 Jest tests `[C1]`
  compiled-cascade and `[C10]` compiled-utility fail with `ENOENT` on `dist/client2/browser/styles.css`
  (37/39 passed, 2 env failures); B1's new `b1-standards.test.ts` passes 5/5. Screenshots cannot
  be produced: `not visually verified` (owner must check in the running app — see below).
- Cross-batch spec coupling: B2's `harness-workspaces-page.component.spec.ts:262` still queries
  the removed `.harness-file-preview__pre` class; B2 is folder-disjoint and not edited here. B2
  must switch it to `[data-testid="harness-file-preview-pre"]` in its own batch.
- E2E coupling: `tests/e2e/phase2-screens-set2.e2e.ts` lines 3379/3417/3447/3466/3545 query
  removed `.harness-workspace-session__*` selectors; e2e is outside the B1 commit path and must
  be migrated to the new data-testids (`workspace-session-tab-*`, `data-testid` panel etc.) in a
  follow-up.
- `ngx-decaf-button` does not expose `aria-current`/`role` inputs: `harness-rail` active item and
  `harness-workspace-session` session rows bind `aria-current` on the library host; workspace
  session tabs bind `role="tab"` + `aria-selected` on the host (inner native button carries the
  name/click). Recorded as a kit gap worth a for-angular ticket.
- `ngx-decaf-input` renders its own inner `<input>` and does not forward combobox ARIA
  (`role`, `aria-controls`, `aria-activedescendant`, `aria-autocomplete`), `data-testid`, or
  `keydown` to it: command palette binds those ARIA attributes/keydown on the library host,
  focuses the inner input via `viewChild(...).querySelector('input')`, and gives the inner input
  an accessible name through a visually hidden `ngx-decaf-label` `[for]` match. Recorded as a
  kit gap worth a ticket.
- `[style.width.%]` dynamic bindings on the workspace-session token bars were replaced by a
  precompiled 5%-step width map to satisfy the zero-`[style.*]` standard; bar widths are
  quantized to 5% steps (visual difference <= 2.5%).
- Existing worktree state left untouched: owner's `AGENTS.md` edit, untracked S1 reviewer files
  (`evidence/S1-REVIEWER-REPORT*.md`, `evidence/review-head-2026-12-18.txt`) and the pre-existing
  `REPORT.md` token lines.

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: dynamic [style.width.%] token bars replaced by precompiled 5%-step theme.barWidth classes (barStep) vs keeping the three dynamic [style.width.%] bindings — the standards grep requires zero [style.*] in batch templates and Tailwind cannot compile runtime widths; 5% quantization keeps the bar readable with a small visual tolerance.`

`DECISION FLAGGED FOR REVIEW: aria-current on ngx-decaf-button hosts for rail items and session rows, and role="tab"/aria-selected on the workspace-session tab host (inner native button carries the accessible name/click) vs leaving the ARIA state on native buttons — the library button has no aria-current/role input and the acceptance requires ngx-decaf-button swaps; a for-angular button input forwarding these attributes is the clean follow-up.`

`DECISION FLAGGED FOR REVIEW: command-palette combobox ARIA (role, aria-controls, aria-activedescendant, aria-autocomplete) and keydown bound on the ngx-decaf-input host, with data-testid on the host and a visually hidden ngx-decaf-label for the inner input vs keeping a native input with full combobox attributes — AC 16 requires ngx-decaf-input; the library input does not forward those attributes to its inner input.`

`DECISION FLAGGED FOR REVIEW: B1-only run adds tests/unit/frontend/harness-ui/b1-standards.test.ts (B1 structure/grep/data-testid invariants, 5 tests) and leaves the remaining checks.md proof files for their slices vs writing all checks.md test files now — the full S2/S3/S4 proofs assert all batches/folders and would stay red until those batches land (same precedent as the S1-only run).`

### Gates and proofs

- `npx tsc -p tsconfig.json --noEmit` -> exit 0 (2.804 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline errors (7.541 s):
  `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139`
  TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46`
  TS2322; no new errors from B1.
- `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 2 failed, 42 passed, 44 total (0.84 s): both failures are `tokens-css.test.ts` `[C1]`/`[C10]`
  reading the missing `dist/client2/browser/styles.css`; `b1-standards.test.ts` 5/5 passed.
  Output excerpt: `Tests: 2 failed, 42 passed, 44 total`.
- `npx eslint <B1 files> tests/unit/frontend/harness-ui/b1-standards.test.ts` -> only the
  pre-existing base error in `harness-workspace-files-tab.component.ts:65`
  (`@angular-eslint/component-class-suffix` not configured); B1-touched TS/templates/specs and
  the new test are otherwise clean.
- Standards greps per B1 scope (BEM/state/prefix/inline `styles:`/`template:`/`style=`/`[style.`/
  selector) -> zero matches (also proven by `b1-standards.test.ts`).
- Accessibility scanner: see `## Accessibility audit` B1 row; global + booster review performed;
  zero unresolved real Critical/Serious violations in B1 after explicit `aria-live` fixes;
  remaining findings are component-fragment landmark/heading false positives.
- `contrast_checker.py`: checked `#111827`/`#ffffff`, `#9ca3af`/`#030712`, `#6b7280`/`#ffffff`,
  `#15803d`/`#f0fdf4`, `#b91c1c`/`#fef2f2`, `#15803d`/`#ffffff`, `#b91c1c`/`#ffffff` -> AA Normal
  Text PASS for every pair.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (the 3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/workspaces/:workspaceId` (session list, transcript message/diff/tool states, all four
inspector tabs, token bars), the shell/rail/breadcrumb on any shell route, command palette
(`Cmd/Ctrl+K`), decision cards, rewind confirmation dialog, file preview (image/markdown/code/
loading), and the workspace files tab (list, retry, preview close/retry).

### Native leftovers

None: no `<table>` or other target native element remains in B1 files (all target tags swapped;
allowed native `a`, `form`, `details`/`summary`, headings, `div`/`span`/`pre` remain).

### Files changed

- `src/ui/harness/chat/harness-decisions/{README.md,harness-decisions.component.html,harness-decisions.component.ts,harness-decisions.component.spec.ts,theme.ts}`
- `src/ui/harness/chat/harness-rewind-confirm/{README.md,harness-rewind-confirm.component.html,harness-rewind-confirm.component.spec.ts,theme.ts}`
- `src/ui/harness/chat/session-activities/{README.md,harness-session-activities.component.html,harness-session-activities.component.ts,harness-session-activities.component.spec.ts,theme.ts}`
- `src/ui/harness/command-palette/{README.md,harness-command-palette.component.html,harness-command-palette.component.ts,harness-command-palette.component.spec.ts,theme.ts}`
- `src/ui/harness/shell/harness-breadcrumb/{README.md,harness-breadcrumb.component.html,harness-breadcrumb.component.ts,harness-breadcrumb.component.spec.ts,theme.ts}`
- `src/ui/harness/shell/harness-rail/{README.md,harness-rail.component.html,harness-rail.component.ts,harness-rail.component.spec.ts,theme.ts}`
- `src/ui/harness/shell/harness-shell/{README.md,harness-shell.component.html,harness-shell.component.ts,harness-shell.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/{harness-workspace-session.page.ts,harness-workspace-session.page.html (new),harness-workspace-session.page.scss (new),harness-workspace-session.page.spec.ts,theme.ts (new)}`
- `src/ui/harness/workspaces/harness-file-preview/{README.md,harness-file-preview.component.html,harness-file-preview.component.ts,harness-file-preview.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/harness-workspace-files-tab/{README.md,harness-workspace-files-tab.component.html,harness-workspace-files-tab.component.ts,harness-workspace-files-tab.component.spec.ts,theme.ts}`
- `tests/unit/frontend/harness-ui/b1-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B1-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: component/theme JSDoc and READMEs for `HarnessDecisionsComponent`,
`HarnessRewindConfirmComponent`, `HarnessSessionActivitiesComponent`,
`HarnessCommandPaletteComponent` (`onQuery` signature), `HarnessBreadcrumbComponent`,
`HarnessRailComponent`, `HarnessShellComponent`, `HarnessFilePreviewComponent`,
`HarnessWorkspaceFilesTab`, `HarnessWorkspaceSessionPage` (`barStep`, theme injection), plus all
ten `theme.ts` interfaces/const docs and `README.md` contract tables/gotchas.

### Tokens

- implementer B1: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
