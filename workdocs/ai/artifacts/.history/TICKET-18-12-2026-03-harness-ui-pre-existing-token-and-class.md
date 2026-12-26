---
author: claude-code/deepseek-v4.1-flash-2
session: 486ded8c-ed17-4085-b2b0-cfb84fa619c5
date: 2026-12-18
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Harness UI: pre-existing token and class-name debt (outside the token spec)

## Context

Found while planning the `harness-ui-tokens-and-elements` spec
(`workdocs/ai/specs/.history/harness-ui-tokens-and-elements/`, base commit `11ac144` after
`f8b6c20`, 2026-12-18). The spec maps the user-suggestion tokens into
`src/ui/harness/styles/variables.css`, fixes native elements, converts the 110 component folders
to the decaf standards (S3, `evidence/STANDARDS.md`) and runs the accessibility audit (S4); the
items below are the remaining pre-existing problems the spec neither creates nor fixes
(recorded in `evidence/TOKEN-MAP.md`, `evidence/TOKENS-TODAY.md` and `evidence/STANDARDS.md`; the
owner's analysis is
`workdocs/ai/analysys/ANALYSIS-18-12-2026-css-variables-after-dcfh-rename.md`).

## What is missing / broken

1. **12 dangling `--dcf-alias-*` tokens** referenced in TS page themes with no declaration in any
   stylesheet: `--dcf-alias-danger-border`, `--dcf-alias-danger-soft`,
   `--dcf-alias-danger-text`, `--dcf-alias-state-accent`, `--dcf-alias-state-focus`,
   `--dcf-alias-success-border`, `--dcf-alias-success-soft`, `--dcf-alias-surface-muted`,
   `--dcf-alias-surface-sunken`, `--dcf-alias-warning-border`,
   `--dcf-alias-warning-soft`, `--dcf-alias-warning-text`
   (`src/ui/harness/runners/harness-runners.page.ts`, `providers/harness-providers.page.ts`,
   `evals/harness-evals.page.ts`, `usage/harness-cost-attribution.page.ts`,
   `studio/harness-agentic-run.page.ts`). They resolve to their inline fallbacks only.
2. **Undeclared component-scoped host variables**: the 109 `--dcf-*` names not declared in our
   CSS (58 `--dcf-alias-*`, 35 `--dcf-g-*`, 11 `--dcf-static-*`, 2 `--dcf-elevation-*`,
   2 `--dcf-focus-ring-*`, `--dcf-specific-sidebar-fill`) referenced by `src/ui/agent/**`,
   `src/ui/gen-ui/**` SCSS and `src/ui/harness/theme/_tokens.scss`; plus
   `--dcf-harness-shell-topbar-height` (`harness-shell/theme.ts`), the dead local `--anchor`
   (`genui-gantt.component.scss`) and the unused `--dcf-elevation-stroke-color`
   (`dsw-composer-shell.component.scss`).
3. **`src/ui/harness/theme/_tokens.scss` drifts from `variables.css`**: the mirror still points at
   the host `--dcf-alias-*` chain; the spec maps `variables.css` only, so harness SCSS importing
   `_tokens.scss` keeps system-colour fallbacks until both are reconciled.
4. **Class and legacy-name prefix rules** (`AGENTS.md`: classes/selectors use `dcf-`, never
   `dsw-`): 29 `dcfh-*` class names in `harness-workspaces-list/theme.ts` and
   `harness-workspace-sessions-list/theme.ts`; legacy `dcf-dsw-*`, `ngx-decaf-dsw-*` selectors,
   `dsw-settings-drawer-in` keyframe, `--ds-plugin-*` / `--dsh-*` aliases, `--ds-ease-in-out`,
   `--ds-transition-duration-slow`. The four `dsw-*` agent shells under
   `src/ui/agent/components/` and their `ngx-decaf-dsw-*`/`DcfDsw*`/`dcf-dsw-*`/`agent.dsw.*`
   identifiers are moved to `ngx-decaf-agent-*` by batch B11 of the
   `harness-ui-tokens-and-elements` spec (`evidence/DSW-RENAME.md`); only the remaining `dsw`
   debt outside those four folders (plugin `--dsw-alias-*` themes/skills, stale
   `INVENTORY.md`/`README.md` paths, e2e prose comments) stays here. The BEM/semantic class
   hooks (`__`/`--`, `is-`/`has-`, `ct-`/`pe-`/`dcfh-`/`dsw-`/`dsl-`) and the two `dcfh-*`
   hooks inside component folders are removed by S3 across batches B1–B18
   (`evidence/STANDARDS.md`); the legacy scope selectors in `harness/theme/_tokens.scss`
   (`.harness-ui`, `[data-harness-ui]`, `.harness-board`, `.harness-projects`,
   `.harness-project-settings`, `.harness-workspaces`, `.harness-graph`) and the test-only
   stub components in `harness/testing/harness-ui-testing.ts` stay here.
5. **Docs drift**: `src/ui/harness/styles/INVENTORY.md` has three duplicate unresolved rows,
   misses `--anchor`/`--dcf-harness-shell-topbar-height`, still lists the four radius tokens now
   resolved by `tokens.css`, and does not cover the 491 user-suggestion tokens; `README.md` and
   `TOKENS.md` need to reflect the wired layout once the spec lands.

Nothing in the token spec depends on these beyond the mapped aliases; the blocked outcome is
consistent theming of the `src/ui/agent` and `src/ui/gen-ui` surfaces and rule compliance of the
`dcf-` prefix.

## Suggested fix / starting point

Start from the owner analysis section 5 (ordered proposal): (1) settle the `_tokens.scss` ↔
`variables.css` source of truth (one generated/copied alias layer, mapped to the `--dcf-*` US
tokens); (2) resolve the 12 dangling aliases to existing `--dcf-alias-*`/`--dcf-color-*` tokens or
declare them in `_tokens.scss` and `variables.css`; (3) regenerate `INVENTORY.md` and update the
docs; (4) remove dead/local mismatches; (5) normalize class/selector/legacy names. Grep checks:
`rg -n -- '(dcfh-|dsw-|dsl-g-|--ds-)' src/ui src/frontend/src`, plus a CSS-parse unresolved-set
check against `nodes`/`postcss`.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the
same change that completes it; in a team-mode session the orchestrator's closing commit does it,
after the reviewer approves.**

## Checked again (2026-12-22)

Item 1 is partly done: a search of the sources finds 6 `--dcf-alias-*` names used without a declaration, down from 12.
The other items were not checked again.
