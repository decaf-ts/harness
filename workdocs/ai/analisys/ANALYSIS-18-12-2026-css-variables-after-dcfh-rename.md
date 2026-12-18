# Analysis — harness CSS variables after the `dcfh` rename

**Date:** 2026-12-18
**Repository:** `/home/demerson/development/pdm/harness`, branch `refactoring`, current HEAD `2b67368` (base moved from `9615a9c` during this analysis when commit `2b67368` added `harness-tokens.css` + `TOKENS.md`; both are included below). 64 owner-modified files in the working tree read as-is.
**Scope:** production `.ts/.html/.scss/.css` under `src/ui/{harness,agent,slots,gen-ui}` and `src/frontend/src` (644 files, specs excluded); library read from `/home/demerson/development/pdm/decaf/for-angular/src` (read-only). Read-only analysis; this file is the only artifact created.
**Decision flagged for review:** included commit `2b67368` (`harness-tokens.css` + `TOKENS.md` committed during this run) in all current-tree counts vs evaluating only the `9615a9c` snapshot — the task says read the working tree as it is now, and these files change the inventory.

## Summary

- **Inventory (custom properties):** 415 distinct names referenced via `var()`; 902 declared in our sources; **1029 distinct names referenced or declared** (288 in both). Partition: **329 declared in `harness-variables.css`** (174 custom theme tokens + 155 Tailwind utility-derived tokens), **573 declared only elsewhere in our own sources** (491 in `harness-tokens.css` + 82 component/local), **0 declared only by for-angular**, **127 undeclared anywhere**. Before commit `2b67368` the same scan was 643 files / 311 refs / 411 decls / 541 used / 130 undeclared.
- **Rename consistency:** 0 literal `--dsw-*` / `--dsl-g-*` custom props remain in production sources. 218 distinct `--dcfh-*` names are referenced (115 pre-existing UI + 103 internal to `harness-tokens.css`); 109 are declared in our sources (491-token file plus 2 sidebar tokens), 109 remain unresolved (4 old `--dcfh-radius-*` refs are now supplied by `harness-tokens.css`). No mismatched old/new spelling was found in custom properties. 29 `dcfh-*` class names violate the `dcf-` prefix rule; legacy `dcf-dsw-*`, `ngx-decaf-dsw-*`, `dsw-settings-drawer-in`, `--ds-*` and `--dsh-*` names remain.
- **Stale artifacts:** `harness-variables.css` and `INVENTORY.md` are consistent with each other (329 declarations = 329 resolved rows; values match after whitespace normalization) and with `theme/_tokens.scss`, but no longer match their cited for-angular origin (43 values + 2 sidebar tokens renamed; for-angular still uses `--dsw-*`). `INVENTORY.md` is now also stale versus `harness-tokens.css`: 132 unresolved rows / 129 unique (3 collisions), `--dcfh-elevation-stroke-color` extra, 2 missing, and the 4 radius rows now resolved by `harness-tokens.css` (`INVENTORY.md:470-473`) are still listed unresolved. `README.md` duplicates a token family and documents the old library-copy rule; `styles/README.md` ignores the two new sibling files.
- **Top 3 problems:** (1) 109 `--dcfh-*` + 12 `--dcf-alias-*` + 2 `--ds-*` + 1 `--decaf-font-mono` + 1 `--ao-window-zoom` refs are undeclared in the repo; `harness-tokens.css` adds a second `--dcfh-*` vocabulary with 0 declaration-name overlap with `harness-variables.css` and only resolves 4 radius refs. (2) 45 stylesheet entries claim for-angular origin while no longer copying for-angular's values. (3) `INVENTORY.md` is inaccurate/duplicated and class/legacy naming breaks `AGENTS.md`.
- **Validation:** `postcss.parse` succeeds for both CSS files: `harness-variables.css` 329 unique declarations (354 blocks incl. repeats), 193 `var()` refs / 93 distinct, 39 unresolved internal refs all listed in `INVENTORY.md`; `harness-tokens.css` 491 unique tokens (572 declarations incl. 81 dark overrides), 235 refs / 106 distinct, only `--ao-window-zoom` unresolved (documented external Electron runtime var in `TOKENS.md:526`).

