# Component standards, BEM/semantic class inventory and standards batch map

Base `11ac144219e7c140ced9c846edcefdedb3aaea95` (current `refactoring` HEAD, owner commit
"update"), with the owner's uncommitted `AGENTS.md` edit left untouched. Scanned every component
folder under `src/ui/{harness,agent,gen-ui,slots}`.

## 1. Method

- **Component unit = a folder that contains at least one `*.component.ts` or `*.page.ts`** (110
  units: 44 harness, 49 agent, 16 gen-ui, 1 slots; 116 component/page files). A folder holding
  several components/pages (`evals`, `usage`, `studio`, `workspaces`, `harness-workspaces-list`)
  is one unit; its files share the folder batch.
- **Scanned per unit:** every `.html` template, every inline `template:` string, every non-spec
  `.ts` string literal (theme class maps, chip/state maps, module constants), every component
  `.scss`, and every inline `styles: [...]` CSS block. Specs (`*.spec.ts`) were scanned separately
  for CSS class-selector queries (`querySelector`/`querySelectorAll` selectors containing `.`).
- **Class-hook categories (distinct tokens per folder):**
  - **`__`** BEM element: class token containing `__` (e.g. `ct-card__head`,
    `dcf-chat-message__text`, `genui-social__avatar`, `harness-ai-page__title`).
  - **`--`** BEM modifier: class token containing `--` (e.g. `pe-btn--primary`,
    `dcf-chat-message--user`, `genui-map__item--selected`). CSS custom properties (`--dcf-*`) are
    not class tokens and are excluded.
  - **state** (`is-*` / `has-*`): e.g. `is-active`, `is-pass`, `is-fail`, `is-warn`, `is-on`,
    `is-brand`.
  - **`ct-` / `pe-` / `dsw-` / `dsl-` / `dcfh-`**: non-`dcf` semantic prefixes (Tailwind
    padding-inline-end utilities `pe-<number>` are excluded; none occur). `dsw-`/`dsl-` class
    hooks: 0 (the four `dsw-*` folders carry `dcf-dsw-*__*` BEM hooks counted under `__`/`--`,
    and their identifiers are renamed by B11).
  - **other non-dcf CSS class selectors**: class selectors parsed from component `.scss` and
    inline `styles:` CSS blocks that do not start `dcf-` and are not already in a category above
    (block names such as `genui-node`, `harness-ai-card`, `ct`/`pe` blocks, `integrations__*`
    counted under `__`).
- **Conformance columns:** `style=` = static `style="..."` attributes in templates (0 in
  production components; the only raw match is a test fixture string in
  `genui-svg.component.spec.ts`); `[style.*]` = inline style bindings in templates; `styles:` =
  inline `styles: [...]` metadata in the component decorator; `inline tpl` = inline `template:`
  in the decorator; `theme` = sibling `theme.ts` present/missing; `dyn` = `@Dynamic()`
  present/missing per component/page class; `sel` = `ngx-decaf-*` selector present/missing;
  `BEM-only scss` = component scss whose every class selector is a non-dcf/BEM hook (no non-BEM
  `dcf-*` selector; host/at-rule boilerplate excluded), with line count; `spec-q` =
  `querySelector[All]('.x')` class-selector queries in the unit specs.
- **Test-only helper excluded from batches:** `src/ui/harness/testing/harness-ui-testing.ts` holds
  3 inline-template stub components (Kanban, code-editor, terminal stubs) with `stub-*` classes
  and a native stub button; it is a test fixture, not a product component. The standards grep
  excludes it; its stub debt is tracked in `TICKET-18-12-2026-03`.
- **Shared stylesheets (audited first, no BEM):** `src/ui/gen-ui/components/_genui-palette.scss`
  (43 lines: one `:host-context(.dcf-palette-dark)` custom-property block, zero class hooks;
  stays as shared mixin) and `src/ui/harness/theme/_tokens.scss` (282 lines: legacy scope
  selectors `.harness-ui`, `[data-harness-ui]`, `.harness-board`, `.harness-projects`,
  `.harness-project-settings`, `.harness-workspaces`, `.harness-graph` + alias custom
  properties; pre-existing debt tracked in `TICKET-18-12-2026-03`, out of scope as in `plan.md`
  Out of scope).
- **Accessibility scanner limit:** `accessibility-audit/scripts/a11y_scanner.py` scans
  `.html/.css` only; the 12 inline-template pages must first be split into `.html`
  (`templateUrl`) before the skill scan can cover them. Angular property bindings such as
  `[alt]` and `[attr.aria-label]` are reported as missing attributes by the scanner and must be
  triaged as false positives with the line evidence (rule R9).

## 2. Summary

