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
  `--dcf-card-background` -> `--dcf-harness-card-background`, `--dcf-color-text` ->
  `--dcf-harness-color-text`, `--dcf-color-primary` -> `--dcf-harness-color-primary`,
  `--dcf-default-dynamic-font` -> `--dcf-harness-default-dynamic-font`, gen-ui `--decaf-*`
  (`--decaf-surface-color` -> `--dcf-harness-decaf-surface-color`);
- semantic aliases: `--dcf-alias-surface-canvas` -> `--dcf-harness-alias-surface-canvas`,
  `--dcf-alias-text-primary` -> `--dcf-harness-alias-text-primary`,
  `--dcf-alias-state-success-soft` -> `--dcf-harness-alias-state-success-soft`,
  `--dcf-alias-chart-1` -> `--dcf-harness-alias-chart-1`;
- radius: `--radius-md` -> `--dcf-harness-radius-md`, `--dcf-radius-sm` ->
  `--dcf-harness-radius-sm`, `--dcf-alias-radius-lg` -> `--dcf-harness-alias-radius-lg`;
- spacing: `--spacing` -> `--dcf-harness-spacing`, `--dcf-padding` ->
  `--dcf-harness-padding`, `--dcf-alias-space-4` -> `--dcf-harness-alias-space-4`;
- typography: `--text-sm` -> `--dcf-harness-text-sm`, `--text-theme-sm` ->
  `--dcf-harness-text-theme-sm`, `--font-mono` -> `--dcf-harness-font-mono`,
  `--font-weight-medium` -> `--dcf-harness-font-weight-medium`, `--leading-normal` ->
  `--dcf-harness-leading-normal`, `--tracking-wide` -> `--dcf-harness-tracking-wide`;
- shadow: `--shadow-theme-sm` -> `--dcf-harness-shadow-theme-sm`, `--shadow-lg` ->
  `--dcf-harness-shadow-lg`, `--dcf-box-shadow-small` ->
  `--dcf-harness-box-shadow-small`, `--dcf-alias-elevation-raised` ->
  `--dcf-harness-alias-elevation-raised`;
- motion: `--ease-out` -> `--dcf-harness-ease-out`, `--dcf-alias-motion-fast` ->
  `--dcf-harness-alias-motion-fast`, `--dcf-alias-easing-standard` ->
  `--dcf-harness-alias-easing-standard`.

**Rule N2 — user-suggestion tokens with no for-angular role.** They become new
`--dcf-harness-*` tokens named by the same prefix rule, keeping the role name from the
user-suggestion catalogue (they have no for-angular vocabulary): `--dcf-bridge-accent` ->
`--dcf-harness-bridge-accent`, `--dcf-code-keyword` -> `--dcf-harness-code-keyword`,
`--dcf-font-size-base` -> `--dcf-harness-font-size-base`. They are listed in Table B as
`new harness token` and are not referenced by `variables.css`.

**Rule N3 — one value source, light and dark.** `tokens.css` holds the resolved
user-suggestion value of each harness token: the light value on `:root`; when the dark value
differs, the dark value on `.dcf-palette-dark` (chain values in the old `--dcf-*` file are
resolved by this table so the new file has no `var(--dcf-*)` chains). Formula tokens
(`--dcf-harness-alias-state-*-soft`, `--dcf-harness-alias-code-diff-added/-deleted`) keep their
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

