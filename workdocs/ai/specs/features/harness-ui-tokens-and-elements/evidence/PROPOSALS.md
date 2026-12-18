# Harness UI tokens: fix proposals

Three options for mapping the agent-orchestrator tokens onto the for-angular namespace and loading them in the app. No option is selected here.

## Preconditions (apply to all three)

- The owner commits the uncommitted `src/ui/harness/styles/variables.css` (renamed from `harness-variables.css`) before any proposal starts.
- `tokens.css` is renamed `--dcfh-` -> `--dcf-` by the owner so its names share the for-angular namespace; same-name declarations override for-angular values only if loaded after the library sheets.
- The 9 same-name tokens after the rename are the automatic override surface: colour danger/success/warning, radius sm/md, z-overlay, plus library globals `--dcf-color-text-primary`, `--dcf-font-family-base`, `--dcf-font-weight-medium`. The rest of the agent-orchestrator palette must be mapped onto the for-angular names that components read.
- `variables.css` currently references 16 undeclared host tokens (`--dcfh-alias-*`, `--dcfh-specific-sidebar-fill`; after the rename these read `--dcf-*`) and its 329 declarations include for-angular copies. Both are mapping inputs, not token sources.
- Runtime override facts from TOKENS-TODAY hold for every proposal: later `:root` and `.dcf-palette-dark` rules win over Tailwind-emitted and Sass-emitted custom properties; only Tailwind `@theme inline` literals without a leading `var()` (for example `--animate-slide-top`) cannot be overridden at runtime.

## Shared design forks

| Fork | Option A | Option B |
| --- | --- | --- |
| (a) Override value form in `variables.css` | Literal agent-orchestrator values copied from `tokens.css` into the mapped for-angular names. No indirection; `variables.css` works without `tokens.css`; every override is duplicated and can drift. | References to the renamed `--dcf-*` tokens from `tokens.css` (`var(--dcf-...)`). One declaration per value in `tokens.css`; requires `tokens.css` earlier in the cascade and mapping names to exist there. |
| (b) App import point and order | Two new entries in `src/frontend/angular.json` `styles`, appended after `main.no-core.scss`, `ionic.scss` and `src/theme/variables.scss`: `tokens.css` then `variables.css`. Explicit cascade, but order lives in two places. | One new entry in `angular.json`, appended last, whose file imports `tokens.css` at its top and then declares overrides: either `variables.css` itself or a `@import` in `src/global.scss` / `src/tailwind.css`. One order authority; `@import` resolution must be verified in the Angular esbuild pipeline. |

Tailwind rebuild: **not required** for either fork under any proposal that overrides the emitted custom properties at runtime. A `@theme`/`@theme inline` rebuild is only needed if a value must change inside a utility that does not read a custom property (`--animate-slide-top`) or if the agent-orchestrator palette is promoted into the Tailwind theme source itself. Overriding Tailwind `@theme` literals (`--color-primary`, `--color-gray-*`, `--text-theme-*`) works as an ordinary later `:root` rule.

## P1 — Minimal and local: append imports and copy values

Smallest change at the two points of symptom: `variables.css` carries for-angular values rather than agent-orchestrator values, and the app does not load the harness sheets.

| Field | Detail |
| --- | --- |
| Files | `src/ui/harness/styles/variables.css` (mapped override values), `src/frontend/angular.json` (`styles` array gains `tokens.css` then `variables.css`). `tokens.css` changes only by the owner's prefix rename. |
| Blast radius | Small: one CSS file plus two `styles` entries. No app style, no harness component SCSS, no library source. |
| Pros | Fewest moving parts; each file stands alone; revert is removing two entries and restoring values; No dependency of `variables.css` on `tokens.css` resolution. |
| Cons | Agent-orchestrator values are duplicated in `variables.css` (fork a option A is the natural fit); every overlapping name must be re-checked when `tokens.css` moves; cascade order is split across two `angular.json` lines; the 16 unresolved host tokens still fall back to system colours unless separately mapped. |
| Risk | Low build risk, medium drift risk: a later `tokens.css` update silently diverges from the copied overrides. Fork (a) option B would still work here because `tokens.css` is loaded first, but turns the local edit into a cross-file dependency. |
| Fork (b) fit | Two entries in `angular.json`; the single-entry `@import` variant is left to P2. Both must sit after for-angular variables and keep `tokens.css` before `variables.css` so same-name tokens win and are not overwritten by old for-angular copies. |

## P2 — At the boundary: one harness stylesheet imports the token source

Fix where the stylesheet enters the app: one harness entry file is registered in `angular.json`, it composes `tokens.css` then the mapped overrides, and overrides reference the renamed `--dcf-*` tokens instead of copying values.