| Area | Units | Components/pages | `__` | `--` | state | `ct-` | `pe-` | `dsw/dsl/dcfh` | other CSS hooks | `style=` | `[style.*]` | `styles:` | inline tpl | inline CSS lines | missing theme | missing `@Dynamic` | non-`ngx-decaf` sel | BEM-only scss (lines) | scss lines | spec class queries |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| harness | 44 | 50 | 1154 | 18 | 21 | 36 | 35 | 2 | 590 | 0 | 37 | 12 | 12 | 4743 | 7 | 12 | 0 | 0 (0) | 185 | 85 |
| agent | 49 | 49 | 638 | 55 | 0 | 0 | 0 | 0 | 3 | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 3 (40) | 911 | 631 |
| gen-ui | 16 | 16 | 263 | 17 | 0 | 0 | 0 | 0 | 320 | 0 | 57 | 0 | 0 | 0 | 0 | 0 | 0 | 12 (2147) | 3895 | 216 |
| slots | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 7 | 0 |
| **total** | 110 | 116 | 2055 | 90 | 21 | 36 | 35 | 2 | 913 | 0 | 101 | 12 | 12 | 4743 | 7 | 12 | 0 | 15 (2187) | 4998 | 932 |

Distinct-token occurrences (not deduplicated across folders): BEM elements 4,692; BEM modifiers
161; state classes 194; `ct-` 319; `pe-` 178; `dcfh-` 2. **Scale: 103 of 110 component folders
have at least one finding; only 7 folders are clean** (`harness/chat/harness-at-file-picker`,
`harness/workspaces/harness-workspace-approval-selector`,
`harness/workspaces/harness-workspace-chat`, `harness/workspaces/harness-workspace-inspector`,
`harness/workspaces/harness-workspace-sidebar`, `harness/workspaces/harness-workspace-topbar`,
`slots/slot-outlet`).

Non-dcf CSS class selectors per area are distinct within the area; the total 913 is the cross-area
union. The 12 inline-style pages hold 4,743 lines of CSS inside `styles:` metadata and are the
same 12 components missing `theme.ts` and `@Dynamic()`; 98 component `.scss` files total 4,998
lines, of which 15 files (2,187 lines) exist only to hold BEM/legacy rules.

## 3. Per-folder inventory

Legend: `__` BEM element hooks; `--` BEM modifier hooks; `st` state (`is-`/`has-`); `ct`/`pe`/`p3`
= `ct-` / `pe-` / `dsw-`+`dsl-`+`dcfh-`; `oth` other non-dcf CSS class selectors; `sty` static
`style=` attrs; `[st]` `[style.*]` bindings; `sm` `styles:` metadata; `it` inline `template:`;
`th` theme.ts (`ok`/`miss`); `dy` `@Dynamic` (`ok`/`miss`); `sel` component selector (`ok`/`miss`);
`bem-scss` BEM-only scss `file (lines)`; `sq` spec class-selector queries. Counts are distinct
class tokens per unit.

### harness (44 units)

| Folder | comps | `__` | `--` | st | ct | pe | p3 | oth | sty | [st] | sm | it | th | dy | sel | bem-scss | sq |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- | ---: |
| `harness/board/harness-board-page` | 1 | 52 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | ok | ok | ok | - | 2 |
| `harness/chat/harness-at-file-picker` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/chat/harness-decisions` | 1 | 25 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/chat/harness-plan-table` | 1 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/chat/harness-rewind-confirm` | 1 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `harness/chat/session-activities` | 1 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `harness/command-palette` | 1 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/evals` | 4 | 64 | 9 | 10 | 0 | 35 | 0 | 181 | 0 | 4 | 4 | 4 | miss | miss | ok | - | 1 |
| `harness/graph/graph-canvas` | 1 | 47 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/graph/run-graph-mini` | 1 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/integrations` | 1 | 54 | 0 | 3 | 0 | 0 | 0 | 58 | 0 | 0 | 1 | 1 | miss | miss | ok | - | 1 |
| `harness/memory/harness-memory-skills` | 1 | 41 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/projects/harness-project-settings` | 1 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/projects/harness-projects-page` | 1 | 96 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/projects/harness-scoped-credentials` | 1 | 24 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/projects/harness-scoped-integrations` | 1 | 25 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/projects/harness-workspace-picker` | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/providers` | 1 | 42 | 0 | 0 | 0 | 0 | 0 | 58 | 0 | 1 | 1 | 1 | miss | miss | ok | - | 15 |
| `harness/providers/harness-provider-manager` | 1 | 37 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/recovery/harness-recoverable-group` | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/recovery/harness-recovery-card` | 1 | 24 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/runners` | 1 | 33 | 3 | 0 | 0 | 0 | 0 | 58 | 0 | 0 | 1 | 1 | miss | miss | ok | - | 22 |
| `harness/shell/harness-breadcrumb` | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/shell/harness-rail` | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/shell/harness-shell` | 1 | 10 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 6 |
| `harness/studio` | 2 | 120 | 0 | 0 | 0 | 0 | 0 | 117 | 0 | 13 | 2 | 2 | miss | miss | ok | - | 4 |
| `harness/studio/harness-agent-editor` | 1 | 31 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/studio/harness-agent-library` | 1 | 29 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/studio/harness-agent-test-bench` | 1 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/usage` | 2 | 43 | 2 | 4 | 36 | 0 | 0 | 97 | 0 | 7 | 2 | 2 | miss | miss | ok | - | 13 |
| `harness/workflow/harness-block-inspector` | 1 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workflow/harness-block-palette` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workflow/harness-workflow-canvas` | 1 | 86 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces` | 1 | 52 | 0 | 10 | 0 | 0 | 0 | 61 | 0 | 3 | 1 | 1 | miss | miss | ok | - | 3 |
| `harness/workspaces/harness-file-preview` | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 11 |
| `harness/workspaces/harness-workspace-approval-selector` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspace-chat` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspace-files-tab` | 1 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspace-inspector` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspace-sessions-list` | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspace-sidebar` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspace-topbar` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspaces-list` | 2 | 27 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `harness/workspaces/harness-workspaces-page` | 1 | 66 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 1 |

