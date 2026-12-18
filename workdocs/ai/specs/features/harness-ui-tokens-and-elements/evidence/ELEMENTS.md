# Native-element inventory — `src/ui/**` (Part 2)

Base `f8b6c20` + the owner's working tree (`refactoring`); re-checked at `11ac144` (owner commit only renamed CSS custom properties and committed docs/scss, no template element change). Scanned every `.html` template and
every inline `template: \`...\`` in production `.ts` under `src/ui/{harness,agent,gen-ui,slots}`
(specs excluded; HTML comments stripped) for native elements that have a `@decaf-ts/for-angular`
component equivalent. Raw data: `evidence/ELEMENTS-scan.json` (per-file counts).

## 1. Library component set of `@decaf-ts/for-angular` (read from its source, read-only)

Public entry `@decaf-ts/for-angular` (`src/lib/public-apis.ts`), secondary entries `agent`,
`gen-ui`, `harness-ui`, `slots`, `primitives`, etc. (`package.json` exports / `angular.json`
project `for-angular`). Relevant selectors with their source file:

| Native element / need | Library selector(s) | Source in for-angular | Notes read from source |
| --- | --- | --- | --- |
| `<button>` | `ngx-decaf-button` (`DcfButtonComponent`) | `src/lib/components/button/button.component.ts:36` | inputs `color`, `fill`, `size`, `shape`, `expand`, `flex`, `strong`, `type`, `form`, `href`, `target`, `rel`, `download`, `className`, `label`, `startIcon`, `endIcon`, `ariaLabel`; emits `clickEvent`; supports `[unstyled]`; can render an anchor when `href` is set. Already used 74x in `src/ui`. |
| `<input type=text|email|number|search|url|(default)>` | `ngx-decaf-input` (`DcfInputFieldComponent`) | `src/lib/components/form-elements/input-field/input-field.component.ts:39` | extends `DcfFormFieldDirective` (`src/lib/directives/form-field/form-field.directive.ts`); reactive-forms host (input `control`, `error`, `label`, `placeholder`, ...), `type` input, `ariaDescribedBy`, `size`. |
| `<input type=password>` | `ngx-decaf-password-field` | `src/lib/components/form-elements/password-field/password-field.component.ts` | password field with visibility toggle. |
| `<input type=checkbox>` | `ngx-decaf-checkbox` | `src/lib/components/form-elements/checkbox/checkbox.component.ts:42` | selector field directive; `switcher`, `inline`, `labelPlacement`, `color`; `options` from `DcfFormSelectorFieldDirective:32`. |
| `<input type=radio>` | `ngx-decaf-radio` | `src/lib/components/form-elements/radio/radio.component.ts` | selector field directive with `options`. |
| `<input type=range>` | `ngx-decaf-range` | `src/lib/components/form-elements/range/range.component.ts` | range field. |
| `<input type=date>` | `ngx-decaf-date-picker` | `src/lib/components/form-elements/date-picker/date-picker.component.ts` | date picker. |
| `<input type=file>` | `ngx-decaf-file-input` / `ngx-decaf-file-upload` | `src/lib/components/form-elements/file-input/file-input.component.ts`, `src/lib/components/file-upload/file-upload.component.ts` | file inputs. |
| `<textarea>` | `ngx-decaf-text-area` (`DcfTextAreaComponent`) | `src/lib/components/form-elements/text-area/text-area.component.ts:37` | inputs `rows`, `cols`, `autoGrow`, `ariaDescribedBy`; CVA-style form field directive. |
| `<select>` | `ngx-decaf-select` (`DcfSelectComponent`) | `src/lib/components/form-elements/select/select.component.ts:67` | `options` from selector-field directive (`form-selector-field.directive.ts:32`), `native` (default `true`), `controlled`, `ariaDescribedBy`, `interface`. |
| `<label>` | `ngx-decaf-label` (`DcfLabelComponent`) | `src/lib/components/form-elements/label/label.component.ts:30` | inputs `for`, `label`, `text`, `required`, `className`, `uid`. |
| `<form>` | none (plain semantic form) | — | `ngx-decaf-crud-form` is model-driven and not a plain `<form>` replacement; keep native `<form>` as wrapper. |
| `<table>` | `ngx-decaf-table` (`DcfTableComponent`) | `src/lib/components/table/table.component.ts:74` | model-driven `DcfListComponent`; inputs `maxContentLength`, `filterLabel`, `allowOperations`. Complex free-form tables may not fit without data-shape work. |
| `<fieldset>`/`<legend>` | `ngx-decaf-fieldset` | `src/lib/components/fieldset/fieldset.component.ts:159` | fieldset wrapper. |
| `<details>`/`<summary>` | none | — | no disclosure component in the library; keep native. |
| `<a href>` | native link allowed; `ngx-decaf-button` supports `href` for button-styled links | — | AGENTS.md allows semantic `<a href>`; keep links native. |
| `<img>` | `ngx-decaf-image` (`DcfImageComponent`) | `src/lib/components/image/image.component.ts:8` | inputs `src` (required), `alt`, `className`, `width`, `caption`. |
| `<h1>`-`<h6>` | no generic heading component | — | `ngx-decaf-card-title`/`-subtitle` are card slots only (`src/lib/components/card/card.component.ts:88-125`); headings stay native semantic tags. |
| dialog / modal / toast / tabs / dropdown / menu / tooltip / badge / spinner / empty state / searchbar / list / card | `ngx-decaf-modal`, `ngx-decaf-modal-confirm`, `ngx-decaf-toast`, `ngx-decaf-offcanvas`, `ngx-decaf-tab`, `ngx-decaf-dropdown`, `ngx-decaf-dropdown-item`, `ngx-decaf-menu`, `ngx-decaf-menu-list`, `[ngx-decaf-tooltip]`, `ngx-decaf-badge`, `ngx-decaf-spinner`, `ngx-decaf-empty-state`, `ngx-decaf-searchbar`, `ngx-decaf-list`, `ngx-decaf-list-item`, `ngx-decaf-card`, `ngx-decaf-card-title/-subtitle/-description/-meta`, `ngx-decaf-alert`, `ngx-decaf-icon`, `ngx-decaf-svg` | `src/lib/components/**`, `src/lib/directives/tooltip/tooltip.directive.ts` | This scan found no native `<dialog>`, `<template>`-based modal, or custom tab markup in `src/ui` for these; existing `ngx-decaf-button`/`ngx-decaf-icon`/`ngx-decaf-empty-state`/`ngx-decaf-badge`/`ngx-decaf-spinner`/`ngx-decaf-card*` usage is already library-first. |