## 1. Inventory on the current working tree

| Metric | Count | Notes |
|---|---:|---|
| Files scanned | 644 | `.ts/.html/.scss/.css`, specs excluded |
| Custom props referenced via `var()` | 415 | includes style bindings, local variables and `harness-tokens.css` internal chains |
| Custom props declared in our sources | 902 | 329 unique in `harness-variables.css`; 491 in `harness-tokens.css`; 82 other own; 288 also referenced |
| Distinct custom props referenced or declared | **1029** | 415 + 902 - 288 |
| Declared in `harness-variables.css` | **329** | 174 custom + 155 utility-derived tokens |
| Declared only elsewhere in our own sources | **573** | 491 new design tokens + 82 component/local/style-binding vars |
| Declared only by for-angular | **0** | every used for-angular token also appears in our CSS or own sources |
| Undeclared anywhere | **127** | 109 `--dcfh-*`, 12 `--dcf-alias-*`, 2 `--ds-*`, 1 `--decaf-font-mono`, 1 `--dcf-harness-shell-topbar-height`, 1 `--anchor`, 1 `--ao-window-zoom` |

Undeclared `--dcfh-*` (109): `--dcfh-alias-*` 58, `--dcfh-g-*` 35, `--dcfh-static-*` 11, `--dcfh-elevation-*` 2, `--dcfh-focus-ring-*` 2, `--dcfh-specific-sidebar-fill` 1. `--dcfh-radius-{lg,md,panel,sm}` are now declared by `harness-tokens.css:268-275`. Other undeclared refs: the 12 `--dcf-alias-*` (section 4), `--ds-transition-duration-slow` / `--ds-ease-in-out` (`src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss:27-28`, `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss:25`), `--decaf-font-mono` (`src/ui/gen-ui/components/genui-node/genui-node.component.scss:118`), `--dcf-harness-shell-topbar-height` (`src/ui/harness/shell/harness-shell/theme.ts:77`), dead local `--anchor` (`src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss:954`), and `--ao-window-zoom` (`harness-tokens.css:513`, external by design).

The new `harness-tokens.css` (commit `2b67368`) has 491 unique `--dcfh-*` declarations, 572 declaration blocks (81 `.dcf-palette-dark` overrides), no exact declaration-name overlap with `harness-variables.css`; its 105 internal `--dcfh-*` refs all resolve, and it resolves the 4 previous radius refs. Its vocabulary (`--dcfh-background`, `--dcfh-color-bg-primary`, `--dcfh-size-sidebar-default` 240px) differs from the unresolved host vocabulary in `harness-variables.css`/components (`--dcfh-alias-bg-base`, `--dcfh-specific-sidebar-fill`, `--dcfh-sidebar-width` 260px).

## 2. Rename consistency

**`dcfh` custom properties.** No old `--dsw-*` / `--dsl-g-*` custom property remains in production sources. Declared in our code: 491 names in `harness-tokens.css`; `--dcfh-sidebar-width`/`--dcfh-sidebar-rail-width` in `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss:2-3` (used `:15,:29`; also `harness-variables.css:735-736`); and `--dcfh-elevation-stroke-color` (`src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss:58`), declared but never referenced (dead). The 109 unresolved names are host-contract tokens; 4 radius names were resolved by `harness-tokens.css`.

**`dcfh` classes/selectors.** 29 distinct `dcfh-*` class names exist: 28 in `src/ui/harness/workspaces/harness-workspaces-list/theme.ts:70-103` (`dcfh-workspaces-list` and 27 `__*` variants) and 1 in `src/ui/harness/workspaces/harness-workspace-sessions-list/theme.ts:137` (`dcfh-sessions-list`). Only `.dcfh-workspaces-list__grid` has an SCSS rule (`harness-workspaces-list.component.scss:19,27,33`); the other 28 are hooks styled by Tailwind utilities, not spelling mismatches. Keyframes match: `dcfh-fade-in/out/rise` at `src/frontend/src/global.scss:191,200,211` vs `animate-[dcfh-fade-*]` at `src/frontend/src/app/components/main/main.theme.ts:21-24`, `src/ui/harness/chat/harness-at-file-picker/theme.ts:74-76`, `harness-workspaces-list/theme.ts:84`.