### agent (49 units)

| Folder | comps | `__` | `--` | st | ct | pe | p3 | oth | sty | [st] | sm | it | th | dy | sel | bem-scss | sq |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- | ---: |
| `agent/components/agent-chat` | 1 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 66 |
| `agent/components/chat-agent-step` | 1 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 6 |
| `agent/components/chat-approval` | 1 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 7 |
| `agent/components/chat-artifact` | 1 | 13 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 6 |
| `agent/components/chat-artifact-console` | 1 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | ok | ok | ok | - | 10 |
| `agent/components/chat-artifact-diff` | 1 | 28 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 15 |
| `agent/components/chat-artifact-document` | 1 | 25 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 16 |
| `agent/components/chat-artifact-editor` | 1 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 11 |
| `agent/components/chat-artifact-skeleton` | 1 | 11 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | ok | ok | ok | chat-artifact-skeleton.component.scss (9L) | 10 |
| `agent/components/chat-artifact-toolbar` | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |
| `agent/components/chat-artifact-version-footer` | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `agent/components/chat-attachment-input` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `agent/components/chat-attachment-part` | 1 | 8 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 7 |
| `agent/components/chat-attachment-preview` | 1 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 16 |
| `agent/components/chat-code-block` | 1 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 15 |
| `agent/components/chat-composer` | 1 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 8 |
| `agent/components/chat-conversation` | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 15 |
| `agent/components/chat-greeting` | 1 | 8 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 26 |
| `agent/components/chat-header` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 14 |
| `agent/components/chat-history` | 1 | 18 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 33 |
| `agent/components/chat-history-item` | 1 | 17 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | chat-history-item.component.scss (11L) | 20 |
| `agent/components/chat-icon` | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 5 |
| `agent/components/chat-knowledge-base-selector` | 1 | 40 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 30 |
| `agent/components/chat-message` | 1 | 23 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 38 |
| `agent/components/chat-message-actions` | 1 | 9 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 7 |
| `agent/components/chat-message-editor` | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 5 |
| `agent/components/chat-model-selector` | 1 | 22 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 4 |
| `agent/components/chat-nested-agent` | 1 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 20 |
| `agent/components/chat-notification` | 1 | 8 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 14 |
| `agent/components/chat-progress` | 1 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | ok | ok | ok | - | 20 |
| `agent/components/chat-reasoning` | 1 | 6 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 17 |
| `agent/components/chat-reference-text` | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 5 |
| `agent/components/chat-skill-row` | 1 | 12 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 14 |
| `agent/components/chat-slash-commands` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `agent/components/chat-structured-object` | 1 | 25 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | ok | ok | ok | - | 17 |
| `agent/components/chat-suggested-actions` | 1 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `agent/components/chat-suggestion-dialog` | 1 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 7 |
| `agent/components/chat-telemetry` | 1 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 31 |
| `agent/components/chat-thinking-message` | 1 | 5 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | ok | ok | ok | chat-thinking-message.component.scss (20L) | 8 |
| `agent/components/chat-tool` | 1 | 14 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 14 |
| `agent/components/chat-tool-orders` | 1 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 5 |
| `agent/components/chat-tool-tracker` | 1 | 18 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | ok | ok | ok | - | 16 |
| `agent/components/chat-tool-weather` | 1 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 5 |
| `agent/components/chat-visibility-selector` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 3 |
| `agent/components/chat-workflow-status` | 1 | 18 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 7 |
| `agent/components/dsw-composer-shell` | 1 | 12 | 1 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 10 |
| `agent/components/dsw-session-header` | 1 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 5 |
| `agent/components/dsw-settings-drawer` | 1 | 7 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 1 |
| `agent/components/dsw-sidebar` | 1 | 20 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 10 |

### gen-ui (16 units)