`ngx-decaf-input`/`select`/`checkbox`/`radio` extend `DcfFormFieldDirective`
(`src/lib/directives/form-field/form-field.directive.ts`, reactive-forms status/touched tracking),
so the replacement must decide per field between the library reactive-forms binding (`[control]`)
or the simple template-driven inputs already used by the components. That is the main risk axis
below.

## 2. Replacement rules (binding for the implementer)

1. **Keep hooks and behaviour**: keep every `data-testid`, `aria-*`, `id`, `name`, `autocomplete`,
   `min`/`max`/`step`, `disabled`, `required`, `(click)`/`(keydown)` behaviour. Native DOM events
   on library components that do not forward them use the component's outputs (`clickEvent`,
   `valueChange`/`control`, etc.) or a wrapper as the component README prescribes. Never drop a
   handler silently.
2. **Styling through `theme.ts` class maps** with `dcf-` classes (no BEM, no `dsw-`, no `dcfh-`),
   Tailwind utilities only, dark `dark:` pairs where the token needs them.
3. **i18n**: every label/placeholder keeps its `| translate` pipe; no raw enum/status on screen.
4. **Accessibility**: library components own accessible names/roles; keep `aria-label` on icon-only
   buttons (now via `ariaLabel`/`ariaLabelAttribute` on `ngx-decaf-button`); keep visible focus.
5. **Allowed native exceptions** (rule from the task page): `<a href>` (semantic link),
   `<svg>`, `<canvas>`, `<div>`, `<span>`, `<form>`, `<details>`/`<summary>`, `<audio>`,
   `<video>`, `<iframe>`, `<h1>`-`<h6>` (no library heading), and `type=hidden` inputs.
6. **Specs and README travel with the change**: update the component README and its
   `*.component.spec.ts` in the same commit; the acceptance grep must stay green:
   `rg -n '<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b'`
   on the batch's files returns only listed exceptions (`type="hidden"`, `<option>` only if the
   library select renders native options — then the select itself must be `ngx-decaf-select`).
