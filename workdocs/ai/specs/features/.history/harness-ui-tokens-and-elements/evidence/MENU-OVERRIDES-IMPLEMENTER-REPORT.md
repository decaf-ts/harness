# Menu overrides implementer report

Branch: `spec/harness-ui-tokens-and-elements`
Workdir: `/home/demerson/development/pdm/harness`

## Summary

Added `src/ui/harness/styles/menu.css` and imported it from
`src/ui/harness/styles/variables.css` after `tokens.css` (and after the two
for-angular sheet imports). Every rule is scoped under `ngx-decaf-imenu` (or
its `ion-menu.dcf-imenu`), plain CSS, token colours only, dark palette through
the existing `.dcf-palette-dark` token block in `tokens.css`. Updated
`src/ui/harness/styles/README.md` with a "Menu overrides" section, and added
`tests/unit/frontend/harness-ui/menu-overrides.test.ts`.

No new `--dcf-harness-*` token was needed: every reference value is carried by
an existing token in `tokens.css`.

## Reference → decaf value table

Reference values are read from the user suggestion's sidebar/menu CSS and
tokens. `--dcf-harness-*` token values below are light / dark where they
differ.

| Property | Reference value | Decaf value before | Override written | Selector |
|:--|:--|:--|:--|:--|
| Panel surface | `--sidebar` light `oklch(0.968 0 0)` / dark `oklch(0.18 0.002 250)` | `bg-white dark:bg-gray-900` | `background-color: var(--dcf-harness-color-bg-sidebar)` | `ngx-decaf-imenu .dcf-menu-panel` |
| Panel text | `--sidebar-foreground` light `oklch(0.18 0 0)` / dark `oklch(0.97 0.002 250)` | `text-gray-900 dark:text-gray-100` | `color: var(--dcf-harness-sidebar-foreground)` | `ngx-decaf-imenu .dcf-menu-panel` |
| Panel divider | `1px solid var(--sidebar-border)` light `oklch(0 0 0 / 8%)` / dark `oklch(1 0 0 / 7%)` | `border-r border-gray-200 dark:border-gray-700` | `border-right: 1px solid var(--dcf-harness-sidebar-border)` | `ngx-decaf-imenu .dcf-menu-panel` |
| Expanded width | `240px` (`--size-sidebar-default`) | `290px` (`w-[290px]`) | `width: var(--dcf-harness-size-sidebar-default)`; `ion-menu --width` same token | `ngx-decaf-imenu .dcf-menu-panel`; `ngx-decaf-imenu ion-menu.dcf-imenu` |
| Collapsed rail width | `48px` (`--size-sidebar-icon`) | `64px` (`w-[64px]`) | `width: var(--dcf-harness-size-sidebar-icon)`; split-pane margin `48px` | `ngx-decaf-imenu ion-menu.dcf-imenu.dcf-collapsed .dcf-menu-panel`; `ion-split-pane:has(ngx-decaf-imenu > ion-menu.dcf-collapsed) > .split-pane-main` |
| Mobile drawer width | `288px` (`--size-sidebar-mobile`) | `290px` (`ionic.scss` mobile `--width`) | `--width: var(--dcf-harness-size-sidebar-mobile)` below `1200px` | `ngx-decaf-imenu ion-menu.dcf-imenu` |
| Hover/focus-expanded rail width | `240px` | `290px` (`group-hover:w-[290px]`) | `width: var(--dcf-harness-size-sidebar-default)` | `... .dcf-collapsed .group:hover .dcf-menu-panel`, `... .group:focus-within ...`, `... .dcf-fixed ...` |
| Header padding | `px-3 pt-2` (12px sides, 8px top, 0 bottom), `gap-0` | `px-3 py-4` (12px sides, 16px block), `min-height: 4rem`, `gap: 0.5rem` on desktop | `padding: 8px 12px 0; gap: 0; min-height: 0` | `ngx-decaf-imenu ion-menu.dcf-imenu .dcf-menu-header` |
| Header bottom divider | none | `border-b border-gray-200 dark:border-gray-700` | `border-bottom-width: 0` | `ngx-decaf-imenu ion-menu.dcf-imenu .dcf-menu-header` |
| Header brand inset | `px-0.5` (2px) | `p-1` (4px) | `padding: 0 2px` | `ngx-decaf-imenu .dcf-menu-header-brand` |
| Brand title | `text-base` 16px, semibold 600, `leading-tight` 1.25, `tracking-tight-lg` -0.015em, foreground | `text-sm` 14px, `font-bold` 700, `tracking-tight` -0.01em, `text-gray-900 dark:text-white` | 16px, 600, line-height 1.25, letter-spacing `--dcf-harness-tracking-tight-lg`, `--dcf-harness-sidebar-foreground` | `ngx-decaf-imenu .dcf-menu-header .dcf-logo-title` |
| Brand subtitle | subtitle not used in the suggestion's menu | `text-xs text-gray-500 dark:text-gray-400` | `--dcf-harness-fg-muted`; line-height `--dcf-harness-leading-normal` | `ngx-decaf-imenu .dcf-menu-header .dcf-logo-subtitle` |
| Header actions / pin / collapse control | 36px (`size-control-board`/`size-9`), radius `rounded-lg` 10px, icon 16px at 1.5 stroke, muted text, hover foreground + interactive-hover fill, no visible label | Collapse: `gap-3 rounded-lg p-2`, icon 24px (`size-6`), visible `text-theme-sm` label; actions 36px (`size-9`) / rail 32px; pin `p-2` | 36×36px, `padding: 0`, `gap: 0`, `border-radius: var(--dcf-harness-radius)`, transparent bg, muted → foreground, interactive-hover fill; collapse label `display: none`; icon 16px `!important` (library inline SVG size), `stroke-width: 1.5` | `ngx-decaf-imenu ion-menu.dcf-imenu .dcf-menu-header button`; `... .dcf-menu-collapse-button .dcf-menu-collapse-label`; `... .dcf-menu-header button ngx-decaf-icon svg.tabler-icon` |
| Nav scroll area | `overflow-y: auto; overflow-x: hidden`, `px-2` (8px), no visible scrollbar (`scrollbar-none`) | `pt-3 pb-3` (no horizontal padding), inner wrapper `left-[5px]`, thin scrollbar inherited | `padding: 12px 8px`, inner `left: 0`, `scrollbar-width: none`, WebKit scrollbar `0` | `ngx-decaf-imenu .dcf-menu-nav`; `... .dcf-menu-nav > div`; `... .dcf-menu-nav::-webkit-scrollbar` |
| List gap | 2px expanded (`gap-0.5`), 4px rail (`gap-1`) | 4px (`gap-1`) | 2px expanded, 4px collapsed | `ngx-decaf-imenu .dcf-menu-nav ngx-decaf-menu-list > ul`; `... .dcf-collapsed ... > ul` |
| Nested list divider | `ml-3.5` 14px, `px-2.5` 10px, `border-l` sidebar border, `gap-1` 4px | `ml-4` 16px, no border | 14px margin, 10px padding, 1px `--dcf-harness-sidebar-border` left border, 4px gap; reset in rail | `ngx-decaf-imenu .dcf-menu-nav ngx-decaf-menu-list ngx-decaf-menu-list > ul` |
| Item height | 32px (`h-8` / `h-control-form`) | `px-3 py-2` + 20px line-height ≈ 36px | `height/min-height: var(--dcf-harness-size-control-form)` (32px) | `ngx-decaf-imenu .dcf-menu-leaf-link`, `... .dcf-menu-dropdown-button` |
| Item inline padding | 10px (`px-2.5`) | 12px (`px-3`) | `padding: 0 10px` | same |
| Item gap | 8px (`gap-2`) | 12px (`gap-3`) | `gap: 8px` | same |
| Item radius | `rounded-lg` → 10px (`--radius`) | `rounded-lg` → `--radius-lg` mapped to 8px | `border-radius: var(--dcf-harness-radius)` (10px) | same |
| Item typography | `text-sm` 14px, medium 500, line-height 20px | `text-theme-sm` 14px/20px, medium 500 | explicit 14px, `--dcf-harness-font-weight-medium`, line-height 20px, normal tracking | same |
| Item colours | muted-foreground; hover foreground on `interactive-hover` (4% fg); no transition | `text-gray-700 dark:text-gray-300`, hover `bg-gray-100 dark:bg-white/5`, `transition-colors` | muted token; hover fill `--dcf-harness-interactive-hover` + foreground; `transition: none` | same |
| Active item | `interactive-active` (7% fg) fill + foreground text, medium | `bg-primary-50 text-primary-500 dark:bg-primary-500/[0.12] dark:text-primary-400` | `--dcf-harness-interactive-active` fill + foreground | `... .menu-item-active` |
| Nested active/hover child | sidebar-accent fill + accent foreground | text-primary only (active), text-only hover | `--dcf-harness-sidebar-accent` fill + accent foreground | `... .menu-item-child-active`, `... .menu-item-child-inactive:hover` |
| Item icon size/stroke | 14px (`size-icon-md`), stroke 1.5 | 24px inline SVG (`size-6`), stroke 1.5 | 14px `!important` (library inline SVG size), `stroke-width: 1.5` | `... .dcf-menu-leaf-link ngx-decaf-icon svg.tabler-icon`, `... .dcf-menu-dropdown-button ...`, `... .dcf-menu-chevron svg.tabler-icon` |
| Item/chevron icon colour | inherits muted → foreground on hover/active | icon state classes `text-gray-500`, active `text-primary-500` | muted token; foreground on hover/active | `... .dcf-menu-leaf-link ngx-decaf-icon`, `... .dcf-menu-dropdown-button ngx-decaf-icon` + state selectors |
| Section rows | 32px (`h-8`), 8px gap, 10px inline padding, `rounded-md` 8px, 14px medium muted, no uppercase/tracking | `mt-4`, `px-3 py-2`, 12px semibold uppercase `tracking-wider`, gray-400/500 | 32px, 0 10px padding, 8px gap, `--dcf-harness-radius-md`, 14px medium, `text-transform: none`, `letter-spacing: normal`, muted; hover interactive-hover + foreground; section spacing 8px | `ngx-decaf-imenu .dcf-menu-separator-section`, `... .dcf-menu-separator-button`, `... .dcf-menu-separator-heading` |
| Section chevron | 14px (`size-3.5`) | 16px (`[size]="16"` inline) | 14px `!important`, stroke 1.5 | `ngx-decaf-imenu .dcf-menu-separator-button ngx-decaf-icon svg.tabler-icon` |
| Collapsed section marker | rail uses 16px icons | 16px inline (`[size]="16"`) | padding 8px 0, muted; 16px `!important`, stroke 1.5 | `ngx-decaf-imenu .dcf-menu-separator-collapsed` + icon selector |
| Focus state | sidebar focus wash; brand uses a 2px ring | `focus-visible:ring-2 focus-visible:ring-primary-500` | interactive-hover fill + 2px foreground outline, offset -2px, no box-shadow | item/separator/header/footer `:focus-visible` selector list |
| Collapsed header | rail `px-1.5 pt-2`, centered brand, 36px pin | header 12px/8px, brand stretched, collapse button `width: 100%` | `padding: 8px 6px 0`, center align, brand 100% centered, header buttons `margin-inline: auto` | `ngx-decaf-imenu ion-menu.dcf-imenu.dcf-collapsed .dcf-menu-header` (+ brand/button) |
| Collapsed items | 36px (`size-control-board`) square, centered, 16px icons, 4px gaps, 6px rail inset | full-width rows, `py-2 px-3`, 24px icons, 4px gaps | 36×36px, centered, `padding: 0`, `gap: 0`, 6px nav side padding, 4px gaps, nested list margin/border reset, 16px icons `!important` | `... .dcf-collapsed .dcf-menu-nav`, `... .dcf-collapsed .dcf-menu-leaf-link`, `... .dcf-menu-dropdown-button` + icon selectors |
| Footer container | `px-2 pb-2 pt-0`, no divider, no visible scrollbar | `py-3` (12px block), thin scrollbar; divider removed by `global.scss` | `padding: 0 8px 8px`, `scrollbar-width: none`; divider rule stays in `global.scss` | `ngx-decaf-imenu .dcf-menu-footer` |
| Footer toolbar | transparent on sidebar surface, `pt-2` gap 2px | App footer bar `bg-white dark:bg-gray-900 px-3 pb-1 gap-1 text-gray-600 dark:text-gray-300` | transparent background, `padding: 0`, gap 2px, muted text, 14px/20px | `ngx-decaf-imenu .dcf-menu-footer [role="toolbar"]` |
| Footer action rows | 36px (`h-9`), 10px inline padding, 8px inner gap, radius 10px, 14px medium, tracking-tight, muted → foreground, interactive-hover fill | App action classes `gap-3 rounded-lg px-3 py-2 text-theme-sm text-gray-700 dark:text-gray-300` + hover gray/white | 36px, `padding: 0 10px`, gap 8px, `--dcf-harness-radius`, 14px medium, `--dcf-harness-tracking-tight`, muted; hover interactive-hover + foreground; `transition: none` | `ngx-decaf-imenu .dcf-menu-footer [role="toolbar"] > ngx-decaf-button button`, `... ngx-decaf-lang-toggle-button button` |
| Footer language toggle | styled like a footer action row (full width expanded; 36px icon in rail) | Library `langToggleTheme` full `h-10 text-gray-900 hover:bg-gray-100`; icon `!p-0 !w-10 !h-10` | Same row styling; full width + `space-between`; rail 36×36 `!important` width/height (library important utilities) | `ngx-decaf-imenu .dcf-menu-footer ngx-decaf-lang-toggle-button button`; collapsed variant |
| Footer theme options | 36px icon buttons, muted; active `interactive-active` + foreground | `flex-1 p-1.5 text-xs rounded-md` active `bg-primary-50 text-primary-500` | 36×36px, `padding: 0`, radius 10px, muted; hover interactive-hover + foreground; `[aria-pressed="true"]` interactive-active + foreground; min-width/height 0 (library touch-target floor) | `ngx-decaf-imenu .dcf-menu-footer [role="group"] button` (+ `:hover`, `[aria-pressed="true"]`) |
| Footer icons | 14px expanded (`size-icon-md`), 16px rail (`size-icon-base`), stroke 1.5 | `size="small"` = 18px inline; lang chevron 16px; icon mode 20px | 14px expanded `!important`, 16px rail `!important`, `stroke-width: 1.5` | `... .dcf-menu-footer ngx-decaf-button button ngx-decaf-icon svg.tabler-icon`; `... ngx-decaf-lang-toggle-button ...`; collapsed variants |
| Collapsed footer | rail `px-1.5 pt-1.5 pb-2`, centered 36px buttons, 4px gaps | App barCollapsed `items-center gap-1 px-2 pb-1`; action buttons `size-10` (40px), touch-target `min-width/height: 42px` | `padding: 0 6px 8px`, toolbar `align-items: center`, gap 4px, `padding-top: 6px`, buttons 36×36 centered, min sizes 0 | `... .dcf-collapsed .dcf-menu-footer`, `... [role="toolbar"]`, `... button` selectors |
| Footer default items | 36px rows (`h-9`) | 32px rows (menu item rule) | `min-height/height: var(--dcf-harness-size-control-board)` | `ngx-decaf-imenu .dcf-menu-footer-items .dcf-menu-leaf-link`, `... .dcf-menu-dropdown-button` |