| Folder | comps | `__` | `--` | st | ct | pe | p3 | oth | sty | [st] | sm | it | th | dy | sel | bem-scss | sq |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- | ---: |
| `gen-ui/components/genui-action-provenance` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | ok | ok | ok | genui-action-provenance.component.scss (58L) | 7 |
| `gen-ui/components/genui-block` | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 1 | 0 | 0 | ok | ok | ok | genui-block.component.scss (70L) | 27 |
| `gen-ui/components/genui-diagram` | 1 | 8 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 14 |
| `gen-ui/components/genui-echart` | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 1 | 0 | 0 | ok | ok | ok | genui-echart.component.scss (14L) | 8 |
| `gen-ui/components/genui-fence` | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | ok | ok | ok | genui-fence.component.scss (28L) | 11 |
| `gen-ui/components/genui-gantt` | 1 | 65 | 0 | 0 | 0 | 0 | 0 | 66 | 0 | 5 | 0 | 0 | ok | ok | ok | genui-gantt.component.scss (1133L) | 35 |
| `gen-ui/components/genui-map` | 1 | 12 | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | 0 | 0 | ok | ok | ok | genui-map.component.scss (187L) | 27 |
| `gen-ui/components/genui-mermaid` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | ok | ok | ok | genui-mermaid.component.scss (36L) | 2 |
| `gen-ui/components/genui-node` | 1 | 93 | 15 | 0 | 0 | 0 | 0 | 143 | 0 | 18 | 0 | 0 | ok | ok | ok | - | 18 |
| `gen-ui/components/genui-panel-dock` | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | ok | ok | ok | genui-panel-dock.component.scss (44L) | 11 |
| `gen-ui/components/genui-plot` | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 3 | 0 | 0 | ok | ok | ok | - | 5 |
| `gen-ui/components/genui-scene3d` | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | ok | ok | ok | genui-scene3d.component.scss (43L) | 3 |
| `gen-ui/components/genui-schedule` | 1 | 20 | 0 | 0 | 0 | 0 | 0 | 21 | 0 | 12 | 0 | 0 | ok | ok | ok | genui-schedule.component.scss (461L) | 10 |
| `gen-ui/components/genui-social-post` | 1 | 36 | 2 | 0 | 0 | 0 | 0 | 39 | 0 | 14 | 0 | 0 | ok | ok | ok | - | 26 |
| `gen-ui/components/genui-svg` | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 2 | 0 | 0 | ok | ok | ok | genui-svg.component.scss (44L) | 3 |
| `gen-ui/components/genui-visual` | 1 | 4 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 1 | 0 | 0 | ok | ok | ok | genui-visual.component.scss (29L) | 9 |

### slots (1 units)

| Folder | comps | `__` | `--` | st | ct | pe | p3 | oth | sty | [st] | sm | it | th | dy | sel | bem-scss | sq |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- | ---: |
| `slots/slot-outlet` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | ok | ok | ok | - | 0 |

## 4. Findings detail

### 4.1 The 12 inline-style / inline-template pages (`styles:` metadata, missing `theme.ts`, missing `@Dynamic()`)

All 12 are in the 7 folders missing `theme.ts`; each has an inline `template:` and a
`styles: [...]` block. Selector is already `ngx-decaf-harness-*`; `@Dynamic()` is absent in all 12.

| Unit | Page file | inline CSS lines | `[style.*]` | BEM `__`/`--` | state | ct/pe | other CSS | spec class queries | Batch |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |
| `harness/evals` | `harness-eval-results.page.ts` | 1306 | 4 | 64/9 | 10 | 0/35 | 181 | 1 | B5 |
| `harness/evals` | `harness-eval-run.page.ts` | 1306 | 4 | 64/9 | 10 | 0/35 | 181 | 1 | B5 |
| `harness/evals` | `harness-evals.page.ts` | 1306 | 4 | 64/9 | 10 | 0/35 | 181 | 1 | B5 |
| `harness/evals` | `harness-prompt-eval.page.ts` | 1306 | 4 | 64/9 | 10 | 0/35 | 181 | 1 | B5 |
| `harness/integrations` | `harness-integrations.page.ts` | 489 | 0 | 54/0 | 3 | 0/0 | 58 | 1 | B3 |
| `harness/providers` | `harness-providers.page.ts` | 471 | 1 | 42/0 | 0 | 0/0 | 58 | 15 | B3 |
| `harness/runners` | `harness-runners.page.ts` | 471 | 0 | 33/3 | 0 | 0/0 | 58 | 22 | B3 |
| `harness/studio` | `harness-agent-hierarchy.page.ts` | 888 | 13 | 120/0 | 0 | 0/0 | 117 | 4 | B4 |
| `harness/studio` | `harness-agentic-run.page.ts` | 888 | 13 | 120/0 | 0 | 0/0 | 117 | 4 | B4 |
| `harness/usage` | `harness-cost-attribution.page.ts` | 723 | 7 | 43/2 | 4 | 36/0 | 97 | 13 | B3 |
| `harness/usage` | `harness-usage.page.ts` | 723 | 7 | 43/2 | 4 | 36/0 | 97 | 13 | B3 |
| `harness/workspaces` | `harness-workspace-session.page.ts` | 395 | 3 | 52/0 | 10 | 0/0 | 61 | 3 | B1 |

The 7 folders with missing `theme.ts` are `harness/evals` (4 pages), `harness/integrations` (1),
`harness/providers` (1), `harness/runners` (1), `harness/studio` (2), `harness/usage` (2),
`harness/workspaces` (1, the `harness-workspace-session.page.ts` directly in the folder).

### 4.2 BEM-only scss files (15 files, 2,187 lines)

Every class selector in these files is a BEM/legacy non-dcf hook; no non-BEM `dcf-*` selector
exists. Largest: `genui-gantt.component.scss` (1,133 lines), `genui-node.component.scss` (1,111
lines), `genui-schedule.component.scss` (461 lines), `genui-social-post.component.scss` (445
lines), `genui-map.component.scss` (187 lines).