7. **Verification per batch**: `cd src/frontend && ../../node_modules/.bin/ng build
   --configuration development` exits 0 with 0 errors (`tsc` alone is not enough: the earlier
   `templateUrl` break passed `tsc`); affected specs pass; before/after screenshots of every
   changed screen (wide + 390 px, light + dark) saved under `evidence/` and named in `REPORT.md`.
8. **Replacement table for the counts below**:
   - `button` -> `ngx-decaf-button` (`(clickEvent)` replaces `(click)`; `type` passes through;
     `[unstyled]` + `className` for icon-only/inline controls).
   - `input` -> `ngx-decaf-input` (text/search/email/number/url/default), `ngx-decaf-checkbox`
     (checkbox), `ngx-decaf-radio` (radio), `ngx-decaf-range` (range), `ngx-decaf-date-picker`
     (date), `ngx-decaf-password-field` (password).
   - `textarea` -> `ngx-decaf-text-area`; `select` + `option` -> `ngx-decaf-select` with
     `[options]`; `label` -> `ngx-decaf-label`; `fieldset`/`legend` -> `ngx-decaf-fieldset`;
     `table` -> `ngx-decaf-table` where the data shape fits, otherwise flag it; `img` ->
     `ngx-decaf-image`.


## 3.1 `src/ui/harness/**` (42 files with target tags)