**Rule check (`AGENTS.md`: class/selector prefix is `dcf-`, never `dsw-`).** The 29 `dcfh-*` class names do not start with `dcf-` — naming violation. Legacy `dcf-dsw-*` classes begin with `dcf-` but retain the old `dsw-` segment; `ngx-decaf-dsw-*` selectors are not `dcf-`-prefixed. `--ds-*` names below conflict with the owner's `dcfh` target.

**Legacy leftovers (`dsw-`, `dsl-g-`, `--ds-`):**

| Kind | Locations |
|---|---|
| `--dsw-*` / `--dsl-g-*` custom props | 0 in production sources; for-angular read-only source still defines/uses `--dsw-*` and `--dsl-g-*` |
| `dsw-` composer shell | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.ts:24,39`; `theme.ts:8`; `.html:3,7,15,20,22,27,43,47,48,60,68`; `.scss:6-170` |
| `dsw-` session header | `src/ui/agent/components/dsw-session-header/dsw-session-header.component.ts:23,38`; `theme.ts:8`; `.html:2,6,7,8,12,18-21,25,28,34,39`; `.scss:6-128` |
| `dsw-` settings drawer | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.ts:27,45`; `theme.ts:8`; `.html:4,12,17,18,24,35,38,45`; `.scss:5-123`; keyframe `dsw-settings-drawer-in` at `.scss:27,41` |
| `dsw-` sidebar | `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.ts:32,47,94`; `theme.ts:8`; `.html:3,8-122`; `.scss:10-248`; selector also in `harness-variables.css:732,734` |
| `dsw-` files/exports/docs | `src/ui/agent/components/dsw-*` files and `src/ui/agent/index.ts:120-128`; READMEs `src/ui/agent/README.md:200`, `dsw-composer-shell/README.md:5,12,23,32,80,89`, `dsw-session-header/README.md:5,12,21,27`, `dsw-settings-drawer/README.md:5,13,21,27,71` |
| `--ds-` transitions | `dsw-settings-drawer.component.scss:27-28` (`--ds-transition-duration-slow`, `--ds-ease-in-out`); `dsw-sidebar.component.scss:25` (both) |
| `--ds-plugin-*` aliases | `src/ui/harness/theme/_tokens.scss:180-184`; `harness-variables.css:626-630`; `INVENTORY.md:325-329`; `styles/README.md:38` |
| `--ds-*` prose | `harness-variables.css:444`; `dsw-composer-shell/README.md:80`; `dsw-settings-drawer/README.md:71` |
| `--dsh-*` (non-dcfh) | `theme/_tokens.scss:173-178`; `harness-variables.css:619-624` (6 aliases) |

## 3. Stale artifacts (`git diff -- src/ui/harness/styles`)