Existing app-level rules in `src/frontend/src/global.scss` were left untouched
and are referenced from `README.md`: `.dcf-menu-nav { scrollbar-gutter: stable; }`,
the width-only panel transition (`aside.dcf-menu-panel` and
`[data-menu-instant]`), and `ngx-decaf-imenu .dcf-menu-footer { border-top-width: 0; }`.

## Proof

### Unit test

`tests/unit/frontend/harness-ui/menu-overrides.test.ts` reads `menu.css` and
asserts: import order after `tokens.css` and for-angular sheets; no hex/rgb
literals; no `prefers-color-scheme`; no reference repository/product name;
`!important` only on documented width/height declarations; every used
`var(--dcf-...)` is defined in `tokens.css` or a for-angular sheet; every
selector is scoped under `ngx-decaf-imenu`.

Run result:

```
PASS tests/unit/frontend/harness-ui/menu-overrides.test.ts
  harness menu overrides
    ✓ is imported by variables.css after tokens.css and after the for-angular sheets
    ✓ uses no hex or rgb colour literals
    ✓ uses prefers-color-scheme nowhere
    ✓ does not name the reference repository or product
    ✓ documents its !important declarations and keeps them to the allowed width/height overrides
    ✓ uses only var(--dcf-...) tokens defined in tokens.css or the for-angular sheets
    ✓ scopes every selector under ngx-decaf-imenu
Test Suites: 1 passed, 1 total
Tests:       7 passed, 7 total
```