| File | Native elements (count) | Library replacement | Risk | Spec beside (testids) |
| --- | --- | --- | --- | --- |
| `src/ui/harness/board/harness-board-page/harness-board-page.component.html` | button:13, label:2, option:4, select:2 | button (13) -> ngx-decaf-button; label (2) -> ngx-decaf-label; option (4) -> select options; select (2) -> ngx-decaf-select | high | yes (29 data-testid) |
| `src/ui/harness/chat/harness-decisions/harness-decisions.component.html` | button:2 | button (2) -> ngx-decaf-button | low | yes (9 data-testid) |
| `src/ui/harness/chat/harness-plan-table/harness-plan-table.component.html` | table:1 | table (1) -> ngx-decaf-table | high | yes (5 data-testid) |
| `src/ui/harness/chat/harness-rewind-confirm/harness-rewind-confirm.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes (7 data-testid) |
| `src/ui/harness/chat/session-activities/harness-session-activities.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes (6 data-testid) |
| `src/ui/harness/command-palette/harness-command-palette.component.html` | input:1 | input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search) | medium | yes (9 data-testid) |
| `src/ui/harness/evals/harness-eval-results.page.ts` | button:2, table:2 | button (2) -> ngx-decaf-button; table (2) -> ngx-decaf-table | high | yes (16 data-testid) |
| `src/ui/harness/evals/harness-eval-run.page.ts` | button:4, table:1 | button (4) -> ngx-decaf-button; table (1) -> ngx-decaf-table | high | yes (12 data-testid) |
| `src/ui/harness/evals/harness-evals.page.ts` | button:4, input:1, table:2 | button (4) -> ngx-decaf-button; input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); table (2) -> ngx-decaf-table | high | yes (22 data-testid) |
| `src/ui/harness/evals/harness-prompt-eval.page.ts` | button:5, table:1, textarea:1 | button (5) -> ngx-decaf-button; table (1) -> ngx-decaf-table; textarea (1) -> ngx-decaf-text-area | high | yes (18 data-testid) |
| `src/ui/harness/graph/graph-canvas/graph-canvas.component.html` | button:12 | button (12) -> ngx-decaf-button | high | yes (20 data-testid) |
| `src/ui/harness/integrations/harness-integrations.page.ts` | button:13, input:5, label:6, option:2, select:2, table:2 | button (13) -> ngx-decaf-button; input (5) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (6) -> ngx-decaf-label; option (2) -> select options; select (2) -> ngx-decaf-select; table (2) -> ngx-decaf-table | high | yes (33 data-testid) |
| `src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.html` | button:13, fieldset:1, form:3, input:9, label:9, legend:1, table:2 | button (13) -> ngx-decaf-button; fieldset (1) -> ngx-decaf-fieldset; input (9) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (9) -> ngx-decaf-label; legend (1) -> fieldset legend; table (2) -> ngx-decaf-table | high | yes (42 data-testid) |
| `src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html` | button:5, form:1, input:1, label:4, option:4, select:2, textarea:1 | button (5) -> ngx-decaf-button; input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (4) -> ngx-decaf-label; option (4) -> select options; select (2) -> ngx-decaf-select; textarea (1) -> ngx-decaf-text-area | medium | yes (16 data-testid) |
| `src/ui/harness/projects/harness-projects-page/harness-projects-page.component.html` | button:11, form:1, input:4, label:5, option:3, select:1, table:1, textarea:1 | button (11) -> ngx-decaf-button; input (4) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (5) -> ngx-decaf-label; option (3) -> select options; select (1) -> ngx-decaf-select; table (1) -> ngx-decaf-table; textarea (1) -> ngx-decaf-text-area | high | yes (48 data-testid) |
| `src/ui/harness/projects/harness-scoped-credentials/harness-scoped-credentials.component.html` | button:9, form:1, input:4, label:4 | button (9) -> ngx-decaf-button; input (4) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (4) -> ngx-decaf-label | high | yes (20 data-testid) |
| `src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html` | button:8, form:1, input:3, label:4, option:3, select:1 | button (8) -> ngx-decaf-button; input (3) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (4) -> ngx-decaf-label; option (3) -> select options; select (1) -> ngx-decaf-select | high | yes (19 data-testid) |
| `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html` | input:1, label:1, option:2, select:1 | input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (1) -> ngx-decaf-label; option (2) -> select options; select (1) -> ngx-decaf-select | medium forms | yes (4 data-testid) |
| `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.html` | button:9, form:1, input:6, label:9, option:3, select:2, textarea:1 | button (9) -> ngx-decaf-button; input (6) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (9) -> ngx-decaf-label; option (3) -> select options; select (2) -> ngx-decaf-select; textarea (1) -> ngx-decaf-text-area | high | yes (34 data-testid) |
| `src/ui/harness/providers/harness-providers.page.ts` | button:3, details:1, fieldset:2, form:1, input:8, label:10, legend:2, option:7, select:5, summary:1, table:1 | button (3) -> ngx-decaf-button; fieldset (2) -> ngx-decaf-fieldset; input (8) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (10) -> ngx-decaf-label; legend (2) -> fieldset legend; option (7) -> select options; select (5) -> ngx-decaf-select; table (1) -> ngx-decaf-table | high | yes (22 data-testid) |
| `src/ui/harness/recovery/harness-recoverable-group/harness-recoverable-group.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes (5 data-testid) |
| `src/ui/harness/recovery/harness-recovery-card/harness-recovery-card.component.html` | button:6 | button (6) -> ngx-decaf-button | medium | yes (20 data-testid) |
| `src/ui/harness/runners/harness-runners.page.ts` | button:4 | button (4) -> ngx-decaf-button | medium | yes (18 data-testid) |
| `src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.html` | a:1, button:1 | button (1) -> ngx-decaf-button | low | yes (7 data-testid) |
| `src/ui/harness/shell/harness-rail/harness-rail.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes (6 data-testid) |
| `src/ui/harness/shell/harness-shell/harness-shell.component.html` | button:2 | button (2) -> ngx-decaf-button | low | yes (10 data-testid) |
| `src/ui/harness/studio/harness-agent-editor/harness-agent-editor.component.html` | button:2, form:1, input:8, label:10, textarea:2 | button (2) -> ngx-decaf-button; input (8) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (10) -> ngx-decaf-label; textarea (2) -> ngx-decaf-text-area | high | yes (14 data-testid) |
| `src/ui/harness/studio/harness-agent-hierarchy.page.ts` | a:3, button:20, form:3, input:7, label:14, option:7, select:4, textarea:3 | button (20) -> ngx-decaf-button; input (7) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (14) -> ngx-decaf-label; option (7) -> select options; select (4) -> ngx-decaf-select; textarea (3) -> ngx-decaf-text-area | high forms | yes (58 data-testid) |
| `src/ui/harness/studio/harness-agent-library/harness-agent-library.component.html` | a:2, button:2, input:1 | button (2) -> ngx-decaf-button; input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search) | medium | yes (11 data-testid) |
| `src/ui/harness/studio/harness-agent-test-bench/harness-agent-test-bench.component.html` | button:1, input:1 | button (1) -> ngx-decaf-button; input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search) | medium | yes (6 data-testid) |
| `src/ui/harness/studio/harness-agentic-run.page.ts` | a:1, button:3, form:1, label:2, option:2, select:1, textarea:1 | button (3) -> ngx-decaf-button; label (2) -> ngx-decaf-label; option (2) -> select options; select (1) -> ngx-decaf-select; textarea (1) -> ngx-decaf-text-area | medium forms | yes (27 data-testid) |
| `src/ui/harness/testing/harness-ui-testing.ts` | button:1 | button (1) -> ngx-decaf-button | medium forms | no |
| `src/ui/harness/usage/harness-cost-attribution.page.ts` | button:3, details:2, summary:2, table:1 | button (3) -> ngx-decaf-button; table (1) -> ngx-decaf-table | high | yes (40 data-testid) |
| `src/ui/harness/usage/harness-usage.page.ts` | table:1 | table (1) -> ngx-decaf-table | high | yes |
| `src/ui/harness/workflow/harness-block-inspector/harness-block-inspector.component.html` | button:1, fieldset:1, input:12, label:14, legend:1, option:2, select:1, textarea:1 | button (1) -> ngx-decaf-button; fieldset (1) -> ngx-decaf-fieldset; input (12) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (14) -> ngx-decaf-label; legend (1) -> fieldset legend; option (2) -> select options; select (1) -> ngx-decaf-select; textarea (1) -> ngx-decaf-text-area | high | yes (25 data-testid) |
| `src/ui/harness/workflow/harness-block-palette/harness-block-palette.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes (2 data-testid) |
| `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html` | button:13, input:2, label:3, option:10, select:5, table:1 | button (13) -> ngx-decaf-button; input (2) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (3) -> ngx-decaf-label; option (10) -> select options; select (5) -> ngx-decaf-select; table (1) -> ngx-decaf-table | high | yes (49 data-testid) |
| `src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.html` | a:1, img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/harness/workspaces/harness-workspace-files-tab/harness-workspace-files-tab.component.html` | button:5 | button (5) -> ngx-decaf-button | medium | yes (16 data-testid) |
| `src/ui/harness/workspaces/harness-workspace-session.page.ts` | a:3, button:2, details:1, summary:1 | button (2) -> ngx-decaf-button | low | yes (13 data-testid) |
| `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html` | button:5, input:1 | button (5) -> ngx-decaf-button; input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search) | medium | yes (42 data-testid) |
| `src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html` | button:20, details:1, input:4, label:3, option:2, select:1, summary:1 | button (20) -> ngx-decaf-button; input (4) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (3) -> ngx-decaf-label; option (2) -> select options; select (1) -> ngx-decaf-select | high | yes (56 data-testid) |

