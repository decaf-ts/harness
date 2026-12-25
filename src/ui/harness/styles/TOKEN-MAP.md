# Token map — for-angular names -> `--dcf-harness-*` tokens -> user-suggestion values

Base `11ac144` (owner commit: the `--dcfh-` -> `--dcf-` prefix rename of `tokens.css` is landed;
491 `--dcf-*` declarations, 81 dark overrides; `variables.css` is tracked; earlier scan at
`f8b6c20` + owner working tree). Inputs: `src/ui/harness/styles/tokens.css`
(user-suggestion catalogue, 491 declarations currently prefixed `--dcf-`, zero `--dcf-harness-`
before S1), `src/ui/harness/styles/variables.css` (tracked at `11ac144`), for-angular source
read-only (`src/assets/theme/variables.scss`,
`src/tailwind.theme.css`, `src/harness-ui/theme/_tokens.scss`).

## Owner decision (verbatim) and the single naming rule

Owner decision closing the references-vs-literals question and fixing the token names:

> "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular)"

**Rule N1 — harness name from the for-angular name.** Every harness-owned value lives in
`tokens.css` under `--dcf-harness-<slug>`, where `<slug>` is the for-angular variable name
`variables.css` overrides, with its leading `--` removed and a leading `dcf-` removed when
present: `--dcf-<slug>` -> `--dcf-harness-<slug>`. One harness token per mapped for-angular
variable. Families:

- palette and scales: `--color-primary` -> `--dcf-harness-color-primary`,
  `--color-primary-shade` -> `--dcf-harness-color-primary-shade`, `--color-success` ->
  `--dcf-harness-color-success`; raw Tailwind steps (`--color-gray-*`, `--color-red-*`, ...) are
  not mapped and stay for-angular (Table C);
- semantic tokens: `--dcf-content-background` -> `--dcf-harness-content-background`,
  `--dcf-card-background` -> `--dcf-harness-card-background`, `--dcf-foreground` ->
  `--dcf-harness-fg`, `--dcf-color-primary` -> `--dcf-harness-color-primary`,
  `--dcf-default-dynamic-font` -> `--dcf-harness-default-dynamic-font`, gen-ui `--decaf-*`
  (`--decaf-surface-color` -> `--dcf-harness-decaf-surface-color`);
- semantic aliases: `--dcf-alias-surface-canvas` -> `--dcf-harness-alias-surface-canvas`,
  `--dcf-alias-text-primary` -> `--dcf-harness-alias-text-primary`,
  `--dcf-alias-code-bg` -> `--dcf-harness-alias-code-bg`,
  `--dcf-alias-border-focus` -> `--dcf-harness-alias-border-focus`;
- radius: `--radius-md` -> `--dcf-harness-radius-md`, `--dcf-radius-sm` ->
  `--dcf-harness-radius-sm`, `--dcf-alias-radius-md` -> `--dcf-harness-alias-radius-md`;
- spacing: `--spacing` -> `--dcf-harness-spacing`, `--dcf-padding` ->
  `--dcf-harness-padding`, `--dcf-alias-space-1` -> `--dcf-harness-alias-space-1`;
- typography: `--font-mono` -> `--dcf-harness-font-mono`,
  `--font-weight-medium` -> `--dcf-harness-font-weight-medium`, `--leading-normal` ->
  `--dcf-harness-leading-normal`, `--tracking-wide` -> `--dcf-harness-tracking-wide`;
- shadow: `--shadow-theme-sm` -> `--dcf-harness-shadow-theme-sm`,
  `--shadow-theme-xs` -> `--dcf-harness-shadow-theme-xs`;
- motion: `--ease-out` -> `--dcf-harness-ease-out`.

**Rule N2 — user-suggestion tokens with no for-angular role.** They become new
`--dcf-harness-*` tokens named by the same prefix rule, keeping the role name from the
user-suggestion catalogue (they have no for-angular vocabulary): `--dcf-code-keyword` ->
`--dcf-harness-code-keyword`, `--dcf-color-brand-primary` ->
`--dcf-harness-color-brand-primary`. They are listed in Table B as
`new harness token` and are not referenced by `variables.css`.

**Rule N3 — one value source, light and dark.** `tokens.css` holds the resolved
user-suggestion value of each harness token: the light value on `:root`; when the dark value
differs, the dark value on `.dcf-palette-dark` (chain values in the old `--dcf-*` file are
resolved by this table so the new file has no `var(--dcf-*)` chains). Formula tokens
(`--dcf-harness-alias-code-diff-added/-deleted`) keep their
`color-mix` expression over the harness tokens they name.

**Rule N4 — variables.css overrides by for-angular name.** The single harness entry
`src/ui/harness/styles/variables.css` keeps the for-angular name as the consumer-facing name:
every mapped for-angular variable is declared in every block where it appeared as
`--<for-angular-name>: var(--dcf-harness-<slug>);`. Unchanged variables (Table C) stay as-is.