### Typecheck and build

`cd src/frontend && ./node_modules/.bin/tsc -p tsconfig.app.json --noEmit`
reports 257 existing `TS6059` (`File ... is not under 'rootDir'
.../src/frontend`) errors from the repo's path aliases that cross `src/`; no
other TypeScript errors and no errors in files touched by this change (CSS,
README, test only). The Angular compiler build was run instead of `npm start`
because `ss -ltn | grep :4210` showed port 4210 already listening
(`LISTEN 0 511 127.0.0.1:4210`), owned by the user's running process:

```
cd src/frontend && npx ng build --configuration development
✔ Building...
Application bundle generation complete. [8.724 seconds]
Output location: /home/demerson/development/pdm/harness/dist/client2
```

Zero `[ERROR]`. The built `dist/client2/browser/styles.css` contains the
`--dcf-harness-size-sidebar-default` width declarations from `menu.css`.

### Screenshots

Not taken: `npm start` was not run because port 4210 is occupied by the
owner's process. Visual verification against a running app was therefore not
performed; the owner must check the sidebar screen in the running app.

### Contrast (WCAG 2.2 AA)

Computed with the OKLCH→sRGB/luminance helper (same conversion math as the
`tokens-css` contrast helper), alpha-compositing the 4%/7% foreground fills over
the sidebar surface:

| Pair | Light | Dark | Floor |
|:--|--:|--:|--:|
| Item icon/text muted on sidebar | 5.96:1 | 7.58:1 | 4.5:1 text / 3:1 icon |
| Item/icon foreground on sidebar | 17.14:1 | 17.24:1 | 4.5:1 / 3:1 |
| Item foreground on hover bg (4% fg) | 15.81:1 | 15.86:1 | 4.5:1 |
| Active item foreground on active bg (7% fg) | 14.85:1 | 14.69:1 | 4.5:1 |
| Nested active foreground on sidebar-accent | 15.77:1 | 12.72:1 | 4.5:1 |
| Section label / footer muted on sidebar | 5.96:1 | 7.58:1 | 4.5:1 |
| Footer row foreground on hover bg | 15.81:1 | 15.86:1 | 4.5:1 |
| Focus outline foreground on sidebar | 17.14:1 | 17.24:1 | 3:1 |
| Icon foreground on active bg | 14.85:1 | 14.69:1 | 3:1 |

All pairs pass AA in both palettes.

## Files changed

- `src/ui/harness/styles/menu.css` (new)
- `src/ui/harness/styles/variables.css` (import added after `tokens.css`)
- `src/ui/harness/styles/README.md` (layering count + "Menu overrides" section)
- `tests/unit/frontend/harness-ui/menu-overrides.test.ts` (new)
- `workdocs/ai/specs/features/.history/harness-ui-tokens-and-elements/evidence/MENU-OVERRIDES-IMPLEMENTER-REPORT.md` (this report)