## 3.2 `src/ui/agent/**` (21 files with target tags)

| File | Native elements (count) | Library replacement | Risk | Spec beside (testids) |
| --- | --- | --- | --- | --- |
| `src/ui/agent/components/chat-agent-step/chat-agent-step.component.html` | details:2, summary:2 | none (native exceptions only) | low | yes |
| `src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.html` | img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.html` | img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/agent/components/chat-artifact/chat-artifact.component.html` | img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/agent/components/chat-attachment-part/chat-attachment-part.component.html` | img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/agent/components/chat-attachment-preview/chat-attachment-preview.component.html` | img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/agent/components/chat-composer/chat-composer.component.html` | form:1, label:1 | label (1) -> ngx-decaf-label | low | yes |
| `src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.html` | input:1 | input (1) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search) | medium | yes |
| `src/ui/agent/components/chat-message-actions/chat-message-actions.component.html` | button:2 | button (2) -> ngx-decaf-button | low | yes |
| `src/ui/agent/components/chat-message-editor/chat-message-editor.component.html` | form:1 | none (native exceptions only) | low | yes |
| `src/ui/agent/components/chat-message/chat-message.component.html` | details:1, summary:1 | none (native exceptions only) | low | yes |
| `src/ui/agent/components/chat-model-selector/chat-model-selector.component.html` | button:10 | button (10) -> ngx-decaf-button | medium | yes |
| `src/ui/agent/components/chat-skill-row/chat-skill-row.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes |
| `src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes (3 data-testid) |
| `src/ui/agent/components/chat-tool-orders/chat-tool-orders.component.html` | img:1 | img (1) -> ngx-decaf-image | low | yes |
| `src/ui/agent/components/chat-visibility-selector/chat-visibility-selector.component.html` | button:2 | button (2) -> ngx-decaf-button | low | yes |
| `src/ui/agent/components/chat-workflow-status/chat-workflow-status.component.html` | details:1, summary:1 | none (native exceptions only) | low | yes |
| `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes |
| `src/ui/agent/components/dsw-session-header/dsw-session-header.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes |
| `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes |
| `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.html` | button:3 | button (3) -> ngx-decaf-button | low | yes |