| Unit | File | Lines |
| --- | --- | ---: |
| `agent/components/chat-artifact-skeleton` | `chat-artifact-skeleton.component.scss` | 9 |
| `agent/components/chat-history-item` | `chat-history-item.component.scss` | 11 |
| `agent/components/chat-thinking-message` | `chat-thinking-message.component.scss` | 20 |
| `gen-ui/components/genui-action-provenance` | `genui-action-provenance.component.scss` | 58 |
| `gen-ui/components/genui-block` | `genui-block.component.scss` | 70 |
| `gen-ui/components/genui-echart` | `genui-echart.component.scss` | 14 |
| `gen-ui/components/genui-fence` | `genui-fence.component.scss` | 28 |
| `gen-ui/components/genui-gantt` | `genui-gantt.component.scss` | 1133 |
| `gen-ui/components/genui-map` | `genui-map.component.scss` | 187 |
| `gen-ui/components/genui-mermaid` | `genui-mermaid.component.scss` | 36 |
| `gen-ui/components/genui-panel-dock` | `genui-panel-dock.component.scss` | 44 |
| `gen-ui/components/genui-scene3d` | `genui-scene3d.component.scss` | 43 |
| `gen-ui/components/genui-schedule` | `genui-schedule.component.scss` | 461 |
| `gen-ui/components/genui-svg` | `genui-svg.component.scss` | 44 |
| `gen-ui/components/genui-visual` | `genui-visual.component.scss` | 29 |
### 4.3 Non-dcf / other semantic class selectors and hooks

- `other non-dcf CSS class selectors` (913 distinct): harness 590 (12 inline-style page blocks:
  `ct-*` 36, `pe-*` 35, `integrations__*`, `harness-ai-*`, `rs-dist__*`, `er-*`,
  `harness-hierarchy*`, `harness-workspace-session*`, `harness-agentic*`, plus
  `dcfh-workspaces-list__grid`), agent 3 (`chat-composer`, `chat-composer__action--send`,
  `chat-composer__input` in `dsw-composer-shell.component.scss`), gen-ui 320 (`genui-*`
  blocks/elements in 16 scss files).
- `dcfh-` class hooks (2): `dcfh-sessions-list` (`harness-workspace-sessions-list/theme.ts`),
  `dcfh-workspaces-list` and `dcfh-workspaces-list__grid` (`harness-workspaces-list/theme.ts` +
  scss). `dsw-`/`dsl-` class hooks: 0; the `dsw-*` identifiers inside the four agent shell
  folders are renamed by B11.
- `is-*`/`has-*` state classes (21 distinct, 194 occurrences, 4 folders): `harness/evals`
  (`is-active`, `is-pass`, `is-fail`, `is-warn`, `is-brand`, `is-mono`, ...),
  `harness/integrations` (`is-on`, `is-mono`, ...), `harness/usage` (`is-active`, ...),
  `harness/workspaces` (`is-active`, ...).
- Top harness BEM hooks include `harness-ai-page__count/header/heading/subtitle/title` (3
  folders), `integrations__*` (54 tokens), `ct-card__*`/`ct-tile`/`ct-*` (36 tokens in
  `harness/usage`), `pe-*` (35 tokens in `harness/evals`), `dcf-harness-*__*` in every harness
  component theme map, `dcf-chat-*__*` / `dcf-agent-*__*` in 48 agent folders, and `genui-*__*`
  in 15 gen-ui folders.
- Component selectors: 0 non-`ngx-decaf-*` selectors across the 116 components/pages. The only
  non-`ngx-decaf` selector in the four trees is the attribute-marker directive selector
  `[dswComposerAccessory], [dswComposerDock], [dswComposerTools], [dswComposerFooter]` in
  `dsw-composer-shell/dsw-composer-slot.directive.ts`, renamed by B11 (attribute directive, not
  an element component).

### 4.4 Spec class-selector queries (932)

932 `querySelector`/`querySelectorAll` class selectors (`.<class>`) across specs: agent 631 (362
distinct BEM/legacy hook refs), gen-ui 216 (71 distinct), harness 85 (53 distinct). Examples:
`querySelector('.dcf-dsw-composer-shell__permissions--active')`,
`querySelector('.dcf-chat-history__list')`, `querySelector('.ct-card__head')`,
`querySelector('.pe-tile__v')`, `querySelector('.is-active')`. Conversion rule R8 moves them to
role/`data-testid`/`data-*`/`aria-*`; existing `data-testid` counts must not drop.

## 5. Conversion rules (S3)

**R1 — unit ownership.** One component unit (folder) belongs to exactly one batch; all edits for
that unit (template, `theme.ts`, `component.ts`, `.scss`, spec, inline styles/templates split)
happen in that batch and commit. Batches touch disjoint units and can run in parallel after S1;
no file is edited in two batches.