**Rule N5 — tokens renamed in slice S1.** The implementer rewrites `tokens.css` from the
current `--dcf-*` names (491 declarations; owner prefix rename `--dcfh-` -> `--dcf-` committed at
`11ac144`) to the `--dcf-harness-*` names in Table A and Table B (deterministic: one row per
name, values already resolved), producing 551 distinct `--dcf-harness-*` declarations (Table A:
125 rows -> 118 distinct harness names, 11 formula tokens; Table B: 434 rows; the two share
`--dcf-harness-font-mono`), and maps every mapped declaration in `variables.css` to
`var(--dcf-harness-<slug>)`, as part of slice S1 (owner answer "3 entra logo"). Precondition:
verify at the start that commit `11ac144` is in history, `src/ui/harness/styles` is clean,
`variables.css` is tracked, `tokens.css` has 491 `--dcf-*`, zero `--dcfh-`, zero `--dcf-harness-`.

## How the map is applied (owner's corrected single-entry layering)

- **Layering**: `src/ui/harness/styles/variables.css` is the ONE harness entry registered in
  `src/frontend/angular.json` in place of the two for-angular entries (`main.no-core.scss` and
  `theme/overrides/ionic.scss`); it starts with
  `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`,
  `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`,
  `@import "./tokens.css";`, then holds the overrides `--for-angular: var(--dcf-harness-<slug>)`.
  The for-angular sheets load first, then `tokens.css` (the only value catalogue, all names
  `--dcf-harness-*`), then the overrides; `src/global.scss` and `src/theme/variables.scss` stay
  after the harness entry. Exact `styles` before/after and verified import mechanics:
  `workdocs/ai/specs/features/.history/harness-ui-tokens-and-elements/evidence/TOKENS-TODAY.md` §2.1.
- **No same-name collision anymore**: `tokens.css` declares only `--dcf-harness-*` names, so no
  for-angular name is owned or clobbered by it; `variables.css` explicitly overrides each mapped
  for-angular variable with its `var(--dcf-harness-*)`. The owner edits the look by editing the
  `--dcf-harness-*` values in `tokens.css`.
- **Font shadowing**: `variables.css` maps `--dcf-default-dynamic-font` to
  `var(--dcf-harness-default-dynamic-font)` (user-suggestion stack), but the app's
  `src/frontend/src/theme/variables.scss` loads after the harness entry and still declares
  `--dcf-default-dynamic-font: "Montserrat"...`, so in the app Montserrat remains the
  `html, body, *` font (flagged in `REPORT.md`).
- **Unchanged variables** (Table C) keep their for-angular values; they have no harness token.

## Table A — for-angular variables mapped to harness tokens (51 rows; 44 distinct harness names, 1 formula)

Table A and Table B share one harness name (`--dcf-harness-font-mono`), so the distinct
`--dcf-harness-*` declarations after S1 are 118 + 434 - 1 = **551**.

Columns: `current-name` (current `--dcf-*` token in `tokens.css` before the S1 rename) | `dcf-harness-name`
(new name in `tokens.css`) | for-angular variable it feeds | light | dark | user-suggestion source.

| current-name | dcf-harness-name | for-angular variable it feeds | light | dark | user-suggestion source |
| --------- | ---------------- | ----------------------------- | ----- | ---- | ---------------------- |