## 3.3 `src/ui/gen-ui/**` (7 files with target tags)

| File | Native elements (count) | Library replacement | Risk | Spec beside (testids) |
| --- | --- | --- | --- | --- |
| `src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.html` | details:1, summary:1 | none (native exceptions only) | low | yes |
| `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html` | button:3 | button (3) -> ngx-decaf-button | low | yes |
| `src/ui/gen-ui/components/genui-map/genui-map.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes |
| `src/ui/gen-ui/components/genui-node/genui-node.component.html` | a:2, audio:1, button:13, details:2, fieldset:1, img:4, input:8, label:8, legend:1, option:2, select:1, summary:2, table:1, textarea:2, video:1 | button (13) -> ngx-decaf-button; fieldset (1) -> ngx-decaf-fieldset; img (4) -> ngx-decaf-image; input (8) -> ngx-decaf-input (typed: checkbox/radio/range/date/password/search); label (8) -> ngx-decaf-label; legend (1) -> fieldset legend; option (2) -> select options; select (1) -> ngx-decaf-select; table (1) -> ngx-decaf-table; textarea (2) -> ngx-decaf-text-area | high | yes |
| `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.html` | button:1 | button (1) -> ngx-decaf-button | low | yes |
| `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.html` | button:3, img:4 | button (3) -> ngx-decaf-button; img (4) -> ngx-decaf-image | low | yes |
| `src/ui/gen-ui/components/genui-visual/genui-visual.component.html` | iframe:1 | none (native exceptions only) | low | yes |

## 3.4 `src/ui/slots/**` (0 files with target tags)

No template with target native elements (slot-outlet template is a single `ng-content`).


## 4. Batching — disjoint file sets (several implementers in parallel, one worktree)

Batch B11 (rename of the four `dsw-*` agent shells to `ngx-decaf-agent-*`, after S1 and after the
owner commits the uncommitted edits in those folders) is specified in `evidence/DSW-RENAME.md`:
its files are the four `src/ui/agent/components/dsw-*` folders, `src/ui/agent/index.ts`, the two
READMEs and the `en.json`/`pt.json` i18n catalogues; it touches no file of B1–B10.

Every batch is a set of disjoint files; batches have no shared file, so they can run in parallel
in the same worktree with per-implementer commits (`git commit -- <paths>`). The token layer
(slice S1) must land before any batch so screenshots compare the new look.

**Test-only stub exception:** `harness/testing/harness-ui-testing.ts:339` is a Kanban board stub
inside a test helper, not a product screen; its native `<button>` stays native and the file is
not part of any batch. The table also lists the existing spec that must be updated
with each component. Files not listed in a batch have only allowed native exceptions
(`details`/`summary`, `form`, `a`, `audio`/`video`/`iframe`) or no native elements.

| Batch | Files (all under `src/ui/`) | Notes / order |
| --- | --- | --- |
| **B1** | `harness/shell/harness-shell/harness-shell.component.html`, `harness/shell/harness-rail/harness-rail.component.html`, `harness/shell/harness-breadcrumb/harness-breadcrumb.component.html`, `harness/chat/harness-decisions/harness-decisions.component.html`, `harness/chat/harness-rewind-confirm/harness-rewind-confirm.component.html`, `harness/chat/session-activities/harness-session-activities.component.html`, `harness/command-palette/harness-command-palette.component.html`, `harness/workspaces/harness-workspace-files-tab/harness-workspace-files-tab.component.html`, `harness/workspaces/harness-workspace-session.page.ts`, `harness/workspaces/harness-file-preview/harness-file-preview.component.html` | shell + small pages (low risk) |
| **B2** | `harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html`, `harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html`, `harness/projects/harness-workspace-picker/harness-workspace-picker.component.html`, `harness/projects/harness-project-settings/harness-project-settings.component.html`, `harness/projects/harness-projects-page/harness-projects-page.component.html`, `harness/projects/harness-scoped-credentials/harness-scoped-credentials.component.html`, `harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html` | workspace/projects forms + selects |
| **B3** | `harness/providers/harness-providers.page.ts`, `harness/providers/harness-provider-manager/harness-provider-manager.component.html`, `harness/integrations/harness-integrations.page.ts`, `harness/runners/harness-runners.page.ts`, `harness/recovery/harness-recovery-card/harness-recovery-card.component.html`, `harness/recovery/harness-recoverable-group/harness-recoverable-group.component.html`, `harness/usage/harness-usage.page.ts`, `harness/usage/harness-cost-attribution.page.ts`, `harness/chat/harness-plan-table/harness-plan-table.component.html` | providers/runners/usage; tables |
| **B4** | `harness/studio/harness-agent-hierarchy.page.ts`, `harness/studio/harness-agent-library/harness-agent-library.component.html`, `harness/studio/harness-agent-test-bench/harness-agent-test-bench.component.html`, `harness/studio/harness-agent-editor/harness-agent-editor.component.html`, `harness/studio/harness-agentic-run.page.ts` | studio pages |
| **B5** | `harness/evals/harness-evals.page.ts`, `harness/evals/harness-eval-results.page.ts`, `harness/evals/harness-eval-run.page.ts`, `harness/evals/harness-prompt-eval.page.ts` | evals pages |
| **B6** | `harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html`, `harness/workflow/harness-block-inspector/harness-block-inspector.component.html`, `harness/workflow/harness-block-palette/harness-block-palette.component.html`, `harness/board/harness-board-page/harness-board-page.component.html`, `harness/graph/graph-canvas/graph-canvas.component.html` | highest-risk interactive editors; flag table/canvas exceptions |
| **B7** | `agent/components/chat-message-actions/chat-message-actions.component.html`, `agent/components/chat-model-selector/chat-model-selector.component.html`, `agent/components/chat-skill-row/chat-skill-row.component.html`, `agent/components/chat-slash-commands/chat-slash-commands.component.html`, `agent/components/chat-visibility-selector/chat-visibility-selector.component.html`, `agent/components/dsw-composer-shell/dsw-composer-shell.component.html`, `agent/components/dsw-session-header/dsw-session-header.component.html`, `agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html`, `agent/components/dsw-sidebar/dsw-sidebar.component.html`, `agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.html`, `agent/components/chat-composer/chat-composer.component.html` | `src/ui/agent/**` buttons/inputs/label (reported separately) |
| **B8** | `agent/components/chat-artifact/chat-artifact.component.html`, `agent/components/chat-artifact-document/chat-artifact-document.component.html`, `agent/components/chat-artifact-editor/chat-artifact-editor.component.html`, `agent/components/chat-attachment-part/chat-attachment-part.component.html`, `agent/components/chat-attachment-preview/chat-attachment-preview.component.html`, `agent/components/chat-tool-orders/chat-tool-orders.component.html` | `src/ui/agent/**` images only |
| **B9** | `gen-ui/components/genui-node/genui-node.component.html` | highest-risk gen-ui surface (24 controls + table); alone |
| **B10** | `gen-ui/components/genui-gantt/genui-gantt.component.html`, `gen-ui/components/genui-map/genui-map.component.html`, `gen-ui/components/genui-schedule/genui-schedule.component.html`, `gen-ui/components/genui-social-post/genui-social-post.component.html` | `src/ui/gen-ui/**` buttons/images; `genui-action-provenance`, `genui-visual` have exceptions only; `src/ui/slots/**` has none |

Acceptance grep per batch (must return only the listed exceptions in that batch's files):
`rg -n '<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b' <batch files>`
— remaining hits must be `type="hidden"` inputs or documented in `REPORT.md`; plus `ng build
--configuration development` exit 0 (0 errors), each touched spec green, and before/after
screenshots under `evidence/`.