**R2 — decaf component contract.** Every component/page folder has `theme.ts`; every
component/page class has `@Dynamic()` above `@Component` and an `ngx-decaf-*` element selector;
templates stay in `templateUrl` (`.html`) and styles in `styleUrl` (`.scss`); remove inline
`template:` and `styles:` metadata, static `style=` attributes, static `[style.*]` bindings and
host class/attribute bindings (bind in the `.html`). The 12 pages split their inline template into
a sibling `.html` and their inline CSS into a folder `theme.ts` (utilities) plus a minimal sibling
`.scss` only for irreducible rules; add `@Dynamic()` to each page (import from
`@decaf-ts/for-angular`), keep the existing selector and all inputs/outputs/behaviour/i18n
keys/`data-testid`s.

**R3 — theme maps and utilities.** Visual rules live as Tailwind utilities in the component
`theme.ts` class map or directly in the template. Every colour utility comes from the palette
tokens with its `dark:` counterpart in the same class string; never a hex/rgb/oklch literal; dark
mode is `.dcf-palette-dark` only, never `prefers-color-scheme`. A class map key is a slot name
(`root`, `header`, ...), not a CSS class name. Drop dead BEM hooks from theme strings while
converting (a hook with no CSS rule and no consumer/test is deleted, not renamed). A
project-authored class may remain only as a non-BEM stable `dcf-*` selector still required by an
existing consumer/test or by an irreducible scss rule; new components add none.

**R4 — BEM element/modifier.** For each `block__element` and `block--modifier` hook, move the
declarations of its CSS rule (inline `styles:` or scss) into utilities in `theme.ts`/template;
replace modifier classes with theme-map entries selected by state/data (`theme.buttonPrimary`,
`theme.messageUser`, or `data-*`/`aria-*` variants); then remove the token from template,
`theme.ts`, scss and specs. Do not rename `block__element` to `dcf-block__element`: `__` and `--`
are banned in class hooks; only non-BEM `dcf-*` hooks (no `__`/`--`) are permitted, and only per
R3/R7.

**R5 — state classes.** Remove every `is-*`/`has-*` class. Bind semantic attributes in the
template (`aria-current="page"`, `aria-selected`, `aria-expanded`, `aria-pressed`,
`aria-disabled`, `aria-invalid`) or `data-state="..."`/`data-gate="pass|warn|fail"`; choose the
utility string from a `theme.ts` state map keyed by the same value or Tailwind
`data-[state=...]` variants; specs assert the role/attribute/data value. Disabled stays native
`disabled` or `aria-disabled="true"` + removed tabindex, never a colour-only class.

**R6 — non-dcf prefixes and other semantic hooks.** Remove `ct-*`, `pe-*`, `dsw-*`, `dsl-*`,
`dcfh-*` and other block classes (`genui-*`, `integrations__*`, `harness-ai-*`, `chat-composer`,
`harness-hierarchy`, ...) from class attributes and selectors. Convert each page/component
stylesheet block into utilities in the unit `theme.ts` (multiple components in one folder share
`theme.ts` with distinct slot names) or directly in the template; move repeated layout to
`ngx-decaf-*` library components or wrapper utilities. The four dsw shells are converted in B11
together with the rename, so after B11 they carry no `dcf-dsw-*` BEM hooks and only non-BEM
`dcf-agent-*` hooks where an scss rule remains.

**R7 — minimal scss exception.** A rule stays in the component `.scss` (via `styleUrl`) only when
utilities cannot express it: `@keyframes`, pseudo-elements (`::before`/`::after`),
third-party/library inner DOM (`ion-*`, `.cdk-*`, `::ng-deep`), SVG/canvas/chart internals, or
`:host-context(.dcf-palette-dark)` custom-property values. Keep it minimal under a single
non-BEM `dcf-*` hook (a new hook only for this irreducible rule; no `__`/`--`, no non-dcf
prefix) or `:host`/attribute selector, with a comment directly above the block stating why
utilities cannot express it. Otherwise the component `.scss` stays `:host { display: block; ... }`
geometry only. `_genui-palette.scss` stays the shared dark palette mixin; `_tokens.scss` is out of
scope (ticket).

**R8 — specs.** In the unit spec, replace every CSS class-selector query on a BEM/legacy hook
with a role query, `data-testid`, or a semantic data/aria attribute; add `data-testid` in the
template where a selector needs a stable hook (keep existing `data-testid`s and their counts).
State assertions use `aria-*`/`data-*`/`classList` only for non-BEM `dcf-*` hooks or theme-map
values if unavoidable; never weaken a test claim.

**R9 — accessibility rules (S4).** While converting each template, satisfy WCAG 2.2 AA:
accessible name on every interactive control (icon-only -> translated `aria-label` + visible
tooltip; decorative `<ngx-decaf-icon>`/`<svg>` `aria-hidden="true"`); labels for every
input/select/textarea, error text tied with `aria-describedby` and `aria-invalid="true"`; native
semantics first, complete role pattern if a role is used; `tabindex` never > 0; Escape closes
dialogs/overlays and returns focus; focus always visible (never remove outline without a visible
`focus-visible:` replacement); image `alt` meaningful or empty; heading order and table `<th>`;
`prefers-reduced-motion` respected; no hover-only action; target >= 24x24 CSS px
(`.dcf-touch-target` / `.dcf-touch-target-hit` where the visual size is smaller); text/icon
contrast >= 4.5:1 in light and dark. Run the global `accessibility-audit` skill
(`a11y_scanner.py` + `contrast_checker.py`), booster `fixing-accessibility` and booster
`baseline-ui` over every batch; triage scanner false positives (`[alt]`, `[attr.aria-label]`,
...) with file:line and reason; fix every real Critical/Serious violation before closing the
batch; use `fixing-motion-performance` when motion/transition classes change; `improve-ui` is
strictly read-only audit reference (never edits product source).