- **`harness-variables.css`:** 329 unique declarations unchanged; 45 semantic edits from the rename: 43 values rewritten `--dsw-*` → `--dcfh-*` (`harness-variables.css:454-599,664-723`) and 2 declaration names renamed (`:735-736`, `--dcfh-sidebar-*`). No literal old `--dsw-` / `--dsl-g-` remains. Still non-`dcfh`: 6 `--dsh-*` (`:619-624`), 5 `--ds-plugin-*` (`:626-630`), selector `ngx-decaf-dsw-sidebar` (`:734`). The 43 aliases now name host tokens for-angular does not declare; its `src/harness-ui/theme/_tokens.scss` still declares `--dcf-alias-*` with `--dsw-*`, and its `dsw-sidebar.component.scss` still declares `--dsw-sidebar-width/rail`.
- **`INVENTORY.md`:** 329 resolved rows match the 329 CSS names; values match `harness-variables.css` after whitespace normalization; the 139 shared declarations with `theme/_tokens.scss` are identical. 45 rows were renamed identically (value rows 203-294, sidebar rows 336-337) but their origin column still cites for-angular files whose actual names/values are old `--dsw-*` / `--dsw-sidebar-*`. Unresolved: 132 rows / 129 unique — duplicate collisions `--dcfh-alias-state-error-primary` (`:363`, `:454`), `--dcfh-alias-state-success-primary` (`:364`, `:458`), `--dcfh-alias-state-warn-primary` (`:365`, `:460`); extra `--dcfh-elevation-stroke-color` (`:467`, declared in `dsw-composer-shell.component.scss:58`); missing `--anchor` and `--dcf-harness-shell-topbar-height`; still lists `--dcfh-radius-{lg,md,panel,sm}` (`:470-473`) now declared in `harness-tokens.css:268-275`; 12 `--dcf-alias-*` rows (`:345-356`) still dangling; none of the 491 new tokens or 103 internal refs are inventoried.
- **`README.md`:** line 14 lists `--dcfh-*` twice; line 40 still says "dsw sidebar component tokens"; line 38 keeps `--dcf-alias-*`, `--dsh-*`, `--ds-plugin-*`; lines 49-53 require copying exact library names/values and "never rename", contradicted by the 45 renamed entries; it never mentions `harness-tokens.css`/`TOKENS.md`.
- **New files (`2b67368`):** `harness-tokens.css` parses cleanly and `TOKENS.md` documents 491 tokens / 81 dark overrides / 0 declaration-name overlap with `harness-variables.css`; it does not resolve the 109 `--dcfh-alias/g/static/elevation/focus` refs or the 12 `--dcf-alias-*`.
- **Verdict:** the three original style files are consistent with each other and with `theme/_tokens.scss`/sidebar SCSS, but not with for-angular source; `INVENTORY.md`/`README.md` are stale versus the current code and the new token files.

## 4. The 12 dangling `--dcf-alias-*` tokens

None are declared now, none were renamed, none are declared in for-angular's `_tokens.scss` or in `harness-tokens.css`. All remain `var(--dcf-alias-X, fallback)` references:

| Token | Usages (`file:line`) | Suggested for-angular source (existing alias/token) |
|---|---|---|
| `--dcf-alias-danger-border` | `runners.page.ts:590,683,735`; `providers.page.ts:1107` | derive from `--dcf-alias-state-danger` / `--dcf-color-danger` (mix with transparent) |
| `--dcf-alias-danger-soft` | `runners.page.ts:591,737`; `providers.page.ts:1108` | `--dcf-alias-state-danger-soft` |
| `--dcf-alias-danger-text` | `runners.page.ts:646` | `--dcf-alias-state-danger` (`--dcf-color-danger-text` already maps to it) |
| `--dcf-alias-state-accent` | `evals.page.ts:334` | `--dcf-alias-brand-accent` (or `--dcf-alias-state-info`) |
| `--dcf-alias-state-focus` | `cost-attribution.page.ts:767` | `--dcf-alias-border-focus` (or `--dcf-alias-brand-accent`) |
| `--dcf-alias-success-border` | `runners.page.ts:582`; `providers.page.ts:1103` | derive from `--dcf-alias-state-success` / `--dcf-alias-state-success-soft` |
| `--dcf-alias-success-soft` | `providers.page.ts:1104`; `runners.page.ts:583` | `--dcf-alias-state-success-soft` |
| `--dcf-alias-surface-muted` | `agentic-run.page.ts:451,516,571,607` | `--dcf-alias-surface-layer-2` or `--dcf-alias-surface-interactive-hover` |
| `--dcf-alias-surface-sunken` | `providers.page.ts:766` | `--dcf-alias-surface-canvas` / `--dcf-alias-bg-app` |
| `--dcf-alias-warning-border` | `runners.page.ts:586` | derive from `--dcf-alias-state-warning` / `--dcf-alias-state-warning-soft` |
| `--dcf-alias-warning-soft` | `runners.page.ts:587` | `--dcf-alias-state-warning-soft` |
| `--dcf-alias-warning-text` | `runners.page.ts:649` | `--dcf-alias-state-warning` or `--dcf-alias-state-warning-strong` |