| Field | Detail |
| --- | --- |
| Files | `src/ui/harness/styles/variables.css` (import `tokens.css` first, replace mapped override literals with `var(--dcf-*)` references, resolve or explicitly remap the 16 host aliases), `src/frontend/angular.json` (one appended entry, `variables.css`). `tokens.css` changes only by the owner's prefix rename. |
| Blast radius | Medium: the single entry affects both harness UI and for-angular components; the 329 declarations are read in the new cascade context but not restructured. Same-name rules in `variables.css` that use point at old for-angular values must be removed or remapped or they will override `tokens.css` on the later rule. |
| Pros | Single source of truth for values (fork a option B); one import point and one order authority (fork b option B); order stays self-documenting inside the harness sheet; app diff is one line. |
| Cons | `variables.css` stops being standalone; requires the Angular builder to honor `@import` in a global CSS file and to resolve the path outside `srcRoot`; same-name cascade needs an explicit audit because `variables.css` loaded after `tokens.css` wins for any shared name; dark rules must exist in both selectors with matching specificity. |
| Risk | Medium: a missed same-name declaration in `variables.css` silently reverts an agent-orchestrator value; an `@import` that survives unresolved in the build produces a runtime 404 or missing sheet. Verify the built `styles.css` ordering before calling it done. |
| Fork (a) fit | References into `tokens.css` are the primary shape; literal copies remain compatible if the single-entry order is kept. |
| Fork (b) fit | Single entry in `angular.json` whose top imports `tokens.css`; the variant that puts the `@import` in `src/global.scss` or `src/tailwind.css` is equivalent only if that file is already last in the cascade (`global.scss` is not last today, `tailwind.css` is first) — wrong placement breaks the override even though the build succeeds. Tailwind `@theme` rebuild unnecessary except for baked inline literals. |

## P3 — Structural: layered token composition with an enforced mapping

Remove the class of failure (duplicated for-angular declarations, hand-maintained overlap, undeclared aliases, order guesses) by making the harness stylesheet a declared composition: for-angular token layer, then `tokens.css`, then a small harness override/alias layer, with a validation check tying the mapping to `tokens.css`.

| Field | Detail |
| --- | --- |
| Files | `src/ui/harness/styles/variables.css` (drop for-angular default copies, keep only overrides and harness aliases), `src/ui/harness/styles/tokens.css` (owner rename only), a mapping/validation test under `tests/unit/` plus the mapping manifest or docs (`TOKENS.md`, `INVENTORY.md`, `README.md`), optionally harness package export metadata, and `src/frontend/angular.json` (single entry, or entry through the one app stylesheet that owns order). |
| Blast radius | Largest: every harness UI surface and the harness stylesheet contract; docs and package export; no for-angular library edits (read-only) and no component templates. |
| Pros | One declaration per token; for-angular value changes flow through automatically; same-name override policy and all aliases checked mechanically; removes the copy-drift class rather than the current instance; documentable mapping in `TOKENS.md`/`INVENTORY.md`. |
| Cons | More work and more files; `variables.css` now depends on a for-angular asset or Sass partial being importable, which is a library path/version coupling; if for-angular's global sheet is imported twice its font/scrollbar rules duplicate; standalone carriers of the harness CSS must supply the for-angular base layer. |
| Risk | Higher structural risk, lowest long-term drift risk: must verify which for-angular entry is token-only versus global (`main.no-core.scss` carries globals and is already registered in `angular.json`), and whether the harness sheet can be consumed outside Angular after composition. Roll-out should be paired with a built-CSS assertion of declaration order for light and dark selectors. |
| Fork (a) fit | References to `tokens.css` become the rule; literal duplication is rejected by the validation check. |
| Fork (b) fit | One entry registered from one place (app stylesheet or single `angular.json` entry), with order fixed in the composed layer instead of the app config. A Tailwind `@theme` rebuild is still not required for runtime overrides; only if the structural option promotes the palette into `tailwind.theme.css`-style theme declarations to make utilities emit the agent-orchestrator values at compile time, which also fixes inline literals but couples the harness to the Tailwind compile. |

## Owner correction (2026-12-18) — supersedes the entry/registration fork

After these proposals the owner corrected the layering verbatim: "posso apenas importar em
harness e importar de harness em frontend". The design now in `plan.md` supersedes the
entry/registration fork above and the P2-vs-P1 argument that rested on it:
`src/ui/harness/styles/variables.css` is the ONE harness entry; it imports the two for-angular
sheets angular.json registers today (`main.no-core.scss`, `theme/overrides/ionic.scss`) with
`@import url(...)` first, then `@import "./tokens.css";`, then the mapped overrides;
`src/frontend/angular.json` registers only the harness entry in place of those two for-angular
entries. The value-form fork (a) was then closed by the owner's naming decision: `var(--dcf-harness -
nome que tenha logica, baseado nos nomes do for angular)` — `tokens.css` holds the values under
`--dcf-harness-<role-name>` names derived from the for-angular vocabulary and `variables.css`
overrides each for-angular variable with `var(--dcf-harness-<slug>)` (TOKEN-MAP Rules N1–N5).
P3's structural notes on mechanical validation survive as the Jest checks in `checks.md`.