| `--dcf-color-danger` | `--dcf-harness-color-danger` | `--color-danger` | `#9d0006` | `#fb4934` | `--dcf-color-danger` tokens.css:138 |
| `--dcf-color-status-working` | `--dcf-harness-color-info` | `--color-info` | `#2563eb` | `#60a5fa` | `--dcf-color-status-working` tokens.css:177, 579 |
| `--dcf-primary` | `--dcf-harness-color-primary` | `--color-primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-primary` tokens.css:241, 608 |
| `--dcf-color-accent-strong` | `--dcf-harness-color-primary-shade` | `--color-primary-shade` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent-strong` tokens.css:89 |
| `--dcf-color-accent-weak` | `--dcf-harness-color-primary-tint` | `--color-primary-tint` | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent-weak` tokens.css:90, 557 |
| `--dcf-color-success` | `--dcf-harness-color-success` | `--color-success` | `#16a34a` | `#4ade80` | `--dcf-color-success` tokens.css:178 |
| `--dcf-color-danger` | `--dcf-harness-color-danger` | `--dcf-color-danger` | `#9d0006` | `#fb4934` | `--dcf-color-danger` tokens.css:138 |
| `--dcf-muted-foreground` | `--dcf-harness-color-medium` | `--dcf-color-medium` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-muted-foreground` tokens.css:237, 605 |
| `--dcf-primary` | `--dcf-harness-color-primary` | `--dcf-color-primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-primary` tokens.css:241, 608 |
| `--dcf-primary-foreground` | `--dcf-harness-color-primary-contrast` | `--dcf-color-primary-contrast` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-primary-foreground` tokens.css:242, 609 |
| `--dcf-color-accent-strong` | `--dcf-harness-color-primary-shade` | `--dcf-color-primary-shade` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent-strong` tokens.css:89 |
| `--dcf-color-accent-weak` | `--dcf-harness-color-primary-tint` | `--dcf-color-primary-tint` | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent-weak` tokens.css:90, 557 |
| `--dcf-color-status-working` | `--dcf-harness-color-secondary` | `--dcf-color-secondary` | `#2563eb` | `#60a5fa` | `--dcf-color-status-working` tokens.css:177, 579 |
| `--dcf-color-working` | `--dcf-harness-color-secondary-shade` | `--dcf-color-secondary-shade` | `#2563eb` | `#60a5fa` | `--dcf-color-working` tokens.css:226 |
| `--dcf-color-success` | `--dcf-harness-color-success` | `--dcf-color-success` | `#16a34a` | `#4ade80` | `--dcf-color-success` tokens.css:178 |
| `--dcf-color-warning` | `--dcf-harness-color-warning` | `--dcf-color-warning` | `#c2412d` | `#f06445` | `--dcf-color-warning` tokens.css:225 |
| `--dcf-card` | `--dcf-harness-card-background` | `--dcf-card-background` | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-card` tokens.css:79, 549 |
| `--dcf-background` | `--dcf-harness-content-background` | `--dcf-content-background` | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-background` tokens.css:35, 547 |
| `--dcf-color-accent-strong` | `--dcf-harness-decaf-accent-color` | `--decaf-accent-color` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent-strong` tokens.css:89 |
| `--dcf-border` | `--dcf-harness-decaf-border-color` | `--decaf-border-color` | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-border` tokens.css:40, 548 |
| `--dcf-color-status-working` | `--dcf-harness-decaf-device-switch-active` | `--decaf-device-switch-active` | `#2563eb` | `#60a5fa` | `--dcf-color-status-working` tokens.css:177, 579 |
| `--dcf-primary-foreground` | `--dcf-harness-decaf-device-switch-active-ink` | `--decaf-device-switch-active-ink` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-primary-foreground` tokens.css:242, 609 |
| `--dcf-color-interactive-hover` | `--dcf-harness-decaf-hover-color` | `--decaf-hover-color` | `color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 4%, transparent)` | `--dcf-color-interactive-hover` tokens.css:141 |
| `--dcf-muted-foreground` | `--dcf-harness-decaf-muted-color` | `--decaf-muted-color` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-muted-foreground` tokens.css:237, 605 |
| — (formula over harness tokens) | `--dcf-harness-decaf-muted-strong-color` | `--decaf-muted-strong-color` | `var(--dcf-harness-decaf-muted-color)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| `--dcf-primary-foreground` | `--dcf-harness-decaf-on-accent-color` | `--decaf-on-accent-color` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-primary-foreground` tokens.css:242, 609 |
| `--dcf-popover` | `--dcf-harness-decaf-surface-alt` | `--decaf-surface-alt` | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-popover` tokens.css:239, 606 |
| `--dcf-card` | `--dcf-harness-decaf-surface-color` | `--decaf-surface-color` | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-card` tokens.css:79, 549 |
| `--dcf-foreground` | `--dcf-harness-decaf-text-color` | `--decaf-text-color` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-foreground` tokens.css:231, 602 |
| `--dcf-color-overlay-faint` | `--dcf-harness-decaf-tint-color` | `--decaf-tint-color` | `color-mix(in oklch, oklch(0.18 0 0) 3%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 2%, transparent)` | `--dcf-color-overlay-faint` tokens.css:142, 569 |
| `--dcf-font-family-base` | `--dcf-harness-default-dynamic-font` | `--dcf-default-dynamic-font` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `--dcf-font-family-base` tokens.css:310 |
| `--dcf-space-3` | `--dcf-harness-margin-small` | `--dcf-margin-small` | `12px` | `12px` | `--dcf-space-3` tokens.css:296 |
| `--dcf-space-4` | `--dcf-harness-padding` | `--dcf-padding` | `16px` | `16px` | `--dcf-space-4` tokens.css:300 |
| `--dcf-space-3` | `--dcf-harness-padding-small` | `--dcf-padding-small` | `12px` | `12px` | `--dcf-space-3` tokens.css:296 |
| `--dcf-space-2` | `--dcf-harness-padding-xsmall` | `--dcf-padding-xsmall` | `8px` | `8px` | `--dcf-space-2` tokens.css:292 |
| `--dcf-radius-md` | `--dcf-harness-radius-md` | `--dcf-radius-md` | `calc(0.625rem * 0.8)` | `calc(0.625rem * 0.8)` | `--dcf-radius-md` tokens.css:269 |
| `--dcf-radius-sm` | `--dcf-harness-radius-sm` | `--dcf-radius-sm` | `calc(0.625rem * 0.6)` | `calc(0.625rem * 0.6)` | `--dcf-radius-sm` tokens.css:275 |
| `--dcf-ease-out` | `--dcf-harness-ease-out` | `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | `cubic-bezier(0.23, 1, 0.32, 1)` | `--dcf-ease-out` tokens.css:384 |
| `--dcf-font-family-mono` | `--dcf-harness-font-mono` | `--font-mono` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `--dcf-font-family-mono` tokens.css:311 |
| `--dcf-line-height-relaxed` | `--dcf-harness-leading-relaxed` | `--leading-relaxed` | `1.6` | `1.6` | `--dcf-line-height-relaxed` tokens.css:339 |
| `--dcf-line-height-snug` | `--dcf-harness-leading-snug` | `--leading-snug` | `1.42` | `1.42` | `--dcf-line-height-snug` tokens.css:341 |
| `--dcf-radius-md` | `--dcf-harness-radius-lg` | `--radius-lg` | `calc(0.625rem * 0.8)` | `calc(0.625rem * 0.8)` | `--dcf-radius-md` tokens.css:269 |
| `--dcf-radius-sm` | `--dcf-harness-radius-md` | `--radius-md` | `calc(0.625rem * 0.6)` | `calc(0.625rem * 0.6)` | `--dcf-radius-sm` tokens.css:275 |
| `--dcf-radius-xs` | `--dcf-harness-radius-sm` | `--radius-sm` | `calc(0.625rem * 0.4)` | `calc(0.625rem * 0.4)` | `--dcf-radius-xs` tokens.css:280 |
| `--dcf-radius-panel` | `--dcf-harness-radius-xl` | `--radius-xl` | `calc(0.625rem * 1.4)` | `calc(0.625rem * 1.4)` | `--dcf-radius-panel` tokens.css:270 |
| `--dcf-elevation-md` | `--dcf-harness-shadow-theme-sm` | `--shadow-theme-sm` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 12px 30px color-mix(in oklch, oklch(0.18 0 0) 10%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 12px 32px color-mix(in oklch, oklch(0.210 0.002 250) 50%, transparent)` | `--dcf-elevation-md` tokens.css:361, 623 |
| `--dcf-space-1` | `--dcf-harness-spacing` | `--spacing` | `4px` | `4px` | `--dcf-space-1` tokens.css:287 |
| `--dcf-tracking-wide` | `--dcf-harness-tracking-wide` | `--tracking-wide` | `0.06em` | `0.06em` | `--dcf-tracking-wide` tokens.css:348 |
| `--dcf-tracking-wide-lg` | `--dcf-harness-tracking-wider` | `--tracking-wider` | `0.09em` | `0.09em` | `--dcf-tracking-wide-lg` tokens.css:349 |
| `--dcf-tracking-wide-xl` | `--dcf-harness-tracking-widest` | `--tracking-widest` | `0.12em` | `0.12em` | `--dcf-tracking-wide-xl` tokens.css:352 |
| `--dcf-elevation-sm` | `--dcf-harness-shadow-theme-xs` | `--shadow-theme-xs` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 6%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 35%, transparent)` | `--dcf-elevation-sm` tokens.css:362, 624 |

## Table B — user-suggestion tokens with no for-angular role (new harness tokens, 95 rows)

Columns as Table A; the for-angular column is `— (new harness token)`.

| current-name | dcf-harness-name | for-angular variable it feeds | light | dark | user-suggestion source |
| --------- | ---------------- | ----------------------------- | ----- | ---- | ---------------------- |

| `--dcf-accent-weak` | `--dcf-harness-accent-weak` | — (new harness token) | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.900 0.002 250) 16%, transparent)` | `--dcf-accent-weak` tokens.css:24 |
| `—` | `--dcf-harness-alias-code-diff-added` | — (new harness token) | `color-mix(     in srgb,     var(--dcf-harness-color-status-ready) 16%,     transparent   )` | `same` | kept after 4b: the chat diff chips read it |
| `—` | `--dcf-harness-alias-code-diff-deleted` | — (new harness token) | `color-mix(     in srgb,     var(--dcf-harness-color-danger) 16%,     transparent   )` | `same` | kept after 4b: the chat diff chips read it |
| `—` | `--dcf-harness-alias-border-default` | — (new harness token) | `oklch(0 0 0 / 8%)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-border-focus` | — (new harness token) | `oklch(0.64 0 0)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-code-bg` | — (new harness token) | `oklch(0.955 0 0)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-code-text` | — (new harness token) | `oklch(0.18 0 0)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-radius-md` | — (new harness token) | `0.625rem` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-space-1` | — (new harness token) | `4px` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-space-2` | — (new harness token) | `8px` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-surface-canvas` | — (new harness token) | `oklch(0.985 0 0)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-surface-scrim` | — (new harness token) | `color-mix(     in oklch,     oklch(0.18 0 0) 45%,     transparent   )` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-text-on-danger` | — (new harness token) | `oklch(0.97 0 0)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-alias-text-primary` | — (new harness token) | `oklch(0.18 0 0)` | `same` | kept after 4b: the creator theme contract and the grey focus read it |
| `—` | `--dcf-harness-color-brand-primary` | — (new harness token) | `#9c67d2` | `#9c67d2` | the brand purple: focus outlines and the context ring; every theme replaces it |
| `—` | `--dcf-harness-color-brand-primary-shade` | — (new harness token) | `color-mix(in oklch, var(--dcf-harness-color-brand-primary) 87%, black)` | `color-mix(in oklch, var(--dcf-harness-color-brand-primary) 84%, white)` | readable `@` mention links in draft and sent message; derived from brand-primary, >=4.5 on link surfaces including the user bubble (`interactive-active` over `bg`) |
| `—` | `--dcf-harness-color-brand-secondary` | — (new harness token) | `#338ad3` | `#338ad3` | the brand blue, legible on every focus surface |
| `—` | `--dcf-harness-color-brand-tertiary` | — (new harness token) | `#2f6da4` | `#66a4de` | the readable blue for links and text |
| `—` | `--dcf-harness-color-brand-logo` | — (new harness token) | `var(--dcf-harness-color-brand-secondary)` | `var(--dcf-harness-color-brand-secondary)` | alias kept for plugins/providers (another session's files) until it renames |
| `--dcf-font-weight-medium` | `--dcf-harness-font-weight-medium` | — (new harness token) | `500` | `500` | menu.css reads the token directly since 4a |
| `--dcf-font-weight-semibold` | `--dcf-harness-font-weight-semibold` | — (new harness token) | `600` | `600` | menu.css reads the token directly since 4a |
| `--dcf-line-height-normal` | `--dcf-harness-leading-normal` | — (new harness token) | `1.5` | `1.5` | menu.css reads the token directly since 4a |
| `--dcf-bg` | `--dcf-harness-bg` | — (new harness token) | `#fafafa` | `#18191a` | `--dcf-bg` tokens.css:36 |
| `--dcf-bg-1` | `--dcf-harness-bg-1` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-bg-1` tokens.css:38 |
| `--dcf-bg-2` | `--dcf-harness-bg-2` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-bg-2` tokens.css:39 |
| `--dcf-border-1` | `--dcf-harness-border-1` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-border-1` tokens.css:41 |
| `--dcf-card-foreground` | `--dcf-harness-card-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-card-foreground` tokens.css:80, 550 |
| `--dcf-code-comment` | `--dcf-harness-code-comment` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-code-comment` tokens.css:28 |
| `--dcf-code-keyword` | `--dcf-harness-code-keyword` | — (new harness token) | `#7b5799` | `#c678dd` | `--dcf-code-keyword` tokens.css:29 |
| `--dcf-code-number` | `--dcf-harness-code-number` | — (new harness token) | `#87660f` | `#e5c34b` | `--dcf-code-number` tokens.css:30 |
| `--dcf-code-string` | `--dcf-harness-code-string` | — (new harness token) | `#2e6b3e` | `#44c97a` | `--dcf-code-string` tokens.css:31 |
| `--dcf-code-title` | `--dcf-harness-code-title` | — (new harness token) | `#3b5aa6` | `#5b9cff` | `--dcf-code-title` tokens.css:32 |
| `--dcf-code-type` | `--dcf-harness-code-type` | — (new harness token) | `#3d7a7a` | `#56b6c2` | `--dcf-code-type` tokens.css:33 |
| `--dcf-code-variable` | `--dcf-harness-code-variable` | — (new harness token) | `#a13c37` | `#f05d5e` | `--dcf-code-variable` tokens.css:34 |
| `--dcf-color-bg-elevated` | `--dcf-harness-color-bg-elevated` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-color-bg-elevated` tokens.css:97 |
| `--dcf-color-bg-secondary` | `--dcf-harness-color-bg-secondary` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-color-bg-secondary` tokens.css:105 |
| `--dcf-color-bg-settings-menu` | `--dcf-harness-color-bg-settings-menu` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-color-bg-settings-menu` tokens.css:108 |
| `--dcf-color-bg-sidebar` | `--dcf-harness-color-bg-sidebar` | — (new harness token) | `oklch(0.968 0 0)` | `oklch(0.180 0.002 250)` | `--dcf-color-bg-sidebar` tokens.css:111 |
| `--dcf-color-border` | `--dcf-harness-color-border` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border` tokens.css:117 |
| `--dcf-color-border-overlay` | `--dcf-harness-color-border-overlay` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 2%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 2%, transparent)` | `--dcf-color-border-overlay` tokens.css:121 |
| `--dcf-color-status-exited` | `--dcf-harness-color-status-exited` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-color-status-exited` tokens.css:167 |
| `--dcf-color-status-in-review` | `--dcf-harness-color-status-in-review` | — (new harness token) | `#d97706` | `#f59e0b` | `--dcf-color-status-in-review` tokens.css:169, 572 |
| `--dcf-color-status-ready` | `--dcf-harness-color-status-ready` | — (new harness token) | `#16a34a` | `#4ade80` | `--dcf-color-status-ready` tokens.css:172, 575 |
| `--dcf-color-term-black` | `--dcf-harness-color-term-black` | — (new harness token) | `#24292f` | `#1f2329` | `--dcf-color-term-black` tokens.css:180, 580 |
| `--dcf-color-term-blue` | `--dcf-harness-color-term-blue` | — (new harness token) | `#3b5aa6` | `#5b9cff` | `--dcf-color-term-blue` tokens.css:181, 581 |
| `--dcf-color-term-bright-black` | `--dcf-harness-color-term-bright-black` | — (new harness token) | `#4c535b` | `#7f8792` | `--dcf-color-term-bright-black` tokens.css:182, 582 |
| `--dcf-color-term-bright-blue` | `--dcf-harness-color-term-bright-blue` | — (new harness token) | `#31487f` | `#79b1ff` | `--dcf-color-term-bright-blue` tokens.css:183, 583 |
| `--dcf-color-term-bright-cyan` | `--dcf-harness-color-term-bright-cyan` | — (new harness token) | `#316061` | `#79d4df` | `--dcf-color-term-bright-cyan` tokens.css:184, 584 |
| `--dcf-color-term-bright-green` | `--dcf-harness-color-term-bright-green` | — (new harness token) | `#265231` | `#62df91` | `--dcf-color-term-bright-green` tokens.css:185, 585 |
| `--dcf-color-term-bright-magenta` | `--dcf-harness-color-term-bright-magenta` | — (new harness token) | `#5f4476` | `#d99aee` | `--dcf-color-term-bright-magenta` tokens.css:186, 586 |
| `--dcf-color-term-bright-red` | `--dcf-harness-color-term-bright-red` | — (new harness token) | `#7e3330` | `#ff7b7c` | `--dcf-color-term-bright-red` tokens.css:187, 587 |
| `--dcf-color-term-bright-white` | `--dcf-harness-color-term-bright-white` | — (new harness token) | `#24292f` | `#f4f5f7` | `--dcf-color-term-bright-white` tokens.css:188, 588 |
| `--dcf-color-term-bright-yellow` | `--dcf-harness-color-term-bright-yellow` | — (new harness token) | `#6b5108` | `#f2d66d` | `--dcf-color-term-bright-yellow` tokens.css:189, 589 |
| `--dcf-color-term-cyan` | `--dcf-harness-color-term-cyan` | — (new harness token) | `#3d7a7a` | `#56b6c2` | `--dcf-color-term-cyan` tokens.css:190, 590 |
| `--dcf-color-term-green` | `--dcf-harness-color-term-green` | — (new harness token) | `#2e6b3e` | `#44c97a` | `--dcf-color-term-green` tokens.css:191, 591 |
| `--dcf-color-term-magenta` | `--dcf-harness-color-term-magenta` | — (new harness token) | `#7b5799` | `#c678dd` | `--dcf-color-term-magenta` tokens.css:192, 592 |
| `--dcf-color-term-red` | `--dcf-harness-color-term-red` | — (new harness token) | `#a13c37` | `#f05d5e` | `--dcf-color-term-red` tokens.css:193, 593 |
| `--dcf-color-term-selection-dark` | `--dcf-harness-color-term-selection-dark` | — (new harness token) | `rgb(77 141 255 / 0.3)` | `rgb(77 141 255 / 0.3)` | `--dcf-color-term-selection-dark` tokens.css:194 |
| `--dcf-color-term-selection-inactive` | `--dcf-harness-color-term-selection-inactive` | — (new harness token) | `rgb(128 128 128 / 0.2)` | `rgb(128 128 128 / 0.2)` | `--dcf-color-term-selection-inactive` tokens.css:195 |
| `--dcf-color-term-selection-inactive-light` | `--dcf-harness-color-term-selection-inactive-light` | — (new harness token) | `rgb(128 128 128 / 0.15)` | `rgb(128 128 128 / 0.15)` | `--dcf-color-term-selection-inactive-light` tokens.css:196 |
| `--dcf-color-term-selection-light` | `--dcf-harness-color-term-selection-light` | — (new harness token) | `rgb(37 99 235 / 0.25)` | `rgb(37 99 235 / 0.25)` | `--dcf-color-term-selection-light` tokens.css:197 |
| `--dcf-color-term-white` | `--dcf-harness-color-term-white` | — (new harness token) | `#666d75` | `#d7dae0` | `--dcf-color-term-white` tokens.css:198, 594 |
| `--dcf-color-term-yellow` | `--dcf-harness-color-term-yellow` | — (new harness token) | `#87660f` | `#e5c34b` | `--dcf-color-term-yellow` tokens.css:199, 595 |
| `--dcf-color-text-danger` | `--dcf-harness-color-text-danger` | — (new harness token) | `#9d0006` | `#ff8a80` | `--dcf-color-text-danger` tokens.css:328, 1057 |
| — (new harness token) | `--dcf-harness-color-text-success` | — (new harness token) | `#166534` | `#4ade80` | success text counterpart of `--dcf-color-text-danger` tokens.css:344, 1075 |
| — (new harness token) | `--dcf-harness-color-text-on-success` | — (new harness token) | `#041a0c` | `#041a0c` | dark ink for text on the success fill in both palettes tokens.css:345, 1076 |
| `--dcf-color-text-markdown-link-hover` | `--dcf-harness-color-text-markdown-link-hover` | — (new harness token) | `#295984` | `#88b8e5` | `--dcf-color-text-markdown-link-hover` tokens.css:211, 596 |
| `--dcf-fg` | `--dcf-harness-fg` | — (new harness token) | `#121212` | `#f4f5f6` | `--dcf-fg` tokens.css:228 |
| `--dcf-fg-muted` | `--dcf-harness-fg-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-fg-muted` tokens.css:229 |
| `--dcf-font-mono` | `--dcf-harness-font-mono` | — (new harness token) | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `--dcf-font-mono` tokens.css:312 |
| `--dcf-interactive-active` | `--dcf-harness-interactive-active` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 7%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 7%, transparent)` | `--dcf-interactive-active` tokens.css:234 |
| `--dcf-interactive-hover` | `--dcf-harness-interactive-hover` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 4%, transparent)` | `--dcf-interactive-hover` tokens.css:235 |
| `--dcf-radius` | `--dcf-harness-radius` | — (new harness token) | `0.625rem` | `0.625rem` | `--dcf-radius` tokens.css:261 |
| `--dcf-radius-chat-composer` | `--dcf-harness-radius-chat-composer` | — (new harness token) | `20px` | `20px` | `--dcf-radius-chat-composer` tokens.css:264 |
| `--dcf-shadow-chat-composer` | `--dcf-harness-shadow-chat-composer` | — (new harness token) | `0 0 0 1px color-mix(in oklch, var(--dcf-harness-fg) 8%, transparent), 0 1px 2px color-mix(in oklch, var(--dcf-harness-fg) 4%, transparent), 0 8px 24px -10px color-mix(in oklch, var(--dcf-harness-fg) 10%, transparent)` | `none` | `--dcf-shadow-chat-composer` tokens.css:554, 1163 |
| `--dcf-shadow-popover` | `--dcf-harness-shadow-popover` | — (new harness token) | `0 4px 12px -4px color-mix(in oklch, oklch(0.18 0 0) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` | `--dcf-shadow-popover` tokens.css:367, 626 |
| `--dcf-sidebar-accent` | `--dcf-harness-sidebar-accent` | — (new harness token) | `oklch(0.94 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-sidebar-accent` tokens.css:248, 614 |
| `--dcf-sidebar-accent-foreground` | `--dcf-harness-sidebar-accent-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-sidebar-accent-foreground` tokens.css:249, 615 |
| `--dcf-sidebar-border` | `--dcf-harness-sidebar-border` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-sidebar-border` tokens.css:250 |
| `--dcf-sidebar-foreground` | `--dcf-harness-sidebar-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-sidebar-foreground` tokens.css:251, 616 |
| `--dcf-size-control-board` | `--dcf-harness-size-control-board` | — (new harness token) | `36px` | `36px` | `--dcf-size-control-board` tokens.css:416 |
| `--dcf-size-control-form` | `--dcf-harness-size-control-form` | — (new harness token) | `32px` | `32px` | `--dcf-size-control-form` tokens.css:418 |
| `--dcf-size-icon-base` | `--dcf-harness-size-icon-base` | — (new harness token) | `16px` | `16px` | `--dcf-size-icon-base` tokens.css:436 |
| `--dcf-size-icon-md` | `--dcf-harness-size-icon-md` | — (new harness token) | `14px` | `14px` | `--dcf-size-icon-md` tokens.css:438 |
| `--dcf-size-session-topbar` | `--dcf-harness-size-session-topbar` | — (new harness token) | `calc(36px + (2 * 4px))` | `calc(36px + (2 * 4px))` | `--dcf-size-session-topbar` tokens.css:470 |
| `--dcf-size-shell-tab-max` | `--dcf-harness-size-shell-tab-max` | — (new harness token) | `180px` | `180px` | `--dcf-size-shell-tab-max` tokens.css:502 |
| `--dcf-size-sidebar-default` | `--dcf-harness-size-sidebar-default` | — (new harness token) | `240px` | `240px` | `--dcf-size-sidebar-default` tokens.css:505 |
| `--dcf-size-sidebar-icon` | `--dcf-harness-size-sidebar-icon` | — (new harness token) | `48px` | `48px` | `--dcf-size-sidebar-icon` tokens.css:506 |
| `--dcf-size-sidebar-mobile` | `--dcf-harness-size-sidebar-mobile` | — (new harness token) | `288px` | `288px` | `--dcf-size-sidebar-mobile` tokens.css:507 |
| `--dcf-space-0_5` | `--dcf-harness-space-0_5` | — (new harness token) | `2px` | `2px` | `--dcf-space-0_5` tokens.css:285 |
| `--dcf-space-1_5` | `--dcf-harness-space-1_5` | — (new harness token) | `6px` | `6px` | `--dcf-space-1_5` tokens.css:289 |
| `--dcf-space-2_5` | `--dcf-harness-space-2_5` | — (new harness token) | `10px` | `10px` | `--dcf-space-2_5` tokens.css:294 |
| `--dcf-space-3_5` | `--dcf-harness-space-3_5` | — (new harness token) | `14px` | `14px` | `--dcf-space-3_5` tokens.css:298 |
| `--dcf-space-4_5` | `--dcf-harness-space-4_5` | — (new harness token) | `18px` | `18px` | `--dcf-space-4_5` tokens.css:301 |
| `--dcf-tracking-tight` | `--dcf-harness-tracking-tight` | — (new harness token) | `-0.01em` | `-0.01em` | `--dcf-tracking-tight` tokens.css:345 |
| `--dcf-tracking-tight-lg` | `--dcf-harness-tracking-tight-lg` | — (new harness token) | `-0.015em` | `-0.015em` | `--dcf-tracking-tight-lg` tokens.css:346 |

## Table C — for-angular variables left unchanged (no harness token, 12 names)

`--color-error-300`, `--color-error-700`, `--color-primary-100`, `--color-primary-200`, `--color-primary-300`, `--color-primary-400`, `--color-primary-500`, `--color-primary-600`, `--color-primary-700`, `--dcf-sidebar-rail-width`, `--dcf-sidebar-width`.

Rules why they stay unchanged: formula scales (`--color-*-*` referencing the mapped base
tokens), shade/tint tokens with no user-suggestion counterpart, raw Tailwind palette steps,
and for-angular tokens with no role in the user-suggestion palette. Their declarations remain
as in `variables.css` today. Outside the list: `--text-theme-sm` and its line height
map to `var(--dcf-font-size)` on purpose (slice 1), and `--dcf-color-primary-rgb`
with `--dcf-focus-ring` carry the theme primary for the library's icons and
diagram rings.

## WCAG contrast verification (acceptance data)

Computed from the resolved mapped values (oklch -> sRGB, WCAG 2.x relative luminance; the same
values as the previous revision because the values did not change):

| Pair (token on surface)                                                                                   | Light                      | Dark                        | Result                                                                                                                             |
| --------------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| foreground on background (`--dcf-alias-text-primary` on `--dcf-alias-surface-canvas`)                     | 18.01                      | 16.25                       | passes AA                                                                                                                          |
| foreground on card (`--dcf-alias-text-primary` on `--dcf-alias-surface-layer-2`)                          | 18.81                      | 14.67                       | passes AA                                                                                                                          |
| foreground on popover (`--dcf-alias-text-primary` on `--dcf-alias-surface-elevated`)                      | 18.81                      | 12.50                       | passes AA                                                                                                                          |
| foreground on sidebar/rail (`--dcf-alias-text-primary` on `--dcf-sidebar` via `--dcf-alias-surface-rail`) | 17.14                      | 17.24                       | passes AA                                                                                                                          |
| secondary/tertiary text on background (`--dcf-alias-text-secondary`/`-tertiary`)                          | 6.26                       | 7.14                        | passes AA                                                                                                                          |
| secondary/tertiary text on card                                                                           | 6.54                       | 6.45                        | passes AA                                                                                                                          |
| primary-foreground on primary (`--dcf-alias-text-on-accent` on `--dcf-color-primary`)                     | 15.08                      | 13.15                       | passes AA                                                                                                                          |
| primary-foreground on danger (`--dcf-alias-text-on-danger` on `--dcf-color-danger`)                       | 7.90                       | 5.15                        | passes AA                                                                                                                          |
| `--dcf-alias-state-*-strong` on background (success/danger/warning/working)                               | 7.18 / 13.25 / 7.63 / 9.54 | 12.29 / 8.23 / 7.26 / 10.35 | passes AA                                                                                                                          |
| raw status tokens on background (warning, working)                                                        | 4.92 / 4.95                | 5.58 / 6.97                 | passes AA                                                                                                                          |
| raw status tokens on background (success ready, in-review)                                                | 3.16 / 3.05                | 10.17 / 8.25                | **below 4.5 in light** — status text uses `--dcf-harness-color-text-success` (`#166534` light, 6.26 on `bg-2`, 6.83 on `bg`) or the `*-strong` variants; raw status tokens stay non-text in light; reference palette ceiling documented |
| disabled text (base `--dcf-alias-text-disabled` on `--dcf-alias-surface-canvas`)                            | 3.49                       | 2.71                        | below AA; inactive/disabled controls only (WCAG 1.4.3 exempts inactive components)                                                 |