## 5. Risks and ordered proposal (not applied)

**Risks.** (a) Two `--dcfh-*` vocabularies now coexist (`harness-tokens.css` 491 tokens vs the host chain in `harness-variables.css`/components); 109 `--dcfh-*` refs, 12 `--dcf-alias-*`, 2 `--ds-*`, `--decaf-font-mono` and `--ao-window-zoom` still have no local declaration, so runtime falls back to Canvas/system colors or an external Electron var. (b) For-angular still uses `--dsw-*`/`--dsl-g-*`; 43 renamed stylesheet values and 2 sidebar tokens no longer copy it. (c) `INVENTORY.md` duplicates/misses entries and ignores the new token layer; `dcfh-*` classes break the `dcf-` prefix rule.

1. **Settle the two-layer token contract first.** Decide how the 491 `harness-tokens.css` tokens map to the 109 unresolved host refs and to for-angular's `--dcf-alias-*` aliases (bridge/mapping or declare the missing host names); decide whether `harness-variables.css` copies for-angular's exact `--dsw-*` values or keeps the `dcfh` fork. Files: `harness-tokens.css`, `harness-variables.css`, `theme/_tokens.scss`, `TOKENS.md`, `README.md`. Check: script compares every custom prop referenced elsewhere against declarations in the two CSS files; grep `--dcfh-|--dsw-|--dsl-g-|--ds-`; postcss parse.
2. **Fix the 12 dangling aliases.** Map each to existing `--dcf-alias-*` / `--dcf-color-*` tokens or declare the missing aliases in `theme/_tokens.scss` and copy them into `harness-variables.css`. Files: `providers.page.ts`, `runners.page.ts`, `evals.page.ts`, `usage/harness-cost-attribution.page.ts`, `studio/harness-agentic-run.page.ts`, `theme/_tokens.scss`, `harness-variables.css`. Check: grep returns 0 hits for the 12 names; postcss + unresolved-set diff empty.
3. **Regenerate inventory and docs.** Dedupe the three collided rows, add `--anchor`, `--dcf-harness-shell-topbar-height` and `--ao-window-zoom` (or document them as external), remove the four radius rows now resolved by `harness-tokens.css`, mark `--dcfh-elevation-stroke-color` dead, include the 491 new tokens / 103 internal refs, fix `README.md` line 14 and source/rule text, and mention/link `harness-tokens.css`/`TOKENS.md` in `styles/README.md`. Files: `INVENTORY.md`, `README.md`. Check: inventory counts match the scan (644 files / 415 refs / 1029 used); both CSS files parse; the 39 internal unresolved refs in `harness-variables.css` are listed, and `--ao-window-zoom` stays documented as external in `TOKENS.md`.
4. **Clean dead/local mismatches.** Remove or consume `--dcfh-elevation-stroke-color` (`dsw-composer-shell.component.scss:58`); fix dead `--anchor` (`genui-gantt.component.scss:954`) and provide fallback/contract for `--dcf-harness-shell-topbar-height` (`harness-shell/theme.ts:77`). Files: those three SCSS/TS files (plus CSS if declarations move). Check: grep has no orphan refs; affected component specs.
5. **Normalize class/selector/legacy names.** Rename the 29 `dcfh-*` classes to the `dcf-` prefix (or amend `AGENTS.md` if `dcfh-` is intended for classes), then decide treatment of `dcf-dsw-*`, `ngx-decaf-dsw-*`, `dsw-settings-drawer-in`, `--ds-plugin-*`, `--ds-ease-in-out`, `--ds-transition-duration-slow`, `--dsh-*`, and `dsw-*` file/export names. Files: workspaces theme/SCSS, four `dsw-*` component folders, `_tokens.scss`, `harness-variables.css`, READMEs. Check: `rg -n -- '(dsw-|dsl-g-|--ds-)' src/ui src/frontend/src`; class-prefix grep; affected Angular specs.