## Table A — for-angular variables mapped to harness tokens (125 rows; 118 distinct harness names, 11 formula)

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
| `--dcf-color-accent-weak` | `--dcf-harness-color-primary-tint` | `--color-primary-tint` | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.900 0.002 250) 16%, transparent)` | `--dcf-color-accent-weak` tokens.css:90, 557 |
| `--dcf-color-success` | `--dcf-harness-color-success` | `--color-success` | `#16a34a` | `#4ade80` | `--dcf-color-success` tokens.css:178 |
| `--dcf-color-danger` | `--dcf-harness-color-danger` | `--dcf-color-danger` | `#9d0006` | `#fb4934` | `--dcf-color-danger` tokens.css:138 |
| `--dcf-muted-foreground` | `--dcf-harness-color-medium` | `--dcf-color-medium` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-muted-foreground` tokens.css:237, 605 |
| `--dcf-primary` | `--dcf-harness-color-primary` | `--dcf-color-primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-primary` tokens.css:241, 608 |
| `--dcf-primary-foreground` | `--dcf-harness-color-primary-contrast` | `--dcf-color-primary-contrast` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-primary-foreground` tokens.css:242, 609 |
| `--dcf-color-accent-strong` | `--dcf-harness-color-primary-shade` | `--dcf-color-primary-shade` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent-strong` tokens.css:89 |
| `--dcf-color-accent-weak` | `--dcf-harness-color-primary-tint` | `--dcf-color-primary-tint` | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.900 0.002 250) 16%, transparent)` | `--dcf-color-accent-weak` tokens.css:90, 557 |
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
| `--dcf-font-weight-medium` | `--dcf-harness-font-weight-medium` | `--font-weight-medium` | `500` | `500` | `--dcf-font-weight-medium` tokens.css:330 |
| `--dcf-font-weight-semibold` | `--dcf-harness-font-weight-semibold` | `--font-weight-semibold` | `600` | `600` | `--dcf-font-weight-semibold` tokens.css:331 |
| `--dcf-line-height-normal` | `--dcf-harness-leading-normal` | `--leading-normal` | `1.5` | `1.5` | `--dcf-line-height-normal` tokens.css:338 |
| `--dcf-line-height-relaxed` | `--dcf-harness-leading-relaxed` | `--leading-relaxed` | `1.6` | `1.6` | `--dcf-line-height-relaxed` tokens.css:339 |
| `--dcf-line-height-snug` | `--dcf-harness-leading-snug` | `--leading-snug` | `1.42` | `1.42` | `--dcf-line-height-snug` tokens.css:341 |
| `--dcf-radius-md` | `--dcf-harness-radius-lg` | `--radius-lg` | `calc(0.625rem * 0.8)` | `calc(0.625rem * 0.8)` | `--dcf-radius-md` tokens.css:269 |
| `--dcf-radius-sm` | `--dcf-harness-radius-md` | `--radius-md` | `calc(0.625rem * 0.6)` | `calc(0.625rem * 0.6)` | `--dcf-radius-sm` tokens.css:275 |
| `--dcf-radius-xs` | `--dcf-harness-radius-sm` | `--radius-sm` | `calc(0.625rem * 0.4)` | `calc(0.625rem * 0.4)` | `--dcf-radius-xs` tokens.css:280 |
| `--dcf-radius-panel` | `--dcf-harness-radius-xl` | `--radius-xl` | `calc(0.625rem * 1.4)` | `calc(0.625rem * 1.4)` | `--dcf-radius-panel` tokens.css:270 |
| `--dcf-elevation-xl` | `--dcf-harness-shadow-2xl` | `--shadow-2xl` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 20px 50px color-mix(in oklch, oklch(0.18 0 0) 14%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 20px 50px color-mix(in oklch, oklch(0.210 0.002 250) 55%, transparent)` | `--dcf-elevation-xl` tokens.css:363, 625 |
| `--dcf-elevation-lg` | `--dcf-harness-shadow-lg` | `--shadow-lg` | `0 16px 48px color-mix(in oklch, oklch(0.18 0 0) 16%, transparent)` | `0 8px 40px color-mix(in oklch, oklch(0.210 0.002 250) 55%, transparent)` | `--dcf-elevation-lg` tokens.css:360, 622 |
| `--dcf-elevation-md` | `--dcf-harness-shadow-theme-sm` | `--shadow-theme-sm` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 12px 30px color-mix(in oklch, oklch(0.18 0 0) 10%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 12px 32px color-mix(in oklch, oklch(0.210 0.002 250) 50%, transparent)` | `--dcf-elevation-md` tokens.css:361, 623 |
| `--dcf-elevation-sm` | `--dcf-harness-shadow-theme-xs` | `--shadow-theme-xs` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 6%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 35%, transparent)` | `--dcf-elevation-sm` tokens.css:362, 624 |
| `--dcf-elevation-xl` | `--dcf-harness-shadow-xl` | `--shadow-xl` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 20px 50px color-mix(in oklch, oklch(0.18 0 0) 14%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 20px 50px color-mix(in oklch, oklch(0.210 0.002 250) 55%, transparent)` | `--dcf-elevation-xl` tokens.css:363, 625 |
| `--dcf-space-1` | `--dcf-harness-spacing` | `--spacing` | `4px` | `4px` | `--dcf-space-1` tokens.css:287 |
| `--dcf-font-size-brand` | `--dcf-harness-text-base` | `--text-base` | `16px` | `16px` | `--dcf-font-size-brand` tokens.css:316 |
| `--dcf-font-size-heading-sm` | `--dcf-harness-text-lg` | `--text-lg` | `17px` | `17px` | `--dcf-font-size-heading-sm` tokens.css:321 |
| `--dcf-font-size-md` | `--dcf-harness-text-sm` | `--text-sm` | `14px` | `14px` | `--dcf-font-size-md` tokens.css:322 |
| `--dcf-font-size-md` | `--dcf-harness-text-theme-sm` | `--text-theme-sm` | `14px` | `14px` | `--dcf-font-size-md` tokens.css:322 |
| `--dcf-line-height-row` | `--dcf-harness-text-theme-sm--line-height` | `--text-theme-sm--line-height` | `1.25rem` | `1.25rem` | `--dcf-line-height-row` tokens.css:340 |
| `--dcf-font-size-heading` | `--dcf-harness-text-xl` | `--text-xl` | `21px` | `21px` | `--dcf-font-size-heading` tokens.css:319 |
| `--dcf-font-size-sm` | `--dcf-harness-text-xs` | `--text-xs` | `12px` | `12px` | `--dcf-font-size-sm` tokens.css:326 |
| `--dcf-tracking-wide` | `--dcf-harness-tracking-wide` | `--tracking-wide` | `0.06em` | `0.06em` | `--dcf-tracking-wide` tokens.css:348 |
| `--dcf-tracking-wide-lg` | `--dcf-harness-tracking-wider` | `--tracking-wider` | `0.09em` | `0.09em` | `--dcf-tracking-wide-lg` tokens.css:349 |
| `--dcf-tracking-wide-xl` | `--dcf-harness-tracking-widest` | `--tracking-widest` | `0.12em` | `0.12em` | `--dcf-tracking-wide-xl` tokens.css:352 |
| `--dcf-background` | `--dcf-harness-alias-surface-canvas` | `--dcf-alias-surface-canvas` | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-background` tokens.css:35, 547 |
| `--dcf-sidebar` | `--dcf-harness-alias-surface-chrome` | `--dcf-alias-surface-chrome` | `oklch(0.968 0 0)` | `oklch(0.180 0.002 250)` | `--dcf-sidebar` tokens.css:247, 613 |
| `--dcf-popover` | `--dcf-harness-alias-surface-elevated` | `--dcf-alias-surface-elevated` | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-popover` tokens.css:239, 606 |
| `--dcf-background` | `--dcf-harness-alias-surface-layer-1` | `--dcf-alias-surface-layer-1` | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-background` tokens.css:35, 547 |
| `--dcf-card` | `--dcf-harness-alias-surface-layer-2` | `--dcf-alias-surface-layer-2` | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-card` tokens.css:79, 549 |
| `--dcf-popover` | `--dcf-harness-alias-surface-layer-3` | `--dcf-alias-surface-layer-3` | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-popover` tokens.css:239, 606 |
| `--dcf-sidebar` | `--dcf-harness-alias-surface-rail` | `--dcf-alias-surface-rail` | `oklch(0.968 0 0)` | `oklch(0.180 0.002 250)` | `--dcf-sidebar` tokens.css:247, 613 |
| `--dcf-color-scrim` | `--dcf-harness-alias-surface-scrim` | `--dcf-alias-surface-scrim` | `color-mix(in oklch, oklch(0.18 0 0) 45%, transparent)` | `color-mix(in oklch, oklch(0.210 0.002 250) 85%, transparent)` | `--dcf-color-scrim` tokens.css:161, 571 |
| `--dcf-color-interactive-hover` | `--dcf-harness-alias-surface-interactive-hover` | `--dcf-alias-surface-interactive-hover` | `color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 4%, transparent)` | `--dcf-color-interactive-hover` tokens.css:141 |
| `--dcf-color-interactive-active` | `--dcf-harness-alias-surface-interactive-active` | `--dcf-alias-surface-interactive-active` | `color-mix(in oklch, oklch(0.18 0 0) 7%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 7%, transparent)` | `--dcf-color-interactive-active` tokens.css:140 |
| `--dcf-foreground` | `--dcf-harness-alias-text-primary` | `--dcf-alias-text-primary` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-foreground` tokens.css:231, 602 |
| `--dcf-muted-foreground` | `--dcf-harness-alias-text-secondary` | `--dcf-alias-text-secondary` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-muted-foreground` tokens.css:237, 605 |
| `--dcf-muted-foreground` | `--dcf-harness-alias-text-tertiary` | `--dcf-alias-text-tertiary` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-muted-foreground` tokens.css:237, 605 |
| `--dcf-color-text-passive` | `--dcf-harness-alias-text-disabled` | `--dcf-alias-text-disabled` | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-color-text-passive` tokens.css:213, 597 |
| `--dcf-background` | `--dcf-harness-alias-text-inverse` | `--dcf-alias-text-inverse` | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-background` tokens.css:35, 547 |
| `--dcf-primary-foreground` | `--dcf-harness-alias-text-on-accent` | `--dcf-alias-text-on-accent` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-primary-foreground` tokens.css:242, 609 |
| `--dcf-primary-foreground` | `--dcf-harness-alias-text-on-danger` | `--dcf-alias-text-on-danger` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-primary-foreground` tokens.css:242, 609 |
| `--dcf-border` | `--dcf-harness-alias-border-default` | `--dcf-alias-border-default` | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-border` tokens.css:40, 548 |
| `--dcf-color-border-strong` | `--dcf-harness-alias-border-strong` | `--dcf-alias-border-strong` | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-color-border-strong` tokens.css:127 |
| `--dcf-ring` | `--dcf-harness-alias-border-focus` | `--dcf-alias-border-focus` | `oklch(0.64 0 0)` | `oklch(0.620 0.002 250)` | `--dcf-ring` tokens.css:244, 610 |
| `--dcf-primary` | `--dcf-harness-alias-brand-primary` | `--dcf-alias-brand-primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-primary` tokens.css:241, 608 |
| `--dcf-primary` | `--dcf-harness-alias-brand-accent` | `--dcf-alias-brand-accent` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-primary` tokens.css:241, 608 |
| `--dcf-color-accent-weak` | `--dcf-harness-alias-brand-soft` | `--dcf-alias-brand-soft` | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.900 0.002 250) 16%, transparent)` | `--dcf-color-accent-weak` tokens.css:90, 557 |
| `--dcf-color-success` | `--dcf-harness-alias-state-success` | `--dcf-alias-state-success` | `#16a34a` | `#4ade80` | `--dcf-color-success` tokens.css:178 |
| — (formula over harness tokens) | `--dcf-harness-alias-state-success-soft` | `--dcf-alias-state-success-soft` | `color-mix(in srgb, var(--dcf-harness-color-success) 16%, transparent)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| `--dcf-color-warning` | `--dcf-harness-alias-state-warning` | `--dcf-alias-state-warning` | `#c2412d` | `#f06445` | `--dcf-color-warning` tokens.css:225 |
| — (formula over harness tokens) | `--dcf-harness-alias-state-warning-soft` | `--dcf-alias-state-warning-soft` | `color-mix(in srgb, var(--dcf-harness-color-warning) 16%, transparent)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| `--dcf-color-danger` | `--dcf-harness-alias-state-danger` | `--dcf-alias-state-danger` | `#9d0006` | `#fb4934` | `--dcf-color-danger` tokens.css:138 |
| — (formula over harness tokens) | `--dcf-harness-alias-state-danger-soft` | `--dcf-alias-state-danger-soft` | `color-mix(in srgb, var(--dcf-harness-color-danger) 16%, transparent)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| `--dcf-color-status-working` | `--dcf-harness-alias-state-info` | `--dcf-alias-state-info` | `#2563eb` | `#60a5fa` | `--dcf-color-status-working` tokens.css:177, 579 |
| `--dcf-muted` | `--dcf-harness-alias-code-bg` | `--dcf-alias-code-bg` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-muted` tokens.css:236, 604 |
| `--dcf-foreground` | `--dcf-harness-alias-code-text` | `--dcf-alias-code-text` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-foreground` tokens.css:231, 602 |
| — (formula over harness tokens) | `--dcf-harness-alias-code-diff-added` | `--dcf-alias-code-diff-added` | `color-mix(in srgb, var(--dcf-harness-color-status-ready) 16%, transparent)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| — (formula over harness tokens) | `--dcf-harness-alias-code-diff-deleted` | `--dcf-alias-code-diff-deleted` | `color-mix(in srgb, var(--dcf-harness-color-danger) 16%, transparent)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| `--dcf-chart-1` | `--dcf-harness-alias-viz-messages` | `--dcf-alias-viz-messages` | `oklch(0.72 0 0)` | `oklch(0.84 0 0)` | `--dcf-chart-1` tokens.css:81, 551 |
| `--dcf-chart-3` | `--dcf-harness-alias-viz-system` | `--dcf-alias-viz-system` | `oklch(0.4 0 0)` | `oklch(0.48 0 0)` | `--dcf-chart-3` tokens.css:83, 553 |
| `--dcf-chart-2` | `--dcf-harness-alias-viz-tools` | `--dcf-alias-viz-tools` | `oklch(0.52 0 0)` | `oklch(0.6 0 0)` | `--dcf-chart-2` tokens.css:82, 552 |
| `--dcf-elevation-xl` | `--dcf-harness-alias-elevation-overlay` | `--dcf-alias-elevation-overlay` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 20px 50px color-mix(in oklch, oklch(0.18 0 0) 14%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 20px 50px color-mix(in oklch, oklch(0.210 0.002 250) 55%, transparent)` | `--dcf-elevation-xl` tokens.css:363, 625 |
| `--dcf-elevation-md` | `--dcf-harness-alias-elevation-raised` | `--dcf-alias-elevation-raised` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 12px 30px color-mix(in oklch, oklch(0.18 0 0) 10%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 12px 32px color-mix(in oklch, oklch(0.210 0.002 250) 50%, transparent)` | `--dcf-elevation-md` tokens.css:361, 623 |
| `--dcf-duration-fast` | `--dcf-harness-alias-motion-fast` | `--dcf-alias-motion-fast` | `120ms` | `120ms` | `--dcf-duration-fast` tokens.css:381 |
| `--dcf-duration-normal` | `--dcf-harness-alias-motion-normal` | `--dcf-alias-motion-normal` | `150ms` | `150ms` | `--dcf-duration-normal` tokens.css:382 |
| `--dcf-ease-out` | `--dcf-harness-alias-easing-standard` | `--dcf-alias-easing-standard` | `cubic-bezier(0.23, 1, 0.32, 1)` | `cubic-bezier(0.23, 1, 0.32, 1)` | `--dcf-ease-out` tokens.css:384 |
| `--dcf-font-family-mono` | `--dcf-harness-alias-font-mono` | `--dcf-alias-font-mono` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `--dcf-font-family-mono` tokens.css:311 |
| `--dcf-radius-sm` | `--dcf-harness-alias-radius-sm` | `--dcf-alias-radius-sm` | `calc(0.625rem * 0.6)` | `calc(0.625rem * 0.6)` | `--dcf-radius-sm` tokens.css:275 |
| `--dcf-radius-lg` | `--dcf-harness-alias-radius-md` | `--dcf-alias-radius-md` | `0.625rem` | `0.625rem` | `--dcf-radius-lg` tokens.css:268 |
| `--dcf-radius-panel` | `--dcf-harness-alias-radius-lg` | `--dcf-alias-radius-lg` | `calc(0.625rem * 1.4)` | `calc(0.625rem * 1.4)` | `--dcf-radius-panel` tokens.css:270 |
| `--dcf-space-1` | `--dcf-harness-alias-space-1` | `--dcf-alias-space-1` | `4px` | `4px` | `--dcf-space-1` tokens.css:287 |
| `--dcf-space-2` | `--dcf-harness-alias-space-2` | `--dcf-alias-space-2` | `8px` | `8px` | `--dcf-space-2` tokens.css:292 |
| `--dcf-space-3` | `--dcf-harness-alias-space-3` | `--dcf-alias-space-3` | `12px` | `12px` | `--dcf-space-3` tokens.css:296 |
| `--dcf-space-4` | `--dcf-harness-alias-space-4` | `--dcf-alias-space-4` | `16px` | `16px` | `--dcf-space-4` tokens.css:300 |
| `--dcf-z-overlay` | `--dcf-harness-z-overlay` | `--dcf-z-overlay` | `50` | `50` | `--dcf-z-overlay` tokens.css:534 |
| `--dcf-foreground` | `--dcf-harness-color-text` | `--dcf-color-text` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-foreground` tokens.css:231, 602 |
| `--dcf-elevation-sm` | `--dcf-harness-box-shadow-small` | `--dcf-box-shadow-small` | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 6%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 35%, transparent)` | `--dcf-elevation-sm` tokens.css:362, 624 |
| — (formula over harness tokens) | `--dcf-harness-alias-bg-overlay` | `--dcf-alias-bg-overlay` | `var(--dcf-harness-alias-surface-scrim)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| — (formula over harness tokens) | `--dcf-harness-alias-border-l1` | `--dcf-alias-border-l1` | `var(--dcf-harness-alias-border-default)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| — (formula over harness tokens) | `--dcf-harness-alias-border-l4` | `--dcf-alias-border-l4` | `var(--dcf-harness-alias-border-strong)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| — (formula over harness tokens) | `--dcf-harness-alias-brand-primary-hover` | `--dcf-alias-brand-primary-hover` | `var(--dcf-harness-alias-brand-accent)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| — (formula over harness tokens) | `--dcf-harness-alias-code-inline` | `--dcf-alias-code-inline` | `var(--dcf-harness-alias-code-bg)` | `same formula (tokens flip via their harness tokens)` | derived from the mapped US status/alias tokens |
| `--dcf-duration-normal` | `--dcf-harness-alias-motion-base` | `--dcf-alias-motion-base` | `150ms` | `150ms` | `--dcf-duration-normal` tokens.css:382 |
| `--dcf-ease-out` | `--dcf-harness-alias-motion-ease` | `--dcf-alias-motion-ease` | `cubic-bezier(0.23, 1, 0.32, 1)` | `cubic-bezier(0.23, 1, 0.32, 1)` | `--dcf-ease-out` tokens.css:384 |
| `--dcf-font-family-base` | `--dcf-harness-alias-font-family-text` | `--dcf-alias-font-family-text` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `--dcf-font-family-base` tokens.css:310 |

## Table B — user-suggestion tokens with no for-angular role (new harness tokens, 436 rows)

Columns as Table A; the for-angular column is `— (new harness token)`.

| current-name | dcf-harness-name | for-angular variable it feeds | light | dark | user-suggestion source |
| --------- | ---------------- | ----------------------------- | ----- | ---- | ---------------------- |

| `--dcf-accent` | `--dcf-harness-accent` | — (new harness token) | `oklch(0.945 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-accent` tokens.css:22, 544 |
| `--dcf-accent-foreground` | `--dcf-harness-accent-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-accent-foreground` tokens.css:23, 545 |
| `--dcf-accent-weak` | `--dcf-harness-accent-weak` | — (new harness token) | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.900 0.002 250) 16%, transparent)` | `--dcf-accent-weak` tokens.css:24 |
| `--dcf-agent-tone-chroma` | `--dcf-harness-agent-tone-chroma` | — (new harness token) | `0.15` | `0.15` | `--dcf-agent-tone-chroma` tokens.css:25 |
| `--dcf-agent-tone-lightness` | `--dcf-harness-agent-tone-lightness` | — (new harness token) | `0.6` | `0.65` | `--dcf-agent-tone-lightness` tokens.css:26, 546 |
| `--dcf-amber` | `--dcf-harness-amber` | — (new harness token) | `#c2412d` | `#f06445` | `--dcf-amber` tokens.css:27 |
| `--dcf-animate-modal-in` | `--dcf-harness-animate-modal-in` | — (new harness token) | `modal-in 120ms cubic-bezier(0.23, 1, 0.32, 1)` | `modal-in 120ms cubic-bezier(0.23, 1, 0.32, 1)` | `--dcf-animate-modal-in` tokens.css:374 |
| `--dcf-animate-modal-out` | `--dcf-harness-animate-modal-out` | — (new harness token) | `modal-out 70ms cubic-bezier(0.4, 0, 1, 1)` | `modal-out 70ms cubic-bezier(0.4, 0, 1, 1)` | `--dcf-animate-modal-out` tokens.css:375 |
| `--dcf-animate-overlay-in` | `--dcf-harness-animate-overlay-in` | — (new harness token) | `overlay-in 80ms cubic-bezier(0.23, 1, 0.32, 1)` | `overlay-in 80ms cubic-bezier(0.23, 1, 0.32, 1)` | `--dcf-animate-overlay-in` tokens.css:376 |
| `--dcf-animate-overlay-out` | `--dcf-harness-animate-overlay-out` | — (new harness token) | `overlay-out 60ms ease-in` | `overlay-out 60ms ease-in` | `--dcf-animate-overlay-out` tokens.css:377 |
| `--dcf-animate-popover-in` | `--dcf-harness-animate-popover-in` | — (new harness token) | `popover-in 150ms cubic-bezier(0.23, 1, 0.32, 1)` | `popover-in 150ms cubic-bezier(0.23, 1, 0.32, 1)` | `--dcf-animate-popover-in` tokens.css:378 |
| `--dcf-animate-popover-out` | `--dcf-harness-animate-popover-out` | — (new harness token) | `popover-out 100ms cubic-bezier(0.4, 0, 1, 1)` | `popover-out 100ms cubic-bezier(0.4, 0, 1, 1)` | `--dcf-animate-popover-out` tokens.css:379 |
| `--dcf-animate-status-pulse` | `--dcf-harness-animate-status-pulse` | — (new harness token) | `status-pulse 1.8s ease-in-out infinite` | `status-pulse 1.8s ease-in-out infinite` | `--dcf-animate-status-pulse` tokens.css:380 |
| `--dcf-bg` | `--dcf-harness-bg` | — (new harness token) | `#fafafa` | `#18191a` | `--dcf-bg` tokens.css:36 |
| `--dcf-bg-0` | `--dcf-harness-bg-0` | — (new harness token) | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-bg-0` tokens.css:37 |
| `--dcf-bg-1` | `--dcf-harness-bg-1` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-bg-1` tokens.css:38 |
| `--dcf-bg-2` | `--dcf-harness-bg-2` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-bg-2` tokens.css:39 |
| `--dcf-blur-overlay` | `--dcf-harness-blur-overlay` | — (new harness token) | `1px` | `1px` | `--dcf-blur-overlay` tokens.css:358 |
| `--dcf-blur-overlay-glass` | `--dcf-harness-blur-overlay-glass` | — (new harness token) | `28px` | `28px` | `--dcf-blur-overlay-glass` tokens.css:359 |
| `--dcf-border-1` | `--dcf-harness-border-1` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-border-1` tokens.css:41 |
| `--dcf-breakpoint-inspector-compact` | `--dcf-harness-breakpoint-inspector-compact` | — (new harness token) | `300px` | `300px` | `--dcf-breakpoint-inspector-compact` tokens.css:390 |
| `--dcf-breakpoint-layout-narrow` | `--dcf-harness-breakpoint-layout-narrow` | — (new harness token) | `680px` | `680px` | `--dcf-breakpoint-layout-narrow` tokens.css:391 |
| `--dcf-bridge-accent` | `--dcf-harness-bridge-accent` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-bridge-accent` tokens.css:42 |
| `--dcf-bridge-accent-dim` | `--dcf-harness-bridge-accent-dim` | — (new harness token) | `oklch(0.72 0 0)` | `oklch(0.4 0 0)` | `--dcf-bridge-accent-dim` tokens.css:43 |
| `--dcf-bridge-accent-fg` | `--dcf-harness-bridge-accent-fg` | — (new harness token) | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-bridge-accent-fg` tokens.css:44 |
| `--dcf-bridge-accent-strong` | `--dcf-harness-bridge-accent-strong` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-bridge-accent-strong` tokens.css:45 |
| `--dcf-bridge-accent-weak` | `--dcf-harness-bridge-accent-weak` | — (new harness token) | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.900 0.002 250) 16%, transparent)` | `--dcf-bridge-accent-weak` tokens.css:46 |
| `--dcf-bridge-border` | `--dcf-harness-bridge-border` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-bridge-border` tokens.css:47 |
| `--dcf-bridge-border-strong` | `--dcf-harness-bridge-border-strong` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-bridge-border-strong` tokens.css:48 |
| `--dcf-bridge-danger` | `--dcf-harness-bridge-danger` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-bridge-danger` tokens.css:49 |
| `--dcf-bridge-danger-strong` | `--dcf-harness-bridge-danger-strong` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-bridge-danger-strong` tokens.css:50 |
| `--dcf-bridge-interactive-active` | `--dcf-harness-bridge-interactive-active` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 7%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 7%, transparent)` | `--dcf-bridge-interactive-active` tokens.css:51 |
| `--dcf-bridge-interactive-hover` | `--dcf-harness-bridge-interactive-hover` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 4%, transparent)` | `--dcf-bridge-interactive-hover` tokens.css:52 |
| `--dcf-bridge-preview-body` | `--dcf-harness-bridge-preview-body` | — (new harness token) | `#526070` | `#526070` | `--dcf-bridge-preview-body` tokens.css:53 |
| `--dcf-bridge-preview-card` | `--dcf-harness-bridge-preview-card` | — (new harness token) | `#d7dee8` | `#d7dee8` | `--dcf-bridge-preview-card` tokens.css:54 |
| `--dcf-bridge-preview-heading` | `--dcf-harness-bridge-preview-heading` | — (new harness token) | `#111827` | `#111827` | `--dcf-bridge-preview-heading` tokens.css:55 |
| `--dcf-bridge-preview-link` | `--dcf-harness-bridge-preview-link` | — (new harness token) | `#2f5b9d` | `#2f5b9d` | `--dcf-bridge-preview-link` tokens.css:56 |
| `--dcf-bridge-preview-muted` | `--dcf-harness-bridge-preview-muted` | — (new harness token) | `#687384` | `#687384` | `--dcf-bridge-preview-muted` tokens.css:57 |
| `--dcf-bridge-preview-success` | `--dcf-harness-bridge-preview-success` | — (new harness token) | `#e7f8ed` | `#e7f8ed` | `--dcf-bridge-preview-success` tokens.css:58 |
| `--dcf-bridge-preview-terminal` | `--dcf-harness-bridge-preview-terminal` | — (new harness token) | `#0f172a` | `#0f172a` | `--dcf-bridge-preview-terminal` tokens.css:59 |
| `--dcf-bridge-preview-terminal-border` | `--dcf-harness-bridge-preview-terminal-border` | — (new harness token) | `#dce4ef` | `#dce4ef` | `--dcf-bridge-preview-terminal-border` tokens.css:60 |
| `--dcf-bridge-preview-terminal-fg` | `--dcf-harness-bridge-preview-terminal-fg` | — (new harness token) | `#cbd5e1` | `#cbd5e1` | `--dcf-bridge-preview-terminal-fg` tokens.css:61 |
| `--dcf-bridge-preview-tile` | `--dcf-harness-bridge-preview-tile` | — (new harness token) | `#fbfcfe` | `#fbfcfe` | `--dcf-bridge-preview-tile` tokens.css:62 |
| `--dcf-bridge-preview-tile-border` | `--dcf-harness-bridge-preview-tile-border` | — (new harness token) | `#e1e7ef` | `#e1e7ef` | `--dcf-bridge-preview-tile-border` tokens.css:63 |
| `--dcf-bridge-scrim` | `--dcf-harness-bridge-scrim` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 45%, transparent)` | `color-mix(in oklch, oklch(0.210 0.002 250) 85%, transparent)` | `--dcf-bridge-scrim` tokens.css:64 |
| `--dcf-bridge-status-exited` | `--dcf-harness-bridge-status-exited` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-bridge-status-exited` tokens.css:65 |
| `--dcf-bridge-status-idle` | `--dcf-harness-bridge-status-idle` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-bridge-status-idle` tokens.css:66 |
| `--dcf-bridge-status-in-review` | `--dcf-harness-bridge-status-in-review` | — (new harness token) | `#d97706` | `#f59e0b` | `--dcf-bridge-status-in-review` tokens.css:67 |
| `--dcf-bridge-status-merged` | `--dcf-harness-bridge-status-merged` | — (new harness token) | `#9333ea` | `#c084fc` | `--dcf-bridge-status-merged` tokens.css:68 |
| `--dcf-bridge-status-needs-you` | `--dcf-harness-bridge-status-needs-you` | — (new harness token) | `#c2412d` | `#f06445` | `--dcf-bridge-status-needs-you` tokens.css:69 |
| `--dcf-bridge-status-ready` | `--dcf-harness-bridge-status-ready` | — (new harness token) | `#16a34a` | `#4ade80` | `--dcf-bridge-status-ready` tokens.css:70 |
| `--dcf-bridge-status-terminated` | `--dcf-harness-bridge-status-terminated` | — (new harness token) | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-bridge-status-terminated` tokens.css:71 |
| `--dcf-bridge-status-terminated-foreground` | `--dcf-harness-bridge-status-terminated-foreground` | — (new harness token) | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-bridge-status-terminated-foreground` tokens.css:72 |
| `--dcf-bridge-status-unknown` | `--dcf-harness-bridge-status-unknown` | — (new harness token) | `oklch(0.32 0 0)` | `oklch(0.4 0 0)` | `--dcf-bridge-status-unknown` tokens.css:73 |
| `--dcf-bridge-status-validating` | `--dcf-harness-bridge-status-validating` | — (new harness token) | `#9b4871` | `#e58bb5` | `--dcf-bridge-status-validating` tokens.css:74 |
| `--dcf-bridge-status-working` | `--dcf-harness-bridge-status-working` | — (new harness token) | `#2563eb` | `#60a5fa` | `--dcf-bridge-status-working` tokens.css:75 |
| `--dcf-bridge-success` | `--dcf-harness-bridge-success` | — (new harness token) | `#16a34a` | `#4ade80` | `--dcf-bridge-success` tokens.css:76 |
| `--dcf-bridge-warning` | `--dcf-harness-bridge-warning` | — (new harness token) | `#c2412d` | `#f06445` | `--dcf-bridge-warning` tokens.css:77 |
| `--dcf-bridge-working` | `--dcf-harness-bridge-working` | — (new harness token) | `#2563eb` | `#60a5fa` | `--dcf-bridge-working` tokens.css:78 |
| `--dcf-card-foreground` | `--dcf-harness-card-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-card-foreground` tokens.css:80, 550 |
| `--dcf-chart-4` | `--dcf-harness-chart-4` | — (new harness token) | `oklch(0.32 0 0)` | `oklch(0.4 0 0)` | `--dcf-chart-4` tokens.css:84, 554 |
| `--dcf-chart-5` | `--dcf-harness-chart-5` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.29 0 0)` | `--dcf-chart-5` tokens.css:85, 555 |
| `--dcf-code-comment` | `--dcf-harness-code-comment` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-code-comment` tokens.css:28 |
| `--dcf-code-keyword` | `--dcf-harness-code-keyword` | — (new harness token) | `#7b5799` | `#c678dd` | `--dcf-code-keyword` tokens.css:29 |
| `--dcf-code-number` | `--dcf-harness-code-number` | — (new harness token) | `#87660f` | `#e5c34b` | `--dcf-code-number` tokens.css:30 |
| `--dcf-code-string` | `--dcf-harness-code-string` | — (new harness token) | `#2e6b3e` | `#44c97a` | `--dcf-code-string` tokens.css:31 |
| `--dcf-code-title` | `--dcf-harness-code-title` | — (new harness token) | `#3b5aa6` | `#5b9cff` | `--dcf-code-title` tokens.css:32 |
| `--dcf-code-type` | `--dcf-harness-code-type` | — (new harness token) | `#3d7a7a` | `#56b6c2` | `--dcf-code-type` tokens.css:33 |
| `--dcf-code-variable` | `--dcf-harness-code-variable` | — (new harness token) | `#a13c37` | `#f05d5e` | `--dcf-code-variable` tokens.css:34 |
| `--dcf-color-accent` | `--dcf-harness-color-accent` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-accent` tokens.css:86 |
| `--dcf-color-accent-dim` | `--dcf-harness-color-accent-dim` | — (new harness token) | `oklch(0.72 0 0)` | `oklch(0.4 0 0)` | `--dcf-color-accent-dim` tokens.css:87, 556 |
| `--dcf-color-accent-foreground` | `--dcf-harness-color-accent-foreground` | — (new harness token) | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-color-accent-foreground` tokens.css:88 |
| `--dcf-color-bg-agents-sheet` | `--dcf-harness-color-bg-agents-sheet` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-color-bg-agents-sheet` tokens.css:91 |
| `--dcf-color-bg-agents-sheet-control` | `--dcf-harness-color-bg-agents-sheet-control` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-color-bg-agents-sheet-control` tokens.css:92 |
| `--dcf-color-bg-command-item-active` | `--dcf-harness-color-bg-command-item-active` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 9%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 10%, transparent)` | `--dcf-color-bg-command-item-active` tokens.css:93, 558 |
| `--dcf-color-bg-command-palette` | `--dcf-harness-color-bg-command-palette` | — (new harness token) | `color-mix(in oklch, oklch(1 0 0) 68%, transparent)` | `color-mix(in oklch, oklch(0.300 0.002 250) 60%, transparent)` | `--dcf-color-bg-command-palette` tokens.css:94 |
| `--dcf-color-bg-composer-chip` | `--dcf-harness-color-bg-composer-chip` | — (new harness token) | `color-mix(in oklab, oklch(0 0 0 / 4%) 55%, transparent)` | `color-mix(in oklab, oklch(1 0 0 / 4%) 55%, transparent)` | `--dcf-color-bg-composer-chip` tokens.css:95 |
| `--dcf-color-bg-composer-chip-hover` | `--dcf-harness-color-bg-composer-chip-hover` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-color-bg-composer-chip-hover` tokens.css:96 |
| `--dcf-color-bg-elevated` | `--dcf-harness-color-bg-elevated` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-color-bg-elevated` tokens.css:97 |
| `--dcf-color-bg-import-card` | `--dcf-harness-color-bg-import-card` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(0.300 0.002 250)` | `--dcf-color-bg-import-card` tokens.css:98, 559 |
| `--dcf-color-bg-import-card-hover` | `--dcf-harness-color-bg-import-card-hover` | — (new harness token) | `oklch(0.945 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-color-bg-import-card-hover` tokens.css:99 |
| `--dcf-color-bg-import-chip` | `--dcf-harness-color-bg-import-chip` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-color-bg-import-chip` tokens.css:100 |
| `--dcf-color-bg-import-illustration` | `--dcf-harness-color-bg-import-illustration` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-color-bg-import-illustration` tokens.css:101 |
| `--dcf-color-bg-import-modal` | `--dcf-harness-color-bg-import-modal` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-color-bg-import-modal` tokens.css:102, 560 |
| `--dcf-color-bg-overlay-glass` | `--dcf-harness-color-bg-overlay-glass` | — (new harness token) | `color-mix(in oklch, oklch(1 0 0) 68%, transparent)` | `color-mix(in oklch, oklch(0.300 0.002 250) 60%, transparent)` | `--dcf-color-bg-overlay-glass` tokens.css:103, 561 |
| `--dcf-color-bg-primary` | `--dcf-harness-color-bg-primary` | — (new harness token) | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-color-bg-primary` tokens.css:104 |
| `--dcf-color-bg-secondary` | `--dcf-harness-color-bg-secondary` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-color-bg-secondary` tokens.css:105 |
| `--dcf-color-bg-settings-dialog` | `--dcf-harness-color-bg-settings-dialog` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-color-bg-settings-dialog` tokens.css:106 |
| `--dcf-color-bg-settings-input` | `--dcf-harness-color-bg-settings-input` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-color-bg-settings-input` tokens.css:107 |
| `--dcf-color-bg-settings-menu` | `--dcf-harness-color-bg-settings-menu` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | `--dcf-color-bg-settings-menu` tokens.css:108 |
| `--dcf-color-bg-settings-menu-selected` | `--dcf-harness-color-bg-settings-menu-selected` | — (new harness token) | `color-mix(in oklch, oklch(1 0 0) 96%, oklch(0.18 0 0) 4%)` | `color-mix(in oklch, oklch(0.300 0.002 250) 92%, oklch(0.970 0.002 250) 8%)` | `--dcf-color-bg-settings-menu-selected` tokens.css:109, 562 |
| `--dcf-color-bg-settings-row` | `--dcf-harness-color-bg-settings-row` | — (new harness token) | `transparent` | `transparent` | `--dcf-color-bg-settings-row` tokens.css:110 |
| `--dcf-color-bg-sidebar` | `--dcf-harness-color-bg-sidebar` | — (new harness token) | `oklch(0.968 0 0)` | `oklch(0.180 0.002 250)` | `--dcf-color-bg-sidebar` tokens.css:111 |
| `--dcf-color-bg-terminal` | `--dcf-harness-color-bg-terminal` | — (new harness token) | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-color-bg-terminal` tokens.css:112 |
| `--dcf-color-bg-terminal-opaque` | `--dcf-harness-color-bg-terminal-opaque` | — (new harness token) | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-color-bg-terminal-opaque` tokens.css:113 |
| `--dcf-color-bg-tertiary` | `--dcf-harness-color-bg-tertiary` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-color-bg-tertiary` tokens.css:114 |
| `--dcf-color-bg-topbar` | `--dcf-harness-color-bg-topbar` | — (new harness token) | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-color-bg-topbar` tokens.css:115 |
| `--dcf-color-bg-topbar-raised` | `--dcf-harness-color-bg-topbar-raised` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-color-bg-topbar-raised` tokens.css:116 |
| `--dcf-color-border` | `--dcf-harness-color-border` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border` tokens.css:117 |
| `--dcf-color-border-agents-sheet` | `--dcf-harness-color-border-agents-sheet` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border-agents-sheet` tokens.css:118 |
| `--dcf-color-border-command-palette` | `--dcf-harness-color-border-command-palette` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 2%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 2%, transparent)` | `--dcf-color-border-command-palette` tokens.css:119 |
| `--dcf-color-border-import-modal` | `--dcf-harness-color-border-import-modal` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border-import-modal` tokens.css:120 |
| `--dcf-color-border-overlay` | `--dcf-harness-color-border-overlay` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 2%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 2%, transparent)` | `--dcf-color-border-overlay` tokens.css:121 |
| `--dcf-color-border-settings` | `--dcf-harness-color-border-settings` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border-settings` tokens.css:122 |
| `--dcf-color-border-settings-dialog` | `--dcf-harness-color-border-settings-dialog` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 2%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 2%, transparent)` | `--dcf-color-border-settings-dialog` tokens.css:123 |
| `--dcf-color-border-settings-dialog-header` | `--dcf-harness-color-border-settings-dialog-header` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border-settings-dialog-header` tokens.css:124 |
| `--dcf-color-border-settings-input` | `--dcf-harness-color-border-settings-input` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 3%)` | `--dcf-color-border-settings-input` tokens.css:125, 563 |
| `--dcf-color-border-settings-menu` | `--dcf-harness-color-border-settings-menu` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 2%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 2%, transparent)` | `--dcf-color-border-settings-menu` tokens.css:126 |
| `--dcf-color-border-topbar` | `--dcf-harness-color-border-topbar` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border-topbar` tokens.css:128 |
| `--dcf-color-border-topbar-strong` | `--dcf-harness-color-border-topbar-strong` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-color-border-topbar-strong` tokens.css:129 |
| `--dcf-color-border-welcome-panel` | `--dcf-harness-color-border-welcome-panel` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-color-border-welcome-panel` tokens.css:130 |
| `--dcf-color-brand-logo` | `--dcf-harness-color-brand-logo` | — (new harness token) | `#338ad3` | `#338ad3` | `--dcf-color-brand-logo` tokens.css:131 |
| `--dcf-color-brand-logo-bright` | `--dcf-harness-color-brand-logo-bright` | — (new harness token) | `#2f6da4` | `#66a4de` | `--dcf-color-brand-logo-bright` tokens.css:132, 564 |
| `--dcf-color-brand-logo-foreground` | `--dcf-harness-color-brand-logo-foreground` | — (new harness token) | `#ffffff` | `#ffffff` | `--dcf-color-brand-logo-foreground` tokens.css:133 |
| `--dcf-color-brand-logo-text` | `--dcf-harness-color-brand-logo-text` | — (new harness token) | `#2f6da4` | `#66a4de` | `--dcf-color-brand-logo-text` tokens.css:134, 565 |
| `--dcf-color-chat-file-bg` | `--dcf-harness-color-chat-file-bg` | — (new harness token) | `color-mix(in srgb, #338ad3 12%, transparent)` | `color-mix(in srgb, #338ad3 16%, transparent)` | `--dcf-color-chat-file-bg` tokens.css:135, 566 |
| `--dcf-color-chat-file-bg-hover` | `--dcf-harness-color-chat-file-bg-hover` | — (new harness token) | `color-mix(in srgb, #338ad3 18%, transparent)` | `color-mix(in srgb, #338ad3 24%, transparent)` | `--dcf-color-chat-file-bg-hover` tokens.css:136, 567 |
| `--dcf-color-chat-file-text` | `--dcf-harness-color-chat-file-text` | — (new harness token) | `color-mix(in srgb, #2f6da4 40%, oklch(0.18 0 0))` | `color-mix(in srgb, #66a4de 45%, oklch(0.970 0.002 250))` | `--dcf-color-chat-file-text` tokens.css:137, 568 |
| `--dcf-color-danger-strong` | `--dcf-harness-color-danger-strong` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-color-danger-strong` tokens.css:139 |
| `--dcf-color-overlay-subtle` | `--dcf-harness-color-overlay-subtle` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 2%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 1.8%, transparent)` | `--dcf-color-overlay-subtle` tokens.css:143, 570 |
| `--dcf-color-preview-bg` | `--dcf-harness-color-preview-bg` | — (new harness token) | `#f7f8fb` | `#f7f8fb` | `--dcf-color-preview-bg` tokens.css:144 |
| `--dcf-color-preview-body` | `--dcf-harness-color-preview-body` | — (new harness token) | `#526070` | `#526070` | `--dcf-color-preview-body` tokens.css:145 |
| `--dcf-color-preview-card-border` | `--dcf-harness-color-preview-card-border` | — (new harness token) | `#d7dee8` | `#d7dee8` | `--dcf-color-preview-card-border` tokens.css:146 |
| `--dcf-color-preview-fg` | `--dcf-harness-color-preview-fg` | — (new harness token) | `#17202a` | `#17202a` | `--dcf-color-preview-fg` tokens.css:147 |
| `--dcf-color-preview-heading` | `--dcf-harness-color-preview-heading` | — (new harness token) | `#111827` | `#111827` | `--dcf-color-preview-heading` tokens.css:148 |
| `--dcf-color-preview-link` | `--dcf-harness-color-preview-link` | — (new harness token) | `#2f5b9d` | `#2f5b9d` | `--dcf-color-preview-link` tokens.css:149 |
| `--dcf-color-preview-muted` | `--dcf-harness-color-preview-muted` | — (new harness token) | `#687384` | `#687384` | `--dcf-color-preview-muted` tokens.css:150 |
| `--dcf-color-preview-success-bg` | `--dcf-harness-color-preview-success-bg` | — (new harness token) | `#e7f8ed` | `#e7f8ed` | `--dcf-color-preview-success-bg` tokens.css:151 |
| `--dcf-color-preview-terminal-bg` | `--dcf-harness-color-preview-terminal-bg` | — (new harness token) | `#0f172a` | `#0f172a` | `--dcf-color-preview-terminal-bg` tokens.css:152 |
| `--dcf-color-preview-terminal-border` | `--dcf-harness-color-preview-terminal-border` | — (new harness token) | `#dce4ef` | `#dce4ef` | `--dcf-color-preview-terminal-border` tokens.css:153 |
| `--dcf-color-preview-terminal-fg` | `--dcf-harness-color-preview-terminal-fg` | — (new harness token) | `#cbd5e1` | `#cbd5e1` | `--dcf-color-preview-terminal-fg` tokens.css:154 |
| `--dcf-color-preview-tile-bg` | `--dcf-harness-color-preview-tile-bg` | — (new harness token) | `#fbfcfe` | `#fbfcfe` | `--dcf-color-preview-tile-bg` tokens.css:155 |
| `--dcf-color-preview-tile-border` | `--dcf-harness-color-preview-tile-border` | — (new harness token) | `#e1e7ef` | `#e1e7ef` | `--dcf-color-preview-tile-border` tokens.css:156 |
| `--dcf-color-project-accent-mint` | `--dcf-harness-color-project-accent-mint` | — (new harness token) | `oklch(0.72 0 0)` | `oklch(0.84 0 0)` | `--dcf-color-project-accent-mint` tokens.css:157 |
| `--dcf-color-project-accent-sky` | `--dcf-harness-color-project-accent-sky` | — (new harness token) | `oklch(0.52 0 0)` | `oklch(0.6 0 0)` | `--dcf-color-project-accent-sky` tokens.css:158 |
| `--dcf-color-project-accent-violet` | `--dcf-harness-color-project-accent-violet` | — (new harness token) | `#c4b5fd` | `#c4b5fd` | `--dcf-color-project-accent-violet` tokens.css:159 |
| `--dcf-color-purple` | `--dcf-harness-color-purple` | — (new harness token) | `oklch(0.32 0 0)` | `oklch(0.4 0 0)` | `--dcf-color-purple` tokens.css:160 |
| `--dcf-color-scrollbar` | `--dcf-harness-color-scrollbar` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 12%, transparent)` | `--dcf-color-scrollbar` tokens.css:162 |
| `--dcf-color-scrollbar-board` | `--dcf-harness-color-scrollbar-board` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 26%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 26%, transparent)` | `--dcf-color-scrollbar-board` tokens.css:163 |
| `--dcf-color-scrollbar-board-hover` | `--dcf-harness-color-scrollbar-board-hover` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 45%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 45%, transparent)` | `--dcf-color-scrollbar-board-hover` tokens.css:164 |
| `--dcf-color-settings-accent` | `--dcf-harness-color-settings-accent` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-settings-accent` tokens.css:165 |
| `--dcf-color-settings-switch-on` | `--dcf-harness-color-settings-switch-on` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-color-settings-switch-on` tokens.css:166 |
| `--dcf-color-status-exited` | `--dcf-harness-color-status-exited` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-color-status-exited` tokens.css:167 |
| `--dcf-color-status-idle` | `--dcf-harness-color-status-idle` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-status-idle` tokens.css:168 |
| `--dcf-color-status-in-review` | `--dcf-harness-color-status-in-review` | — (new harness token) | `#d97706` | `#f59e0b` | `--dcf-color-status-in-review` tokens.css:169, 572 |
| `--dcf-color-status-merged` | `--dcf-harness-color-status-merged` | — (new harness token) | `#9333ea` | `#c084fc` | `--dcf-color-status-merged` tokens.css:170, 573 |
| `--dcf-color-status-needs-you` | `--dcf-harness-color-status-needs-you` | — (new harness token) | `#c2412d` | `#f06445` | `--dcf-color-status-needs-you` tokens.css:171, 574 |
| `--dcf-color-status-ready` | `--dcf-harness-color-status-ready` | — (new harness token) | `#16a34a` | `#4ade80` | `--dcf-color-status-ready` tokens.css:172, 575 |
| `--dcf-color-status-terminated` | `--dcf-harness-color-status-terminated` | — (new harness token) | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-color-status-terminated` tokens.css:173, 576 |
| `--dcf-color-status-terminated-foreground` | `--dcf-harness-color-status-terminated-foreground` | — (new harness token) | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-color-status-terminated-foreground` tokens.css:174, 577 |
| `--dcf-color-status-unknown` | `--dcf-harness-color-status-unknown` | — (new harness token) | `oklch(0.32 0 0)` | `oklch(0.4 0 0)` | `--dcf-color-status-unknown` tokens.css:175 |
| `--dcf-color-status-validating` | `--dcf-harness-color-status-validating` | — (new harness token) | `#9b4871` | `#e58bb5` | `--dcf-color-status-validating` tokens.css:176, 578 |
| `--dcf-color-success-bright` | `--dcf-harness-color-success-bright` | — (new harness token) | `oklch(0.72 0 0)` | `oklch(0.84 0 0)` | `--dcf-color-success-bright` tokens.css:179 |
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
| `--dcf-color-text-agents-sheet-description` | `--dcf-harness-color-text-agents-sheet-description` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-agents-sheet-description` tokens.css:200 |
| `--dcf-color-text-agents-sheet-label` | `--dcf-harness-color-text-agents-sheet-label` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-agents-sheet-label` tokens.css:201 |
| `--dcf-color-text-agents-sheet-title` | `--dcf-harness-color-text-agents-sheet-title` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-agents-sheet-title` tokens.css:202 |
| `--dcf-color-text-command-item` | `--dcf-harness-color-text-command-item` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-command-item` tokens.css:203 |
| `--dcf-color-text-command-muted` | `--dcf-harness-color-text-command-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-command-muted` tokens.css:204 |
| `--dcf-color-text-command-placeholder` | `--dcf-harness-color-text-command-placeholder` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-command-placeholder` tokens.css:205 |
| `--dcf-color-text-danger` | `--dcf-harness-color-text-danger` | — (new harness token) | `#9d0006` | `#ff8a80` | `--dcf-color-text-danger` tokens.css:328, 1057 |
| — (new harness token) | `--dcf-harness-color-text-success` | — (new harness token) | `#166534` | `#4ade80` | success text counterpart of `--dcf-color-text-danger` tokens.css:344, 1073 |
| — (new harness token) | `--dcf-harness-color-text-on-success` | — (new harness token) | `#041a0c` | `#041a0c` | dark ink for text on the success fill in both palettes tokens.css:345, 1074 |
| `--dcf-color-text-import-muted` | `--dcf-harness-color-text-import-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-import-muted` tokens.css:206 |
| `--dcf-color-text-import-sep` | `--dcf-harness-color-text-import-sep` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-import-sep` tokens.css:207 |
| `--dcf-color-text-import-title` | `--dcf-harness-color-text-import-title` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-import-title` tokens.css:208 |
| `--dcf-color-text-markdown-code` | `--dcf-harness-color-text-markdown-code` | — (new harness token) | `#2f6da4` | `#66a4de` | `--dcf-color-text-markdown-code` tokens.css:209 |
| `--dcf-color-text-markdown-link` | `--dcf-harness-color-text-markdown-link` | — (new harness token) | `#2f6da4` | `#66a4de` | `--dcf-color-text-markdown-link` tokens.css:210 |
| `--dcf-color-text-markdown-link-hover` | `--dcf-harness-color-text-markdown-link-hover` | — (new harness token) | `#295984` | `#88b8e5` | `--dcf-color-text-markdown-link-hover` tokens.css:211, 596 |
| `--dcf-color-text-muted` | `--dcf-harness-color-text-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-muted` tokens.css:212 |
| `--dcf-color-text-primary` | `--dcf-harness-color-text-primary` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-primary` tokens.css:214 |
| `--dcf-color-text-settings-input` | `--dcf-harness-color-text-settings-input` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-settings-input` tokens.css:215 |
| `--dcf-color-text-settings-muted` | `--dcf-harness-color-text-settings-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-settings-muted` tokens.css:216 |
| `--dcf-color-text-settings-placeholder` | `--dcf-harness-color-text-settings-placeholder` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-settings-placeholder` tokens.css:217 |
| `--dcf-color-text-settings-row` | `--dcf-harness-color-text-settings-row` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-settings-row` tokens.css:218 |
| `--dcf-color-text-settings-title` | `--dcf-harness-color-text-settings-title` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-settings-title` tokens.css:219 |
| `--dcf-color-text-terminal` | `--dcf-harness-color-text-terminal` | — (new harness token) | `#3d3d3d` | `#d6d6d6` | `--dcf-color-text-terminal` tokens.css:220, 598 |
| `--dcf-color-text-terminal-dim` | `--dcf-harness-color-text-terminal-dim` | — (new harness token) | `#757575` | `#8e8e8e` | `--dcf-color-text-terminal-dim` tokens.css:221, 599 |
| `--dcf-color-text-topbar` | `--dcf-harness-color-text-topbar` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-color-text-topbar` tokens.css:222 |
| `--dcf-color-text-topbar-muted` | `--dcf-harness-color-text-topbar-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-color-text-topbar-muted` tokens.css:223 |
| `--dcf-color-text-topbar-passive` | `--dcf-harness-color-text-topbar-passive` | — (new harness token) | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-color-text-topbar-passive` tokens.css:224, 600 |
| `--dcf-destructive` | `--dcf-harness-destructive` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-destructive` tokens.css:227, 601 |
| `--dcf-ease-in-out` | `--dcf-harness-ease-in-out` | — (new harness token) | `cubic-bezier(0.77, 0, 0.175, 1)` | `cubic-bezier(0.77, 0, 0.175, 1)` | `--dcf-ease-in-out` tokens.css:383 |
| `--dcf-fg` | `--dcf-harness-fg` | — (new harness token) | `#121212` | `#f4f5f6` | `--dcf-fg` tokens.css:228 |
| `--dcf-fg-muted` | `--dcf-harness-fg-muted` | — (new harness token) | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | `--dcf-fg-muted` tokens.css:229 |
| `--dcf-fg-passive` | `--dcf-harness-fg-passive` | — (new harness token) | `oklch(0.62 0 0)` | `oklch(0.48 0 0)` | `--dcf-fg-passive` tokens.css:230 |
| `--dcf-font-mono` | `--dcf-harness-font-mono` | — (new harness token) | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `--dcf-font-mono` tokens.css:312 |
| `--dcf-font-sans` | `--dcf-harness-font-sans` | — (new harness token) | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `--dcf-font-sans` tokens.css:313 |
| `--dcf-font-size-2xs` | `--dcf-harness-font-size-2xs` | — (new harness token) | `10.5px` | `10.5px` | `--dcf-font-size-2xs` tokens.css:314 |
| `--dcf-font-size-base` | `--dcf-harness-font-size-base` | — (new harness token) | `13px` | `13px` | `--dcf-font-size-base` tokens.css:315 |
| `--dcf-font-size-caption` | `--dcf-harness-font-size-caption` | — (new harness token) | `11px` | `11px` | `--dcf-font-size-caption` tokens.css:317 |
| `--dcf-font-size-command-input` | `--dcf-harness-font-size-command-input` | — (new harness token) | `16px` | `16px` | `--dcf-font-size-command-input` tokens.css:318 |
| `--dcf-font-size-heading-lg` | `--dcf-harness-font-size-heading-lg` | — (new harness token) | `22px` | `22px` | `--dcf-font-size-heading-lg` tokens.css:320 |
| `--dcf-font-size-md-sm` | `--dcf-harness-font-size-md-sm` | — (new harness token) | `12.5px` | `12.5px` | `--dcf-font-size-md-sm` tokens.css:323 |
| `--dcf-font-size-nano` | `--dcf-harness-font-size-nano` | — (new harness token) | `8px` | `8px` | `--dcf-font-size-nano` tokens.css:324 |
| `--dcf-font-size-settings-title` | `--dcf-harness-font-size-settings-title` | — (new harness token) | `28px` | `28px` | `--dcf-font-size-settings-title` tokens.css:325 |
| `--dcf-font-size-sm-md` | `--dcf-harness-font-size-sm-md` | — (new harness token) | `11.5px` | `11.5px` | `--dcf-font-size-sm-md` tokens.css:327 |
| `--dcf-font-size-subtitle` | `--dcf-harness-font-size-subtitle` | — (new harness token) | `15px` | `15px` | `--dcf-font-size-subtitle` tokens.css:328 |
| `--dcf-font-size-xs` | `--dcf-harness-font-size-xs` | — (new harness token) | `10px` | `10px` | `--dcf-font-size-xs` tokens.css:329 |
| `--dcf-gap-topbar-control` | `--dcf-harness-gap-topbar-control` | — (new harness token) | `4px` | `4px` | `--dcf-gap-topbar-control` tokens.css:392 |
| `--dcf-green` | `--dcf-harness-green` | — (new harness token) | `#16a34a` | `#4ade80` | `--dcf-green` tokens.css:232 |
| `--dcf-input` | `--dcf-harness-input` | — (new harness token) | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | `--dcf-input` tokens.css:233, 603 |
| `--dcf-interactive-active` | `--dcf-harness-interactive-active` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 7%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 7%, transparent)` | `--dcf-interactive-active` tokens.css:234 |
| `--dcf-interactive-hover` | `--dcf-harness-interactive-hover` | — (new harness token) | `color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)` | `color-mix(in oklch, oklch(0.970 0.002 250) 4%, transparent)` | `--dcf-interactive-hover` tokens.css:235 |
| `--dcf-leading-command-item` | `--dcf-harness-leading-command-item` | — (new harness token) | `22px` | `22px` | `--dcf-leading-command-item` tokens.css:332 |
| `--dcf-leading-settings-mobile-hint` | `--dcf-harness-leading-settings-mobile-hint` | — (new harness token) | `14px` | `14px` | `--dcf-leading-settings-mobile-hint` tokens.css:333 |
| `--dcf-leading-settings-mobile-title` | `--dcf-harness-leading-settings-mobile-title` | — (new harness token) | `22px` | `22px` | `--dcf-leading-settings-mobile-title` tokens.css:334 |
| `--dcf-leading-settings-mobile-warning` | `--dcf-harness-leading-settings-mobile-warning` | — (new harness token) | `15px` | `15px` | `--dcf-leading-settings-mobile-warning` tokens.css:335 |
| `--dcf-line-height-body-md` | `--dcf-harness-line-height-body-md` | — (new harness token) | `1.55` | `1.55` | `--dcf-line-height-body-md` tokens.css:336 |
| `--dcf-line-height-loose` | `--dcf-harness-line-height-loose` | — (new harness token) | `1.7` | `1.7` | `--dcf-line-height-loose` tokens.css:337 |
| `--dcf-opacity-control-disabled` | `--dcf-harness-opacity-control-disabled` | — (new harness token) | `0.35` | `0.35` | `--dcf-opacity-control-disabled` tokens.css:393 |
| `--dcf-orange` | `--dcf-harness-orange` | — (new harness token) | `#2563eb` | `#60a5fa` | `--dcf-orange` tokens.css:238 |
| `--dcf-popover-foreground` | `--dcf-harness-popover-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-popover-foreground` tokens.css:240, 607 |
| `--dcf-radius` | `--dcf-harness-radius` | — (new harness token) | `0.625rem` | `0.625rem` | `--dcf-radius` tokens.css:261 |
| `--dcf-radius-agents-sheet` | `--dcf-harness-radius-agents-sheet` | — (new harness token) | `calc(18px - 6px)` | `calc(18px - 6px)` | `--dcf-radius-agents-sheet` tokens.css:262 |
| `--dcf-radius-center-panel` | `--dcf-harness-radius-center-panel` | — (new harness token) | `calc(18px - 6px)` | `calc(18px - 6px)` | `--dcf-radius-center-panel` tokens.css:263 |
| `--dcf-radius-chat-composer` | `--dcf-harness-radius-chat-composer` | — (new harness token) | `20px` | `20px` | `--dcf-radius-chat-composer` tokens.css:264 |
| `--dcf-radius-command-item` | `--dcf-harness-radius-command-item` | — (new harness token) | `6px` | `6px` | `--dcf-radius-command-item` tokens.css:265 |
| `--dcf-radius-command-palette` | `--dcf-harness-radius-command-palette` | — (new harness token) | `calc(0.625rem * 1.4)` | `calc(0.625rem * 1.4)` | `--dcf-radius-command-palette` tokens.css:266 |
| `--dcf-radius-full` | `--dcf-harness-radius-full` | — (new harness token) | `999px` | `999px` | `--dcf-radius-full` tokens.css:267 |
| `--dcf-radius-settings-action` | `--dcf-harness-radius-settings-action` | — (new harness token) | `16px` | `16px` | `--dcf-radius-settings-action` tokens.css:271 |
| `--dcf-radius-settings-dialog-lg` | `--dcf-harness-radius-settings-dialog-lg` | — (new harness token) | `24px` | `24px` | `--dcf-radius-settings-dialog-lg` tokens.css:272 |
| `--dcf-radius-settings-panel` | `--dcf-harness-radius-settings-panel` | — (new harness token) | `0.625rem` | `0.625rem` | `--dcf-radius-settings-panel` tokens.css:273 |
| `--dcf-radius-settings-row` | `--dcf-harness-radius-settings-row` | — (new harness token) | `16px` | `16px` | `--dcf-radius-settings-row` tokens.css:274 |
| `--dcf-radius-swatch` | `--dcf-harness-radius-swatch` | — (new harness token) | `2px` | `2px` | `--dcf-radius-swatch` tokens.css:276 |
| `--dcf-radius-topbar-control` | `--dcf-harness-radius-topbar-control` | — (new harness token) | `7px` | `7px` | `--dcf-radius-topbar-control` tokens.css:277 |
| `--dcf-radius-welcome-panel` | `--dcf-harness-radius-welcome-panel` | — (new harness token) | `calc(18px - 6px)` | `calc(18px - 6px)` | `--dcf-radius-welcome-panel` tokens.css:278 |
| `--dcf-radius-window` | `--dcf-harness-radius-window` | — (new harness token) | `18px` | `18px` | `--dcf-radius-window` tokens.css:279 |
| `--dcf-red` | `--dcf-harness-red` | — (new harness token) | `#9d0006` | `#fb4934` | `--dcf-red` tokens.css:243 |
| `--dcf-ring-width-focus` | `--dcf-harness-ring-width-focus` | — (new harness token) | `3px` | `3px` | `--dcf-ring-width-focus` tokens.css:394 |
| `--dcf-scale-press` | `--dcf-harness-scale-press` | — (new harness token) | `0.97` | `0.97` | `--dcf-scale-press` tokens.css:385 |
| `--dcf-secondary` | `--dcf-harness-secondary` | — (new harness token) | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-secondary` tokens.css:245, 611 |
| `--dcf-secondary-foreground` | `--dcf-harness-secondary-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-secondary-foreground` tokens.css:246, 612 |
| `--dcf-shadow-chat-composer` | `--dcf-harness-shadow-chat-composer` | — (new harness token) | `0 0 0 1px color-mix(in oklch, var(--dcf-harness-fg) 8%, transparent), 0 1px 2px color-mix(in oklch, var(--dcf-harness-fg) 4%, transparent), 0 8px 24px -10px color-mix(in oklch, var(--dcf-harness-fg) 10%, transparent)` | `none` | `--dcf-shadow-chat-composer` tokens.css:554, 1163 |
| `--dcf-shadow-command-palette` | `--dcf-harness-shadow-command-palette` | — (new harness token) | `0 4px 12px -4px color-mix(in oklch, oklch(0.18 0 0) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` | `--dcf-shadow-command-palette` tokens.css:364 |
| `--dcf-shadow-control-inset` | `--dcf-harness-shadow-control-inset` | — (new harness token) | `inset 0 1px 0 oklch(100% 0 0 / 12%), inset 0 -1px 0 oklch(0% 0 0 / 8%), 0 1px 3px oklch(0% 0 0 / 1%)` | `inset 0 1px 0 oklch(100% 0 0 / 12%), inset 0 -1px 0 oklch(0% 0 0 / 8%), 0 1px 3px oklch(0% 0 0 / 1%)` | `--dcf-shadow-control-inset` tokens.css:365 |
| `--dcf-shadow-import-modal` | `--dcf-harness-shadow-import-modal` | — (new harness token) | `0 4px 12px -4px color-mix(in oklch, oklch(0.18 0 0) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` | `--dcf-shadow-import-modal` tokens.css:366 |
| `--dcf-shadow-popover` | `--dcf-harness-shadow-popover` | — (new harness token) | `0 4px 12px -4px color-mix(in oklch, oklch(0.18 0 0) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` | `--dcf-shadow-popover` tokens.css:367, 626 |
| `--dcf-shadow-settings-dialog` | `--dcf-harness-shadow-settings-dialog` | — (new harness token) | `0 4px 12px -4px color-mix(in oklch, oklch(0.18 0 0) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` | `--dcf-shadow-settings-dialog` tokens.css:368 |
| `--dcf-shadow-settings-qr` | `--dcf-harness-shadow-settings-qr` | — (new harness token) | `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 3%, transparent), 0 12px 30px color-mix(in oklch, oklch(0.18 0 0) 10%, transparent)` | `0 1px 0 color-mix(in oklch, oklch(0.210 0.002 250) 40%, transparent), 0 12px 32px color-mix(in oklch, oklch(0.210 0.002 250) 50%, transparent)` | `--dcf-shadow-settings-qr` tokens.css:369 |
| `--dcf-sidebar-accent` | `--dcf-harness-sidebar-accent` | — (new harness token) | `oklch(0.94 0 0)` | `oklch(0.295 0.002 250)` | `--dcf-sidebar-accent` tokens.css:248, 614 |
| `--dcf-sidebar-accent-foreground` | `--dcf-harness-sidebar-accent-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-sidebar-accent-foreground` tokens.css:249, 615 |
| `--dcf-sidebar-border` | `--dcf-harness-sidebar-border` | — (new harness token) | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | `--dcf-sidebar-border` tokens.css:250 |
| `--dcf-sidebar-foreground` | `--dcf-harness-sidebar-foreground` | — (new harness token) | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | `--dcf-sidebar-foreground` tokens.css:251, 616 |
| `--dcf-sidebar-primary` | `--dcf-harness-sidebar-primary` | — (new harness token) | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | `--dcf-sidebar-primary` tokens.css:252, 617 |
| `--dcf-sidebar-primary-foreground` | `--dcf-harness-sidebar-primary-foreground` | — (new harness token) | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-sidebar-primary-foreground` tokens.css:253, 618 |
| `--dcf-sidebar-ring` | `--dcf-harness-sidebar-ring` | — (new harness token) | `oklch(0.64 0 0)` | `oklch(0.62 0 0)` | `--dcf-sidebar-ring` tokens.css:254, 619 |
| `--dcf-size-agent-shell-tab-max` | `--dcf-harness-size-agent-shell-tab-max` | — (new harness token) | `192px` | `192px` | `--dcf-size-agent-shell-tab-max` tokens.css:395 |
| `--dcf-size-board-empty` | `--dcf-harness-size-board-empty` | — (new harness token) | `460px` | `460px` | `--dcf-size-board-empty` tokens.css:396 |
| `--dcf-size-branch-chip` | `--dcf-harness-size-branch-chip` | — (new harness token) | `13rem` | `13rem` | `--dcf-size-branch-chip` tokens.css:397 |
| `--dcf-size-browser-min` | `--dcf-harness-size-browser-min` | — (new harness token) | `320px` | `320px` | `--dcf-size-browser-min` tokens.css:398 |
| `--dcf-size-browser-url` | `--dcf-harness-size-browser-url` | — (new harness token) | `29px` | `29px` | `--dcf-size-browser-url` tokens.css:399 |
| `--dcf-size-center-panel-bottom-inset` | `--dcf-harness-size-center-panel-bottom-inset` | — (new harness token) | `14px` | `14px` | `--dcf-size-center-panel-bottom-inset` tokens.css:400 |
| `--dcf-size-center-panel-inline-inset` | `--dcf-harness-size-center-panel-inline-inset` | — (new harness token) | `16px` | `16px` | `--dcf-size-center-panel-inline-inset` tokens.css:401 |
| `--dcf-size-center-panel-inset` | `--dcf-harness-size-center-panel-inset` | — (new harness token) | `24px` | `24px` | `--dcf-size-center-panel-inset` tokens.css:402 |
| `--dcf-size-center-panel-inset-mac` | `--dcf-harness-size-center-panel-inset-mac` | — (new harness token) | `6px` | `6px` | `--dcf-size-center-panel-inset-mac` tokens.css:403 |
| `--dcf-size-command-item-inset` | `--dcf-harness-size-command-item-inset` | — (new harness token) | `6px` | `6px` | `--dcf-size-command-item-inset` tokens.css:404 |
| `--dcf-size-command-item-pad-l` | `--dcf-harness-size-command-item-pad-l` | — (new harness token) | `14px` | `14px` | `--dcf-size-command-item-pad-l` tokens.css:405 |
| `--dcf-size-command-pad-x` | `--dcf-harness-size-command-pad-x` | — (new harness token) | `16px` | `16px` | `--dcf-size-command-pad-x` tokens.css:406 |
| `--dcf-size-command-palette` | `--dcf-harness-size-command-palette` | — (new harness token) | `720px` | `720px` | `--dcf-size-command-palette` tokens.css:407 |
| `--dcf-size-command-palette-list-max` | `--dcf-harness-size-command-palette-list-max` | — (new harness token) | `420px` | `420px` | `--dcf-size-command-palette-list-max` tokens.css:408 |
| `--dcf-size-command-palette-list-vh` | `--dcf-harness-size-command-palette-list-vh` | — (new harness token) | `50vh` | `50vh` | `--dcf-size-command-palette-list-vh` tokens.css:409 |
| `--dcf-size-command-palette-top` | `--dcf-harness-size-command-palette-top` | — (new harness token) | `14vh` | `14vh` | `--dcf-size-command-palette-top` tokens.css:410 |
| `--dcf-size-command-subtitle-max` | `--dcf-harness-size-command-subtitle-max` | — (new harness token) | `45%` | `45%` | `--dcf-size-command-subtitle-max` tokens.css:411 |
| `--dcf-size-composer-prompt-min` | `--dcf-harness-size-composer-prompt-min` | — (new harness token) | `112px` | `112px` | `--dcf-size-composer-prompt-min` tokens.css:412 |
| `--dcf-size-composer-start-button` | `--dcf-harness-size-composer-start-button` | — (new harness token) | `7.25rem` | `7.25rem` | `--dcf-size-composer-start-button` tokens.css:413 |
| `--dcf-size-composer-toolbar-height` | `--dcf-harness-size-composer-toolbar-height` | — (new harness token) | `32px` | `32px` | `--dcf-size-composer-toolbar-height` tokens.css:414 |
| `--dcf-size-content-max` | `--dcf-harness-size-content-max` | — (new harness token) | `320px` | `320px` | `--dcf-size-content-max` tokens.css:415 |
| `--dcf-size-control-board` | `--dcf-harness-size-control-board` | — (new harness token) | `36px` | `36px` | `--dcf-size-control-board` tokens.css:416 |
| `--dcf-size-control-board-sm` | `--dcf-harness-size-control-board-sm` | — (new harness token) | `30px` | `30px` | `--dcf-size-control-board-sm` tokens.css:417 |
| `--dcf-size-control-form` | `--dcf-harness-size-control-form` | — (new harness token) | `32px` | `32px` | `--dcf-size-control-form` tokens.css:418 |
| `--dcf-size-control-lg` | `--dcf-harness-size-control-lg` | — (new harness token) | `34px` | `34px` | `--dcf-size-control-lg` tokens.css:419 |
| `--dcf-size-control-md` | `--dcf-harness-size-control-md` | — (new harness token) | `28px` | `28px` | `--dcf-size-control-md` tokens.css:420 |
| `--dcf-size-control-sm` | `--dcf-harness-size-control-sm` | — (new harness token) | `24px` | `24px` | `--dcf-size-control-sm` tokens.css:421 |
| `--dcf-size-control-xl` | `--dcf-harness-size-control-xl` | — (new harness token) | `38px` | `38px` | `--dcf-size-control-xl` tokens.css:422 |
| `--dcf-size-control-xs` | `--dcf-harness-size-control-xs` | — (new harness token) | `20px` | `20px` | `--dcf-size-control-xs` tokens.css:423 |
| `--dcf-size-daemon-failure-details-max` | `--dcf-harness-size-daemon-failure-details-max` | — (new harness token) | `10rem` | `10rem` | `--dcf-size-daemon-failure-details-max` tokens.css:424 |
| `--dcf-size-daemon-failure-toast` | `--dcf-harness-size-daemon-failure-toast` | — (new harness token) | `22rem` | `22rem` | `--dcf-size-daemon-failure-toast` tokens.css:425 |
| `--dcf-size-dialog-lg` | `--dcf-harness-size-dialog-lg` | — (new harness token) | `440px` | `440px` | `--dcf-size-dialog-lg` tokens.css:426 |
| `--dcf-size-dialog-md` | `--dcf-harness-size-dialog-md` | — (new harness token) | `420px` | `420px` | `--dcf-size-dialog-md` tokens.css:427 |
| `--dcf-size-dialog-orchestrator` | `--dcf-harness-size-dialog-orchestrator` | — (new harness token) | `460px` | `460px` | `--dcf-size-dialog-orchestrator` tokens.css:428 |
| `--dcf-size-dialog-xl` | `--dcf-harness-size-dialog-xl` | — (new harness token) | `560px` | `560px` | `--dcf-size-dialog-xl` tokens.css:429 |
| `--dcf-size-dot-sm` | `--dcf-harness-size-dot-sm` | — (new harness token) | `7px` | `7px` | `--dcf-size-dot-sm` tokens.css:430 |
| `--dcf-size-empty-offset-y` | `--dcf-harness-size-empty-offset-y` | — (new harness token) | `5vh` | `5vh` | `--dcf-size-empty-offset-y` tokens.css:431 |
| `--dcf-size-flex-min` | `--dcf-harness-size-flex-min` | — (new harness token) | `0px` | `0px` | `--dcf-size-flex-min` tokens.css:432 |
| `--dcf-size-font-size-label` | `--dcf-harness-size-font-size-label` | — (new harness token) | `44px` | `44px` | `--dcf-size-font-size-label` tokens.css:433 |
| `--dcf-size-hairline` | `--dcf-harness-size-hairline` | — (new harness token) | `1px` | `1px` | `--dcf-size-hairline` tokens.css:434 |
| `--dcf-size-icon-2xs` | `--dcf-harness-size-icon-2xs` | — (new harness token) | `12px` | `12px` | `--dcf-size-icon-2xs` tokens.css:435 |
| `--dcf-size-icon-base` | `--dcf-harness-size-icon-base` | — (new harness token) | `16px` | `16px` | `--dcf-size-icon-base` tokens.css:436 |
| `--dcf-size-icon-lg` | `--dcf-harness-size-icon-lg` | — (new harness token) | `15px` | `15px` | `--dcf-size-icon-lg` tokens.css:437 |
| `--dcf-size-icon-md` | `--dcf-harness-size-icon-md` | — (new harness token) | `14px` | `14px` | `--dcf-size-icon-md` tokens.css:438 |
| `--dcf-size-icon-sm` | `--dcf-harness-size-icon-sm` | — (new harness token) | `13px` | `13px` | `--dcf-size-icon-sm` tokens.css:439 |
| `--dcf-size-icon-xl` | `--dcf-harness-size-icon-xl` | — (new harness token) | `18px` | `18px` | `--dcf-size-icon-xl` tokens.css:440 |
| `--dcf-size-icon-xs` | `--dcf-harness-size-icon-xs` | — (new harness token) | `9px` | `9px` | `--dcf-size-icon-xs` tokens.css:441 |
| `--dcf-size-import-dialog-padding` | `--dcf-harness-size-import-dialog-padding` | — (new harness token) | `24px` | `24px` | `--dcf-size-import-dialog-padding` tokens.css:442 |
| `--dcf-size-import-folder-dialog` | `--dcf-harness-size-import-folder-dialog` | — (new harness token) | `640px` | `640px` | `--dcf-size-import-folder-dialog` tokens.css:443 |
| `--dcf-size-import-modal-max` | `--dcf-harness-size-import-modal-max` | — (new harness token) | `896px` | `896px` | `--dcf-size-import-modal-max` tokens.css:444 |
| `--dcf-size-import-modal-padding` | `--dcf-harness-size-import-modal-padding` | — (new harness token) | `32px` | `32px` | `--dcf-size-import-modal-padding` tokens.css:445 |
| `--dcf-size-import-mode-card-min` | `--dcf-harness-size-import-mode-card-min` | — (new harness token) | `252px` | `252px` | `--dcf-size-import-mode-card-min` tokens.css:446 |
| `--dcf-size-import-mode-card-min-sm` | `--dcf-harness-size-import-mode-card-min-sm` | — (new harness token) | `292px` | `292px` | `--dcf-size-import-mode-card-min-sm` tokens.css:447 |
| `--dcf-size-import-mode-illustration` | `--dcf-harness-size-import-mode-illustration` | — (new harness token) | `178px` | `178px` | `--dcf-size-import-mode-illustration` tokens.css:448 |
| `--dcf-size-inspector-min` | `--dcf-harness-size-inspector-min` | — (new harness token) | `280px` | `280px` | `--dcf-size-inspector-min` tokens.css:449 |
| `--dcf-size-inspector-status-chip-max` | `--dcf-harness-size-inspector-status-chip-max` | — (new harness token) | `58%` | `58%` | `--dcf-size-inspector-status-chip-max` tokens.css:450 |
| `--dcf-size-inspector-tabs` | `--dcf-harness-size-inspector-tabs` | — (new harness token) | `36px` | `36px` | `--dcf-size-inspector-tabs` tokens.css:451 |
| `--dcf-size-kanban-glow` | `--dcf-harness-size-kanban-glow` | — (new harness token) | `130px` | `130px` | `--dcf-size-kanban-glow` tokens.css:452 |
| `--dcf-size-kv-label` | `--dcf-harness-size-kv-label` | — (new harness token) | `74px` | `74px` | `--dcf-size-kv-label` tokens.css:453 |
| `--dcf-size-mac-panel-header-bottom` | `--dcf-harness-size-mac-panel-header-bottom` | — (new harness token) | `calc(calc(36px + 2 * (6px + 1px)) - 6px - 1px)` | `calc(calc(36px + 2 * (6px + 1px)) - 6px - 1px)` | `--dcf-size-mac-panel-header-bottom` tokens.css:454 |
| `--dcf-size-modal-padding` | `--dcf-harness-size-modal-padding` | — (new harness token) | `24px` | `24px` | `--dcf-size-modal-padding` tokens.css:455 |
| `--dcf-size-notification-icon` | `--dcf-harness-size-notification-icon` | — (new harness token) | `26px` | `26px` | `--dcf-size-notification-icon` tokens.css:456 |
| `--dcf-size-notification-max-height` | `--dcf-harness-size-notification-max-height` | — (new harness token) | `420px` | `420px` | `--dcf-size-notification-max-height` tokens.css:457 |
| `--dcf-size-notification-width` | `--dcf-harness-size-notification-width` | — (new harness token) | `460px` | `460px` | `--dcf-size-notification-width` tokens.css:458 |
| `--dcf-size-pr-col-number` | `--dcf-harness-size-pr-col-number` | — (new harness token) | `64px` | `64px` | `--dcf-size-pr-col-number` tokens.css:459 |
| `--dcf-size-pr-col-state` | `--dcf-harness-size-pr-col-state` | — (new harness token) | `96px` | `96px` | `--dcf-size-pr-col-state` tokens.css:460 |
| `--dcf-size-pr-table-actions` | `--dcf-harness-size-pr-table-actions` | — (new harness token) | `220px` | `220px` | `--dcf-size-pr-table-actions` tokens.css:461 |
| `--dcf-size-preview-content` | `--dcf-harness-size-preview-content` | — (new harness token) | `400px` | `400px` | `--dcf-size-preview-content` tokens.css:462 |
| `--dcf-size-preview-max` | `--dcf-harness-size-preview-max` | — (new harness token) | `760px` | `760px` | `--dcf-size-preview-max` tokens.css:463 |
| `--dcf-size-resize-handle` | `--dcf-harness-size-resize-handle` | — (new harness token) | `12px` | `12px` | `--dcf-size-resize-handle` tokens.css:464 |
| `--dcf-size-resize-handle-offset` | `--dcf-harness-size-resize-handle-offset` | — (new harness token) | `6px` | `6px` | `--dcf-size-resize-handle-offset` tokens.css:465 |
| `--dcf-size-row-md` | `--dcf-harness-size-row-md` | — (new harness token) | `52px` | `52px` | `--dcf-size-row-md` tokens.css:466 |
| `--dcf-size-select-menu-max` | `--dcf-harness-size-select-menu-max` | — (new harness token) | `320px` | `320px` | `--dcf-size-select-menu-max` tokens.css:467 |
| `--dcf-size-session-pane-tab-max` | `--dcf-harness-size-session-pane-tab-max` | — (new harness token) | `112px` | `112px` | `--dcf-size-session-pane-tab-max` tokens.css:468 |
| `--dcf-size-session-tab-max` | `--dcf-harness-size-session-tab-max` | — (new harness token) | `260px` | `260px` | `--dcf-size-session-tab-max` tokens.css:469 |
| `--dcf-size-session-topbar` | `--dcf-harness-size-session-topbar` | — (new harness token) | `calc(36px + (2 * 4px))` | `calc(36px + (2 * 4px))` | `--dcf-size-session-topbar` tokens.css:470 |
| `--dcf-size-settings-action-height` | `--dcf-harness-size-settings-action-height` | — (new harness token) | `38px` | `38px` | `--dcf-size-settings-action-height` tokens.css:471 |
| `--dcf-size-settings-agent-menu-min-width` | `--dcf-harness-size-settings-agent-menu-min-width` | — (new harness token) | `20rem` | `20rem` | `--dcf-size-settings-agent-menu-min-width` tokens.css:472 |
| `--dcf-size-settings-dialog` | `--dcf-harness-size-settings-dialog` | — (new harness token) | `575px` | `575px` | `--dcf-size-settings-dialog` tokens.css:473 |
| `--dcf-size-settings-dialog-height` | `--dcf-harness-size-settings-dialog-height` | — (new harness token) | `680px` | `680px` | `--dcf-size-settings-dialog-height` tokens.css:474 |
| `--dcf-size-settings-dialog-max-h` | `--dcf-harness-size-settings-dialog-max-h` | — (new harness token) | `680px` | `680px` | `--dcf-size-settings-dialog-max-h` tokens.css:475 |
| `--dcf-size-settings-dialog-wide` | `--dcf-harness-size-settings-dialog-wide` | — (new harness token) | `920px` | `920px` | `--dcf-size-settings-dialog-wide` tokens.css:476 |
| `--dcf-size-settings-inline-input-height` | `--dcf-harness-size-settings-inline-input-height` | — (new harness token) | `28px` | `28px` | `--dcf-size-settings-inline-input-height` tokens.css:477 |
| `--dcf-size-settings-inline-input-max` | `--dcf-harness-size-settings-inline-input-max` | — (new harness token) | `12rem` | `12rem` | `--dcf-size-settings-inline-input-max` tokens.css:478 |
| `--dcf-size-settings-inline-input-max-percent` | `--dcf-harness-size-settings-inline-input-max-percent` | — (new harness token) | `42%` | `42%` | `--dcf-size-settings-inline-input-max-percent` tokens.css:479 |
| `--dcf-size-settings-inline-input-min` | `--dcf-harness-size-settings-inline-input-min` | — (new harness token) | `3.5rem` | `3.5rem` | `--dcf-size-settings-inline-input-min` tokens.css:480 |
| `--dcf-size-settings-menu-min-width` | `--dcf-harness-size-settings-menu-min-width` | — (new harness token) | `9rem` | `9rem` | `--dcf-size-settings-menu-min-width` tokens.css:481 |
| `--dcf-size-settings-menu-width` | `--dcf-harness-size-settings-menu-width` | — (new harness token) | `20rem` | `20rem` | `--dcf-size-settings-menu-width` tokens.css:482 |
| `--dcf-size-settings-mobile-desc` | `--dcf-harness-size-settings-mobile-desc` | — (new harness token) | `420px` | `420px` | `--dcf-size-settings-mobile-desc` tokens.css:483 |
| `--dcf-size-settings-mobile-details-pad-x` | `--dcf-harness-size-settings-mobile-details-pad-x` | — (new harness token) | `19px` | `19px` | `--dcf-size-settings-mobile-details-pad-x` tokens.css:484 |
| `--dcf-size-settings-mobile-dialog` | `--dcf-harness-size-settings-mobile-dialog` | — (new harness token) | `550px` | `550px` | `--dcf-size-settings-mobile-dialog` tokens.css:485 |
| `--dcf-size-settings-mobile-dialog-pad-x` | `--dcf-harness-size-settings-mobile-dialog-pad-x` | — (new harness token) | `24px` | `24px` | `--dcf-size-settings-mobile-dialog-pad-x` tokens.css:486 |
| `--dcf-size-settings-mobile-label` | `--dcf-harness-size-settings-mobile-label` | — (new harness token) | `55px` | `55px` | `--dcf-size-settings-mobile-label` tokens.css:487 |
| `--dcf-size-settings-mobile-qr` | `--dcf-harness-size-settings-mobile-qr` | — (new harness token) | `220px` | `220px` | `--dcf-size-settings-mobile-qr` tokens.css:488 |
| `--dcf-size-settings-mobile-qr-code` | `--dcf-harness-size-settings-mobile-qr-code` | — (new harness token) | `204px` | `204px` | `--dcf-size-settings-mobile-qr-code` tokens.css:489 |
| `--dcf-size-settings-mobile-regen-width` | `--dcf-harness-size-settings-mobile-regen-width` | — (new harness token) | `179px` | `179px` | `--dcf-size-settings-mobile-regen-width` tokens.css:490 |
| `--dcf-size-settings-mobile-switch-h` | `--dcf-harness-size-settings-mobile-switch-h` | — (new harness token) | `26px` | `26px` | `--dcf-size-settings-mobile-switch-h` tokens.css:491 |
| `--dcf-size-settings-mobile-switch-travel` | `--dcf-harness-size-settings-mobile-switch-travel` | — (new harness token) | `18px` | `18px` | `--dcf-size-settings-mobile-switch-travel` tokens.css:492 |
| `--dcf-size-settings-mobile-switch-w` | `--dcf-harness-size-settings-mobile-switch-w` | — (new harness token) | `42px` | `42px` | `--dcf-size-settings-mobile-switch-w` tokens.css:493 |
| `--dcf-size-settings-mobile-warning` | `--dcf-harness-size-settings-mobile-warning` | — (new harness token) | `400px` | `400px` | `--dcf-size-settings-mobile-warning` tokens.css:494 |
| `--dcf-size-settings-row` | `--dcf-harness-size-settings-row` | — (new harness token) | `52px` | `52px` | `--dcf-size-settings-row` tokens.css:495 |
| `--dcf-size-settings-row-icon-gap` | `--dcf-harness-size-settings-row-icon-gap` | — (new harness token) | `12px` | `12px` | `--dcf-size-settings-row-icon-gap` tokens.css:496 |
| `--dcf-size-settings-row-padding` | `--dcf-harness-size-settings-row-padding` | — (new harness token) | `16px` | `16px` | `--dcf-size-settings-row-padding` tokens.css:497 |
| `--dcf-size-settings-row-value-max` | `--dcf-harness-size-settings-row-value-max` | — (new harness token) | `20rem` | `20rem` | `--dcf-size-settings-row-value-max` tokens.css:498 |
| `--dcf-size-settings-row-value-max-percent` | `--dcf-harness-size-settings-row-value-max-percent` | — (new harness token) | `55%` | `55%` | `--dcf-size-settings-row-value-max-percent` tokens.css:499 |
| `--dcf-size-settings-section-gap` | `--dcf-harness-size-settings-section-gap` | — (new harness token) | `40px` | `40px` | `--dcf-size-settings-section-gap` tokens.css:500 |
| `--dcf-size-settings-section-inner-gap` | `--dcf-harness-size-settings-section-inner-gap` | — (new harness token) | `12px` | `12px` | `--dcf-size-settings-section-inner-gap` tokens.css:501 |
| `--dcf-size-shell-tab-max` | `--dcf-harness-size-shell-tab-max` | — (new harness token) | `180px` | `180px` | `--dcf-size-shell-tab-max` tokens.css:502 |
| `--dcf-size-shell-tab-min` | `--dcf-harness-size-shell-tab-min` | — (new harness token) | `144px` | `144px` | `--dcf-size-shell-tab-min` tokens.css:503 |
| `--dcf-size-shell-topbar` | `--dcf-harness-size-shell-topbar` | — (new harness token) | `56px` | `56px` | `--dcf-size-shell-topbar` tokens.css:504 |
| `--dcf-size-sidebar-default` | `--dcf-harness-size-sidebar-default` | — (new harness token) | `240px` | `240px` | `--dcf-size-sidebar-default` tokens.css:505 |
| `--dcf-size-sidebar-icon` | `--dcf-harness-size-sidebar-icon` | — (new harness token) | `48px` | `48px` | `--dcf-size-sidebar-icon` tokens.css:506 |
| `--dcf-size-sidebar-mobile` | `--dcf-harness-size-sidebar-mobile` | — (new harness token) | `288px` | `288px` | `--dcf-size-sidebar-mobile` tokens.css:507 |
| `--dcf-size-sidebar-project-actions` | `--dcf-harness-size-sidebar-project-actions` | — (new harness token) | `58px` | `58px` | `--dcf-size-sidebar-project-actions` tokens.css:508 |
| `--dcf-size-sidebar-project-actions-pinned` | `--dcf-harness-size-sidebar-project-actions-pinned` | — (new harness token) | `84px` | `84px` | `--dcf-size-sidebar-project-actions-pinned` tokens.css:509 |
| `--dcf-size-swatch` | `--dcf-harness-size-swatch` | — (new harness token) | `8px` | `8px` | `--dcf-size-swatch` tokens.css:510 |
| `--dcf-size-table-head` | `--dcf-harness-size-table-head` | — (new harness token) | `40px` | `40px` | `--dcf-size-table-head` tokens.css:511 |
| `--dcf-size-textarea-min` | `--dcf-harness-size-textarea-min` | — (new harness token) | `112px` | `112px` | `--dcf-size-textarea-min` tokens.css:512 |
| `--dcf-size-titlebar-cluster-left` | `--dcf-harness-size-titlebar-cluster-left` | — (new harness token) | `calc(84px / var(--dcf-window-zoom, 1))` | `calc(84px / var(--dcf-window-zoom, 1))` | `--dcf-size-titlebar-cluster-left` tokens.css:513 |
| `--dcf-size-titlebar-cluster-left-linux` | `--dcf-harness-size-titlebar-cluster-left-linux` | — (new harness token) | `6px` | `6px` | `--dcf-size-titlebar-cluster-left-linux` tokens.css:514 |
| `--dcf-size-titlebar-cluster-left-linux-panel` | `--dcf-harness-size-titlebar-cluster-left-linux-panel` | — (new harness token) | `calc(16px + 10px)` | `calc(16px + 10px)` | `--dcf-size-titlebar-cluster-left-linux-panel` tokens.css:515 |
| `--dcf-size-titlebar-cluster-width` | `--dcf-harness-size-titlebar-cluster-width` | — (new harness token) | `calc(3 * 28px + 2 * 4px)` | `calc(3 * 28px + 2 * 4px)` | `--dcf-size-titlebar-cluster-width` tokens.css:516 |
| `--dcf-size-titlebar-content-gap` | `--dcf-harness-size-titlebar-content-gap` | — (new harness token) | `12px` | `12px` | `--dcf-size-titlebar-content-gap` tokens.css:517 |
| `--dcf-size-titlebar-content-offset` | `--dcf-harness-size-titlebar-content-offset` | — (new harness token) | `calc( calc(84px / var(--dcf-window-zoom, 1)) + calc(3 * 28px + 2 * 4px) + 12px )` | `calc( calc(84px / var(--dcf-window-zoom, 1)) + calc(3 * 28px + 2 * 4px) + 12px )` | `--dcf-size-titlebar-content-offset` tokens.css:518 |
| `--dcf-size-titlebar-content-offset-linux` | `--dcf-harness-size-titlebar-content-offset-linux` | — (new harness token) | `calc( calc(16px + 10px) + calc(3 * 28px + 2 * 4px) + 12px )` | `calc( calc(16px + 10px) + calc(3 * 28px + 2 * 4px) + 12px )` | `--dcf-size-titlebar-content-offset-linux` tokens.css:519 |
| `--dcf-size-titlebar-content-offset-mac-panel` | `--dcf-harness-size-titlebar-content-offset-mac-panel` | — (new harness token) | `calc( calc( calc(84px / var(--dcf-window-zoom, 1)) + calc(3 * 28px + 2 * 4px) + 12px ) - 6px - 1px )` | `calc( calc( calc(84px / var(--dcf-window-zoom, 1)) + calc(3 * 28px + 2 * 4px) + 12px ) - 6px - 1px )` | `--dcf-size-titlebar-content-offset-mac-panel` tokens.css:520 |
| `--dcf-size-toolbar` | `--dcf-harness-size-toolbar` | — (new harness token) | `36px` | `36px` | `--dcf-size-toolbar` tokens.css:521 |
| `--dcf-size-topbar-content` | `--dcf-harness-size-topbar-content` | — (new harness token) | `calc(36px - 1px)` | `calc(36px - 1px)` | `--dcf-size-topbar-content` tokens.css:522 |
| `--dcf-size-topbar-context-max` | `--dcf-harness-size-topbar-context-max` | — (new harness token) | `32rem` | `32rem` | `--dcf-size-topbar-context-max` tokens.css:523 |
| `--dcf-size-topbar-control` | `--dcf-harness-size-topbar-control` | — (new harness token) | `28px` | `28px` | `--dcf-size-topbar-control` tokens.css:524 |
| `--dcf-size-topbar-primary` | `--dcf-harness-size-topbar-primary` | — (new harness token) | `36px` | `36px` | `--dcf-size-topbar-primary` tokens.css:525 |
| `--dcf-size-topbar-secondary` | `--dcf-harness-size-topbar-secondary` | — (new harness token) | `36px` | `36px` | `--dcf-size-topbar-secondary` tokens.css:526 |
| `--dcf-size-traffic-light-clearance` | `--dcf-harness-size-traffic-light-clearance` | — (new harness token) | `calc(36px + 2 * (6px + 1px))` | `calc(36px + 2 * (6px + 1px))` | `--dcf-size-traffic-light-clearance` tokens.css:527 |
| `--dcf-size-traffic-light-clearance-fullscreen` | `--dcf-harness-size-traffic-light-clearance-fullscreen` | — (new harness token) | `36px` | `36px` | `--dcf-size-traffic-light-clearance-fullscreen` tokens.css:528 |
| `--dcf-size-window-titlebar` | `--dcf-harness-size-window-titlebar` | — (new harness token) | `36px` | `36px` | `--dcf-size-window-titlebar` tokens.css:529 |
| `--dcf-space-0_5` | `--dcf-harness-space-0_5` | — (new harness token) | `2px` | `2px` | `--dcf-space-0_5` tokens.css:285 |
| `--dcf-space-0_75` | `--dcf-harness-space-0_75` | — (new harness token) | `3px` | `3px` | `--dcf-space-0_75` tokens.css:286 |
| `--dcf-space-10` | `--dcf-harness-space-10` | — (new harness token) | `40px` | `40px` | `--dcf-space-10` tokens.css:291 |
| `--dcf-space-1_25` | `--dcf-harness-space-1_25` | — (new harness token) | `5px` | `5px` | `--dcf-space-1_25` tokens.css:288 |
| `--dcf-space-1_5` | `--dcf-harness-space-1_5` | — (new harness token) | `6px` | `6px` | `--dcf-space-1_5` tokens.css:289 |
| `--dcf-space-1_75` | `--dcf-harness-space-1_75` | — (new harness token) | `7px` | `7px` | `--dcf-space-1_75` tokens.css:290 |
| `--dcf-space-2_25` | `--dcf-harness-space-2_25` | — (new harness token) | `9px` | `9px` | `--dcf-space-2_25` tokens.css:293 |
| `--dcf-space-2_5` | `--dcf-harness-space-2_5` | — (new harness token) | `10px` | `10px` | `--dcf-space-2_5` tokens.css:294 |
| `--dcf-space-2_75` | `--dcf-harness-space-2_75` | — (new harness token) | `11px` | `11px` | `--dcf-space-2_75` tokens.css:295 |
| `--dcf-space-3_25` | `--dcf-harness-space-3_25` | — (new harness token) | `13px` | `13px` | `--dcf-space-3_25` tokens.css:297 |
| `--dcf-space-3_5` | `--dcf-harness-space-3_5` | — (new harness token) | `14px` | `14px` | `--dcf-space-3_5` tokens.css:298 |
| `--dcf-space-3_75` | `--dcf-harness-space-3_75` | — (new harness token) | `15px` | `15px` | `--dcf-space-3_75` tokens.css:299 |
| `--dcf-space-4_5` | `--dcf-harness-space-4_5` | — (new harness token) | `18px` | `18px` | `--dcf-space-4_5` tokens.css:301 |
| `--dcf-space-5` | `--dcf-harness-space-5` | — (new harness token) | `20px` | `20px` | `--dcf-space-5` tokens.css:302 |
| `--dcf-space-5_5` | `--dcf-harness-space-5_5` | — (new harness token) | `22px` | `22px` | `--dcf-space-5_5` tokens.css:303 |
| `--dcf-space-6` | `--dcf-harness-space-6` | — (new harness token) | `24px` | `24px` | `--dcf-space-6` tokens.css:304 |
| `--dcf-space-8` | `--dcf-harness-space-8` | — (new harness token) | `32px` | `32px` | `--dcf-space-8` tokens.css:305 |
| `--dcf-space-topbar-group` | `--dcf-harness-space-topbar-group` | — (new harness token) | `4px` | `4px` | `--dcf-space-topbar-group` tokens.css:530 |
| `--dcf-space-topbar-x` | `--dcf-harness-space-topbar-x` | — (new harness token) | `10px` | `10px` | `--dcf-space-topbar-x` tokens.css:531 |
| `--dcf-space-topbar-zone` | `--dcf-harness-space-topbar-zone` | — (new harness token) | `10px` | `10px` | `--dcf-space-topbar-zone` tokens.css:532 |
| `--dcf-surface` | `--dcf-harness-surface` | — (new harness token) | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | `--dcf-surface` tokens.css:255 |
| `--dcf-term-bg` | `--dcf-harness-term-bg` | — (new harness token) | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | `--dcf-term-bg` tokens.css:256 |
| `--dcf-tracking-settings-mono` | `--dcf-harness-tracking-settings-mono` | — (new harness token) | `0.08em` | `0.08em` | `--dcf-tracking-settings-mono` tokens.css:342 |
| `--dcf-tracking-settings-section` | `--dcf-harness-tracking-settings-section` | — (new harness token) | `0.06em` | `0.06em` | `--dcf-tracking-settings-section` tokens.css:343 |
| `--dcf-tracking-settings-title` | `--dcf-harness-tracking-settings-title` | — (new harness token) | `-0.015em` | `-0.015em` | `--dcf-tracking-settings-title` tokens.css:344 |
| `--dcf-tracking-tight` | `--dcf-harness-tracking-tight` | — (new harness token) | `-0.01em` | `-0.01em` | `--dcf-tracking-tight` tokens.css:345 |
| `--dcf-tracking-tight-lg` | `--dcf-harness-tracking-tight-lg` | — (new harness token) | `-0.015em` | `-0.015em` | `--dcf-tracking-tight-lg` tokens.css:346 |
| `--dcf-tracking-tight-xl` | `--dcf-harness-tracking-tight-xl` | — (new harness token) | `-0.025em` | `-0.025em` | `--dcf-tracking-tight-xl` tokens.css:347 |
| `--dcf-tracking-wide-md` | `--dcf-harness-tracking-wide-md` | — (new harness token) | `0.08em` | `0.08em` | `--dcf-tracking-wide-md` tokens.css:350 |
| `--dcf-tracking-wide-sm` | `--dcf-harness-tracking-wide-sm` | — (new harness token) | `0.05em` | `0.05em` | `--dcf-tracking-wide-sm` tokens.css:351 |
| `--dcf-tracking-wide-xs` | `--dcf-harness-tracking-wide-xs` | — (new harness token) | `0.04em` | `0.04em` | `--dcf-tracking-wide-xs` tokens.css:353 |
| `--dcf-z-chrome` | `--dcf-harness-z-chrome` | — (new harness token) | `10` | `10` | `--dcf-z-chrome` tokens.css:533 |
| `--dcf-z-sidebar-preview` | `--dcf-harness-z-sidebar-preview` | — (new harness token) | `15` | `15` | `--dcf-z-sidebar-preview` tokens.css:535 |
| `--dcf-z-titlebar` | `--dcf-harness-z-titlebar` | — (new harness token) | `20` | `20` | `--dcf-z-titlebar` tokens.css:536 |
| `--dcf-color-context-ring` | `--dcf-harness-color-context-ring` | — (new harness token) | `#9c67d2` | `#9c67d2` | added for the chat context meter ring (tokens.css:200) |

## Table C — for-angular variables left unchanged (no harness token, 204 names)

`--color-danger-shade`, `--color-danger-tint`, `--color-error-100`, `--color-error-200`, `--color-error-300`, `--color-error-400`, `--color-error-50`, `--color-error-500`, `--color-error-600`, `--color-error-700`, `--color-error-800`, `--color-error-900`, `--color-error-950`, `--color-primary-100`, `--color-primary-200`, `--color-primary-300`, `--color-primary-400`, `--color-primary-50`, `--color-primary-500`, `--color-primary-600`, `--color-primary-700`, `--color-primary-800`, `--color-primary-900`, `--color-primary-950`, `--color-secondary-light-100`, `--color-secondary-light-300`, `--color-secondary-light-400`, `--color-secondary-light-500`, `--color-secondary-light-600`, `--color-secondary-light-700`, `--color-success-100`, `--color-success-300`, `--color-success-400`, `--color-success-50`, `--color-success-500`, `--color-success-600`, `--color-success-700`, `--color-success-shade`, `--color-success-tint`, `--color-warning-100`, `--color-warning-300`, `--color-warning-400`, `--color-warning-50`, `--color-warning-500`, `--color-warning-600`, `--color-warning-700`, `--color-warning-800`, `--color-warning-900`, `--color-warning-950`, `--color-warning-shade`, `--color-warning-tint`, `--color-amber-100`, `--color-amber-200`, `--color-amber-50`, `--color-amber-900`, `--color-amber-950`, `--color-black`, `--color-cyan-600`, `--color-cyan-700`, `--color-gray-100`, `--color-gray-200`, `--color-gray-300`, `--color-gray-400`, `--color-gray-50`, `--color-gray-500`, `--color-gray-600`, `--color-gray-700`, `--color-gray-800`, `--color-gray-900`, `--color-gray-950`, `--color-green-100`, `--color-green-300`, `--color-green-400`, `--color-green-50`, `--color-green-600`, `--color-green-700`, `--color-green-900`, `--color-green-950`, `--color-neutral-100`, `--color-neutral-200`, `--color-neutral-300`, `--color-neutral-400`, `--color-neutral-50`, `--color-neutral-500`, `--color-neutral-600`, `--color-neutral-700`, `--color-neutral-800`, `--color-neutral-900`, `--color-neutral-950`, `--color-red-100`, `--color-red-200`, `--color-red-300`, `--color-red-400`, `--color-red-50`, `--color-red-600`, `--color-red-700`, `--color-red-900`, `--color-red-950`, `--color-slate-900`, `--color-slate-950`, `--color-teal-100`, `--color-teal-200`, `--color-teal-300`, `--color-teal-400`, `--color-teal-50`, `--color-teal-500`, `--color-teal-600`, `--color-teal-700`, `--color-teal-900`, `--color-white`, `--dcf-color-contrast-black`, `--dcf-color-contrast-white`, `--dcf-color-danger-shade`, `--dcf-color-danger-tint`, `--dcf-color-dark`, `--dcf-color-gray-0`, `--dcf-color-gray-1`, `--dcf-color-gray-2`, `--dcf-color-gray-3`, `--dcf-color-gray-4`, `--dcf-color-gray-5`, `--dcf-color-gray-6`, `--dcf-color-gray-7`, `--dcf-color-gray-8`, `--dcf-color-gray-9`, `--dcf-color-info-shade`, `--dcf-color-info-tint`, `--dcf-color-secondary-tint`, `--dcf-color-success-shade`, `--dcf-color-success-tint`, `--dcf-color-tertiary`, `--dcf-color-tertiary-shade`, `--dcf-color-warning-shade`, `--dcf-color-warning-tint`, `--animate-pulse`, `--animate-slide-top`, `--animate-spin`, `--font-weight-bold`, `--font-weight-extrabold`, `--leading-tight`, `--radius-2xl`, `--text-base--line-height`, `--text-lg--line-height`, `--text-sm--line-height`, `--text-xl--line-height`, `--text-xs--line-height`, `--dcf-alias-text-on-brand`, `--dcf-alias-brand-on-accent`, `--dcf-alias-brand-strong`, `--dcf-alias-state-success-strong`, `--dcf-alias-state-warning-strong`, `--dcf-alias-state-danger-strong`, `--dcf-alias-state-info-strong`, `--dcf-alias-space-12`, `--dcf-alias-shell-rail-width`, `--dcf-alias-shell-sidebar-width`, `--dcf-alias-shell-inspector-width`, `--dcf-alias-shell-topbar-height`, `--dcf-alias-shell-dock-height`, `--dsh-surface-canvas`, `--dsh-surface-elevated`, `--dsh-text-primary`, `--dsh-text-secondary`, `--dsh-accent`, `--dsh-border`, `--ds-plugin-surface`, `--ds-plugin-surface-elevated`, `--ds-plugin-text`, `--ds-plugin-border`, `--ds-plugin-accent`, `--dcf-color-danger-text`, `--dcf-box-shadow-large`, `--dcf-border-radius`, `--dcf-border-radius-small`, `--dcf-border-radius-large`, `--dcf-alias-bg-base`, `--dcf-alias-bg-app`, `--dcf-alias-bg-layer-1`, `--dcf-alias-bg-layer-2`, `--dcf-alias-bg-layer-3`, `--dcf-alias-bg-hover`, `--dcf-alias-label-primary`, `--dcf-alias-label-secondary`, `--dcf-alias-label-tertiary`, `--dcf-alias-label-inverted`, `--dcf-alias-border-l2`, `--dcf-alias-border-l3`, `--dcf-alias-border-selected`, `--dcf-alias-state-success-primary`, `--dcf-alias-state-warning-primary`, `--dcf-alias-state-error-primary`, `--dcf-alias-state-info-primary`, `--dcf-alias-chart-1`, `--dcf-alias-chart-2`, `--dcf-alias-chart-3`, `--dcf-alias-chart-4`, `--dcf-alias-chart-5`, `--dcf-alias-chart-6`, `--dcf-alias-chart-grid`, `--dcf-alias-shadow-1`, `--dcf-alias-shadow-2`, `--dcf-alias-shadow-3`, `--dcf-sidebar-rail-width`, `--dcf-sidebar-width`

Rules why they stay unchanged: formula scales (`--color-*-*` referencing the mapped base
tokens), shade/tint tokens with no user-suggestion counterpart, raw Tailwind palette steps,
and for-angular tokens with no role in the user-suggestion palette. Their declarations remain
as in `variables.css` today.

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
| `--dcf-alias-text-disabled` (`--dcf-harness-color-text-passive`) on background                            | 3.49                       | 2.71                        | below AA; inactive/disabled controls only (WCAG 1.4.3 exempts inactive components)                                                 |