**R10 — batch close.** One commit per batch; `ng build --configuration development` exit 0 with
0 errors; sibling specs updated in the same commit; BEFORE/AFTER screenshots per changed screen at
wide and 390 px, light and dark, under `evidence/screens/<batch-id>/` and listed in `REPORT.md`;
`REPORT.md` `## Accessibility audit` row per batch with skill commands and zero unresolved real
Critical/Serious violations; final repo-wide grep in section 7 clean.

## 6. Final batch map (folder-disjoint; merges with B1-B11)

Order: **S1 first** (shared token layer); then the shared-styles audit (above; no edits); then
batches in ascending number. **Shared styles/shell first:** B1 (`harness-shell`, rail, breadcrumb
+ shared shell layout) runs first among harness batches; B9/B10 (gen-ui heavy scss) and B15
(chat message/history) are the largest gen-ui/agent units. B11 runs after S1 and the
precondition check; all other batches are folder-disjoint and parallel-safe after S1. Existing
native-element batches B1-B10 absorb the S3 conversion for every unit they already touch (one
edit pass per folder; the element swap and the BEM/utility conversion happen in the same batch
commit). B7 drops the four `dsw-*` units, which move into B11: B11 performs the rename, the
standards conversion and the element swap for the four shells in one pass. B12-B18 are the 7
standards-only batches for the 46 folders that were not in B1-B10.

| Batch | Units (folders under `src/ui/`) | Source / merge |
| --- | --- | --- |
| **B1** | `harness/chat/harness-decisions` · `harness/chat/harness-rewind-confirm` · `harness/chat/session-activities` · `harness/command-palette` · `harness/shell/harness-breadcrumb` · `harness/shell/harness-rail` · `harness/shell/harness-shell` · `harness/workspaces` · `harness/workspaces/harness-file-preview` · `harness/workspaces/harness-workspace-files-tab` | ELEMENTS.md B1 + standards for these folders; shared shell first |
| **B2** | `harness/projects/harness-project-settings` · `harness/projects/harness-projects-page` · `harness/projects/harness-scoped-credentials` · `harness/projects/harness-scoped-integrations` · `harness/projects/harness-workspace-picker` · `harness/workspaces/harness-workspace-sessions-list` · `harness/workspaces/harness-workspaces-page` | ELEMENTS.md B2 + standards |
| **B3** | `harness/chat/harness-plan-table` · `harness/integrations` · `harness/providers` · `harness/providers/harness-provider-manager` · `harness/recovery/harness-recoverable-group` · `harness/recovery/harness-recovery-card` · `harness/runners` · `harness/usage` | ELEMENTS.md B3 + standards (providers/integrations/runners/usage pages) |
| **B4** | `harness/studio` · `harness/studio/harness-agent-editor` · `harness/studio/harness-agent-library` · `harness/studio/harness-agent-test-bench` | ELEMENTS.md B4 + standards (studio pages + 3 subcomponents) |
| **B5** | `harness/evals` | ELEMENTS.md B5 + standards (4 evals pages, 1,306 inline CSS lines) |
| **B6** | `harness/board/harness-board-page` · `harness/graph/graph-canvas` · `harness/workflow/harness-block-inspector` · `harness/workflow/harness-block-palette` · `harness/workflow/harness-workflow-canvas` | ELEMENTS.md B6 + standards (highest-risk editors) |
| **B7** | `agent/components/chat-composer` · `agent/components/chat-knowledge-base-selector` · `agent/components/chat-message-actions` · `agent/components/chat-model-selector` · `agent/components/chat-skill-row` · `agent/components/chat-slash-commands` · `agent/components/chat-visibility-selector` | ELEMENTS.md B7 minus the four dsw shells + standards |
| **B8** | `agent/components/chat-artifact` · `agent/components/chat-artifact-document` · `agent/components/chat-artifact-editor` · `agent/components/chat-attachment-part` · `agent/components/chat-attachment-preview` · `agent/components/chat-tool-orders` | ELEMENTS.md B8 + standards (agent images) |
| **B9** | `gen-ui/components/genui-node` | ELEMENTS.md B9 + standards (genui-node, 1,111 scss lines) |
| **B10** | `gen-ui/components/genui-gantt` · `gen-ui/components/genui-map` · `gen-ui/components/genui-schedule` · `gen-ui/components/genui-social-post` | ELEMENTS.md B10 + standards (genui-gantt 1,133 + genui-schedule 461 scss lines) |
| **B11** | `agent/components/dsw-composer-shell` · `agent/components/dsw-session-header` · `agent/components/dsw-settings-drawer` · `agent/components/dsw-sidebar` | DSW-RENAME.md + standards + element swaps for the four dsw shells; after S1 |
| **B12** | `harness/graph/run-graph-mini` · `harness/memory/harness-memory-skills` · `harness/workspaces/harness-workspaces-list` | standards-only: harness leftovers |
| **B13** | `agent/components/agent-chat` · `agent/components/chat-agent-step` · `agent/components/chat-approval` · `agent/components/chat-artifact-console` · `agent/components/chat-artifact-diff` · `agent/components/chat-artifact-skeleton` · `agent/components/chat-artifact-toolbar` · `agent/components/chat-artifact-version-footer` | standards-only: agent batch 1 |
| **B14** | `agent/components/chat-attachment-input` · `agent/components/chat-code-block` · `agent/components/chat-conversation` · `agent/components/chat-greeting` · `agent/components/chat-header` · `agent/components/chat-history` · `agent/components/chat-history-item` · `agent/components/chat-icon` | standards-only: agent batch 2 |
| **B15** | `agent/components/chat-message` · `agent/components/chat-message-editor` · `agent/components/chat-nested-agent` · `agent/components/chat-notification` · `agent/components/chat-progress` · `agent/components/chat-reasoning` · `agent/components/chat-reference-text` · `agent/components/chat-structured-object` | standards-only: agent batch 3 (chat-message etc.) |
| **B16** | `agent/components/chat-suggested-actions` · `agent/components/chat-suggestion-dialog` · `agent/components/chat-telemetry` · `agent/components/chat-thinking-message` · `agent/components/chat-tool` · `agent/components/chat-tool-tracker` · `agent/components/chat-tool-weather` · `agent/components/chat-workflow-status` | standards-only: agent batch 4 |
| **B17** | `gen-ui/components/genui-action-provenance` · `gen-ui/components/genui-block` · `gen-ui/components/genui-diagram` · `gen-ui/components/genui-panel-dock` · `gen-ui/components/genui-plot` · `gen-ui/components/genui-visual` | standards-only: gen-ui batch 1 |
| **B18** | `gen-ui/components/genui-echart` · `gen-ui/components/genui-fence` · `gen-ui/components/genui-mermaid` · `gen-ui/components/genui-scene3d` · `gen-ui/components/genui-svg` | standards-only: gen-ui batch 2 |

Clean units (no batch; pass the final grep unchanged): `harness/chat/harness-at-file-picker`,
`harness/workspaces/harness-workspace-approval-selector`,
`harness/workspaces/harness-workspace-chat`, `harness/workspaces/harness-workspace-inspector`,
`harness/workspaces/harness-workspace-sidebar`, `harness/workspaces/harness-workspace-topbar`,
`slots/slot-outlet`.

Every unit with at least one finding appears in exactly one batch (verified: 18 batches, 103
units, 0 duplicates, 0 missing); this unit-level batch map is the machine-checkable source for
C41.

## 7. Greppable checks (per batch and final)

Run inside each batch unit folder(s) after conversion; the final run covers all
`src/ui/{harness,agent,gen-ui,slots}` component units (exclude
`src/ui/harness/testing/harness-ui-testing.ts`, `*.md`, `*.json`, and shared
`harness/theme/_tokens.scss`).

```bash
# 1. BEM class hooks (__ element, -- modifier) in class strings, scss selectors, theme maps and specs
rg -n --pcre2 '(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+' <batch-folders> -g "!*.md" -g "!*.json"
# 2. state class hooks
rg -n --pcre2 '(?<![\w-])(?:is|has)-[\w-]+' <batch-folders> -g "*.html" -g "*.scss" -g "*.ts"
# 3. non-dcf class prefixes
rg -n --pcre2 '(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+' <batch-folders> -g "*.html" -g "*.scss" -g "*.ts"
# 4. inline styles / templates in component code
rg -n --pcre2 '\b(styles|template)\s*:' <batch-folders> -g "*.ts" -g "!*.spec.ts"
rg -n --pcre2 '(?<![\w-])style\s*=' <batch-folders> -g "*.html"
rg -n '\[style\.' <batch-folders> -g "*.html"
# 5. component selectors must be ngx-decaf-* (attribute directives exempt)
rg -n -P "selector:\s*['\"](?!ngx-decaf-)" <batch-folders> -g "*.component.ts" -g "*.page.ts"
# 6. every component folder has theme.ts
for d in <batch-folders>; do test -f "$d/theme.ts" || echo "missing theme.ts: $d"; done
```

Every grep must return zero matches in class-hook contexts (inspect any non-class hit such as a
comment and remove it; CSS custom properties `--dcf-*` are excluded by the pattern 1). Plus:
touched `README.md`/component docs updated; `ng build --configuration development` exit 0 with 0
errors; every touched spec updated and green where the environment allows; BEFORE/AFTER
screenshots under `evidence/screens/<batch-id>/`; `REPORT.md` `## Accessibility audit` row for the
batch with zero unresolved real Critical/Serious scanner/contrast violations. Final head:
`python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py src/ui --format json`
with real Critical/Serious fixed and Angular-binding false positives triaged in `REPORT.md`;
contrast pairs from `contrast_checker.py` confirmed >= 4.5:1 in light and dark.
