# Root shell header rework plan

Date: 2026-12-17
Scope: `src/frontend/src/components/root-shell/` and `src/frontend/src/app/app.component.*`
Mode: plan only (no source edits, no specs, no commits).

Skills loaded for this plan: `decaf-angular-consumer`, `decaf-angular-styling`,
`decaf-angular-component`, `decaf-angular-pages`, `frontend-design`, `angular`.
Reference consulted: `workdocs/ai/analisys/root-shell-slot-projection.md`,
`/home/demerson/development/pdm/decaf/for-angular` sources (read-only),
`workdocs/ai/design/DESIGN.md`.

## 1. Findings

### 1.1 Header today

- `ShellHeaderComponent` (`src/frontend/src/components/root-shell/header/header.component.ts:49`)
  extends the library `DcfHeaderComponent`. It adds `showFooterToggle` and
  `showRightToggle` models (`:54-56`), labels/aria inputs (`:59-69`) and two outputs
  `footerToggleEvent` / `rightToggleEvent` (`:72-74`).
- Template (`header/header.component.html`): three zones `left` / `main` / `right`
  (`:2-77`). The right zone renders the library theme toggle
  `ngx-decaf-theme-toggle-button` (`:40-42`) and language toggle
  `ngx-decaf-lang-toggle-button` (`:43-48`) inside `theme.controls`, followed by the
  footer toggle (`:49-61`) and right-sidebar toggle (`:62-74`). `[right]` content is
  projected after the controls (`:76`).
- Theme (`header/theme.ts:44-59`): `header` slot is
  `'dcf-header sticky top-0 z-40 flex w-full min-w-0 items-center gap-2 border-b border-gray-200 bg-white px-3.75 py-3 dark:border-gray-800 dark:bg-gray-900 min-[640px]:px-7.5 min-[992px]:px-10 sm:gap-4'`
  — bottom border plus white/gray-900 background today.
- Root shell renders the header when `menuService.headerVisible()` is true
  (`root-shell.component.html:87-106`), binding `showSearch`, `showThemeButton`,
  `showLangButton`, `searchBreakpoint`, toggles and labels (`:90-104`).
  `NgxMenuService.headerVisible()` resolves the deepest route `data.showHeader`,
  default `true` (`for-angular/src/lib/services/menu/menu.service.ts:94-101,134-148`).
  The `login` route sets `showHeader: false` (`src/frontend/src/app/AppRoutes.ts:19`).
- `minimal` = `!menuService.visible() && !menuService.headerVisible()`
  (`root-shell.component.ts:245-246`); it hides `top`, `bottom`, `footer`,
  `sidebarRight`, `absolute` (`root-shell.component.html:108,121,125,136,158`).
- Header config in `ShellModel` (`src/frontend/src/components/root-shell/ShellModel.ts:76-112`):
  `showSearch` default `true` (`:81`), `showThemeButton` default `true` (`:87`),
  `showLangButton` default `'icon'` (`:93`), `searchBreakpoint` default `'xl'`
  (`:99`), `mobileOnly` default `false` (`:107`).
  `mobileOnly` adds class `dcf-shell-header-mobile-only`
  (`root-shell.component.html:90`), hidden on desktop by
  `ion-split-pane.split-pane-visible .dcf-shell-header-mobile-only { display: none; }`
  (`root-shell.component.scss:44-47`). Ionic adds `split-pane-visible` when
  `ShellMenu.when` matches (`root-shell.component.html:8`), default
  `'(min-width: 1200px)'` (`ShellModel.ts:35`).

### 1.2 Footer / slot gating today

- `ShellSlotDirective` (`src/frontend/src/components/root-shell/slot.directive.ts:8,20-32`)
  matches direct children with `[top]`, `[main]`, `[bottom]`, `[footer]`,
  `[sidebarRight]`, `[absolute]` and records the slot name.
- The shell reads `contentChildren(ShellSlotDirective, { descendants: false })`
  (`root-shell.component.ts:238`) into `projectedSlots` (`:241-243`);
  `hasSlot(slot)` (`:253-255`) gates each region wrapper in the template.
- Footer region:
  - computed `footerOn` (`root-shell.component.ts:279-288`) requires `showDock`,
    `hasSlot('footer')`, `!minimal()`, `footerVisibility()`, `!narrow()`, `!expanded()`.
  - template renders `app-shell-footer` only when `hasSlot('footer') && !minimal()`
    (`root-shell.component.html:125-134`), passing
    `available = showDock() && !narrow() && !expanded()` (`:128`).
  - `ShellFooterComponent.shown = available() && visibility()`
    (`footer/footer.component.ts:51`); template switches `theme.visible` / `theme.hidden`
    (`footer/footer.component.html:1-8`).
  - `footer/theme.ts:29`: visible slot carries `[grid-column:2] [grid-row:7]`
    and `max-[769px]:hidden`, border-top and white / `dark:bg-white/[0.03]`.
  - persisted default `footer.visibility = false`, `height = 36`
    (`store/shell-layout.store.ts:54`), normalized over stored snapshots
    (`:64-73`).
- The app currently projects only `[main]`
  (`src/frontend/src/app/app.component.html:1-4`); `app.root-shell` sets only
  `[footerToggleLabel]`. No `[footer]` content exists yet.
- `provideDecafMenu()` is called with no config (`src/frontend/src/app/app.config.ts:28`),
  so `menuConfig.footer` is unset; the shell's `ngx-decaf-imenu` renders without
  `menuFooter` content (`root-shell.component.html:30-50`).

### 1.3 Breakpoints — exact current values and definitions

| Rule | Value | Where defined | What it controls |
|:--|:--|:--|:--|
| Shell narrow / mobile | `(max-width: 768px)` (`NARROW_QUERY`) | `root-shell.component.ts:59`, `matchMedia` at `:362-368` → `narrow` signal (`:228`) | Right-sidebar drawer (`:263,465-471`), footer availability/rendering (`:273,287,128`), center-min and grid tracks (`:291`, `:311-325`), CSS `max-[769px]:hidden` in `footer/theme.ts:29` is the static complement |
| Library menu / imenu | `breakpoint = input<number>(1200)` px, matched with `(min-width: ${bp}px)` | `for-angular/src/lib/components/menu/menu.component.ts:122,248-272`; `imenu` inherits (`imenu.component.ts`) | Rail collapse/pin at desktop, drawer below (`menu.component.ts:22`, imenu template `:39`) |
| Split pane desktop | `ShellMenu.when = '(min-width: 1200px)'` | `ShellModel.ts:35`; bound `root-shell.component.html:8` | When the split pane is visible (drives `mobileOnly` hiding via `root-shell.component.scss:45`) |
| Shell desktop rail margin CSS | `@media (min-width: 1200px)` | `root-shell.component.scss:20-36` | 64px rail margin and `dcf-fixed` / `dcf-shell-full` margin rules |
| Header search | `searchBreakpoint: 'always' \| 'lg' \| 'xl'`, default `'xl'` | `header.component.ts:102`, class map `:110-120`; shell default `ShellModel.ts:99` | Search hidden below `lg` (1024px) or `xl` (1280px), or always visible |
| Header padding utilities | `min-[640px]:px-7.5 min-[992px]:px-10` (plus `sm:gap-4`) | `header/theme.ts:46` | Header horizontal padding |
| Design doc breakpoint scale | `xs` 480, `sm` 640, `md` 992, `lg` 1024, `xl` 1200, `2xl` 1536 | `for-angular/workdocs/ai/design/DESIGN.md:127` | Note: doc says `xl` 1200 while the header search map uses Tailwind `xl` (1280); documented inconsistency, not changed here |

The rule the owner does not remember — "switch to mobile" — is `NARROW_QUERY`
`(max-width: 768px)` in `root-shell.component.ts:59` for the shell's `narrow()`
(drawer/footer/sidebar), while the old "header only on mobile" switch is the
`mobileOnly` class using the split-pane 1200px rule (`root-shell.component.scss:44-47`).
These are different values and must not be conflated.

### 1.4 Library theme / language controls and persistence

- `DcfThemeToggleButtonComponent` (`for-angular/src/lib/components/utils/theme-toggle/theme-toggle-button.component.ts:38-119`)
  is binary: renders sun/moon from `NgxMediaService.isDarkModeSignal` (`:82`) and
  calls `mediaService.toggleDarkMode()` (`:117-119`). No 3-way/system UI exists.
- `DcfLangToggleButtonComponent` (`.../lang-toggle/lang-toggle-button.component.ts:55-182`)
  has `mode: 'icon' | 'full'` (`:61`), optional `languages` default en/pt (`:67-70`),
  uses `TranslateService.use(code)` and persists to `NgxStorage` under
  `DCF_LANG_STORAGE_KEY = 'dcf-lang'` (`:13,170-182`; constant `shared/constants.ts:129`).
- `NgxMediaService` (`for-angular/src/lib/services/media/media.service.ts`):
  - storage key `STORAGE_THEME_KEY = 'dcf-color-scheme'` (`:43`), stores only
    `'light'` or `'dark'` (`:243-250`); absence of a stored value means system
    preference (`:232-237`, `:274-283`).
  - `setColorScheme(scheme: WindowColorScheme | 'system')` (`:291-308`):
    `'light'`/`'dark'` persist and apply; `'system'` calls
    `clearStoredColorScheme()` (`:274-283`), which removes the key and applies
    `getSystemColorScheme()` (`:256-269`, `prefers-color-scheme` query).
  - `applyDarkModeClass(isDark)` (`:340-348`) toggles
    `AngularEngineKeys.DARK_PALETTE_CLASS = 'dcf-palette-dark'`
    (`shared/constants.ts:257`) on `document.documentElement`.
  - system media-query change listener only adapts when no stored preference exists
    (`:363-382`).
  - the service exposes `colorSchemeSignal` (`light` | `dark`) and
    `isDarkModeSignal`, but **no reactive preference mode** (`system` vs explicit
    light/dark). The stored key is the only record of "system".
- `provideDecafDarkMode()` (`shared/providers.ts:206-216`) opts into dark mode
  (`NgxMediaService.allowDarkMode()`), adds `has-dark-mode`, calls `initTheme()`;
  wired in `src/frontend/src/app/app.config.ts:26`. No default scheme is passed,
  so current boot resolution is: stored `light`/`dark`, otherwise OS preference.
- Library `header` template itself (`for-angular/src/lib/components/structure/header/header.component.ts:89,102`,
  `header.component.html:40-48`) also renders theme/lang toggles, but our
  `ShellHeaderComponent` owns its template (`header.component.html`), so the lib
  template is not in play.

### 1.5 Footer candidates

**(a) library imenu `menuFooter` / `menuConfig.footer`**

- Rendered inside `ngx-decaf-imenu` (`imenu.component.html:85-100`;
  `menu.component.html:73-82`); contract documented in
  `for-angular/src/lib/components/menu/README.md:104-118` and
  `imenu/README.md:96-106`.
- The root shell already uses `menuConfig.footer` through `ngComponentOutlet`
  (`root-shell.component.html:30-50`) when `provideDecafMenu({ footer })` is
  configured; today it is empty (`app.config.ts:28`).
- Only exists when `menuService.visible()` (`root-shell.component.html:14`):
  hidden on the `login` minimal route (`AppRoutes.ts:18`) — fine for auth — but
  also inside the mobile drawer, which is closed until the hamburger is tapped.
- Panel width is 290px expanded and 64px collapsed/fixed rail
  (`imenu.component.html:19-20`); the footer is `overflow-x-hidden`
  (`menu/theme.ts:88`), so four controls do not fit in the collapsed rail, and
  when the rail is collapsed the footer stays cramped inside 64px. Its height is
  capped at 50% of the panel (`menu/theme.ts:88`).
- On mobile the menu is a drawer managed by `ion-menu`; the footer is only
  reachable after opening the drawer. A custom `menuFooter` also replaces
  `footer: true` menu items (README above), coupling app chrome to nav items.

**(b) the shell `[footer]` region**

- Projected by the app into `app-root-shell` via `ShellSlotDirective`
  (`slot.directive.ts:8,20-32`; `root-shell.component.html:125-134`).
- It is a horizontal region spanning the center column, grid row 7
  (`footer/theme.ts:29`), with an existing resize handle
  (`footer/footer.component.html:9-17`) and `available` / `visibility` gates
  (`footer/footer.component.ts:31-52`).
- Today it is desktop-only (`footerOn` excludes `narrow()`,
  `root-shell.component.ts:279-288`; template `available` excludes `narrow()`
  `root-shell.component.html:128`; CSS `max-[769px]:hidden` in `footer/theme.ts:29`)
  and default hidden (`store/shell-layout.store.ts:54`).
- It is hidden by `minimal` (`root-shell.component.html:125`), so it does not
  appear on the login route either.
- It is app/shell chrome, not navigation chrome: settings/logout/theme/language
  are app-level controls and belong in the shell footer, not inside the menu.

**Pick: (b) the root shell `[footer]` region.** Justification: horizontal bar
fits four controls in one row, it is the shell's own named footer slot and
already wired to projection gating, it is independent from `menuService.visible()`
(so desktop controls work even when menu is hidden for a route), and it does not
collide with `provideDecafMenu({ footer })`. The two current blockers for the
"mobile where the header is shown" requirement are planned away: drop the
`!narrow()` exclusion from `footerOn` and the `available` input, and replace the
static `max-[769px]:hidden` utility with the existing `hidden`/visible class
switch driven by `shown()` (so the breakpoint input controls it). The footer
default becomes visible (today `false`).

## 2. Decisions

1. **DECISION FLAGGED FOR REVIEW: `'transparent' | 'theme'` union input vs a
   class-based/string background API — union.** `ShellHeaderBackground` lives in
   `header/theme.ts`; `ShellHeaderComponent.background = input<ShellHeaderBackground>('transparent')`.
   A union keeps OOCSS utility strings in `theme.ts`, type-checks the accepted
   values (`as const satisfies`), and is extended by adding a member. A free
   class string would let callers bypass tokens and dark pairs. Mapping:
   base header string drops `border-b`/`bg-*`/`dark:bg-*`; `background.transparent =
   'border-b-0 bg-transparent'` (no border, no background);
   `background.theme = 'border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-950'`
   (inherits the shell surface from `rootShellTheme.root`, `theme.ts:80`,
   keeping the border for separation; if the owner wants no border in `theme`
   too, drop the border classes there).
2. **DECISION FLAGGED FOR REVIEW: numeric `mobileBreakpoint` input (px) vs CSS
   query string input — numeric px, default 768.** `RootShellComponent` gets
   `mobileBreakpoint = input<number>(768)`. The `narrow` signal is driven by a
   `matchMedia` effect on `(max-width: ${bp}px)` re-created when the input
   changes (replacing the module constant `NARROW_QUERY` at
   `root-shell.component.ts:59,362-368`); it mirrors the library menu
   `breakpoint` input convention (`menu.component.ts:122,253`). The existing
   other breakpoints (`menu.when` 1200, `searchBreakpoint` lg/xl, header padding
   utilities) stay untouched.
3. **DECISION FLAGGED FOR REVIEW: header enable API — `headerEnabled` model,
   default `false`, mobile-only when enabled, ANDed with route visibility.**
   `RootShellComponent` gets `headerEnabled = model<boolean>(false)`;
   `headerOn = computed(() => headerEnabled() && narrow() && !minimal() &&
   menuService.headerVisible())`. The route flag (`data.showHeader`) still wins
   when false (login `AppRoutes.ts:19`); `minimal()` stays the login layout
   definition (`root-shell.component.ts:245-246`). Alternative considered:
   naming it `showHeader` — rejected because it collides with route data
   `showHeader` resolved by `NgxMenuService.headerVisible()` and invite
   confusion. Removing `ShellHeader.mobileOnly` from `ShellModel` and the
   `dcf-shell-header-mobile-only` CSS rule follows: the header now only renders
   in the narrow viewport anyway. If the owner later wants a desktop header,
   add a separate width scope rather than resurrecting `mobileOnly`.
4. **DECISION FLAGGED FOR REVIEW: footer candidate (b) shell `[footer]` region
   vs (a) imenu `menuFooter` — (b), with narrow availability + default visible.**
   Evidence and reasoning in §1.5. Concrete changes: remove `!narrow()` from
   `footerOn` and from the `available` binding; remove `max-[769px]:hidden` from
   `footer/theme.ts:29`; change `defaultShellLayout().footer.visibility` to
   `true` (`store/shell-layout.store.ts:54`). Consequence: footer is a persistent
   bottom bar on mobile too, which satisfies "mobile where the header is shown".
5. **DECISION FLAGGED FOR REVIEW: theme 3-way implementation — app-local
   `ThemeModeService` over `NgxMediaService` vs extending the library now —
   app-local service + library ticket.** The library has the storage/apply
   primitives but no preference-mode signal (`media.service.ts:291-308`, no
   `'system'` getter/preference). Add a small injectable
   `src/frontend/src/app/services/theme-mode.service.ts` owning
   `mode = signal<'system' | 'light' | 'dark'>('system')`; initialize by reading
   `NgxStorage.get(NgxMediaService.STORAGE_THEME_KEY)` (`null` → `'system'`);
   `setMode(mode)` calls `mediaService.setColorScheme(mode)` and updates the
   signal (on `'system'`, the library clears the key and follows OS changes,
   `media.service.ts:274-283,363-382`). Persistence stays the library key
   `dcf-color-scheme`. File a library ticket to expose a reactive preference
   mode / `themePreferenceSignal` in `NgxMediaService`; when it lands, delete
   the app service and read the library signal.
6. **Language control: reuse the library `DcfLangToggleButtonComponent`** in
   `mode="full"` (or `icon`, footer layout chooses full label) — no new switcher
   component. Persistence remains the library `dcf-lang` key via `NgxStorage`
   (`lang-toggle-button.component.ts:177-181`); nothing added to the shell
   layout store.
7. **Settings button: library `DcfButtonComponent` with `Router.navigateByUrl('/settings')`**
   (`AppRoutes.ts:41-48` defines the `settings` route); label i18n key.
8. **Logout button: button + `logoutEvent` output only; flag auth gap.**
   The shell footer tools component emits `logoutEvent`; `AppComponent` binds
   `(logoutEvent)="handleLogout()"` with an explicit TODO-style comment to call
   the future auth/logout handler (no auth service exists in the repo today;
   do not invent a token clear or window key mutation). Flagged as a follow-up
   ticket for the auth work.
9. **Footer tools component placement: app-owned component under
   `src/frontend/src/app/components/shell-footer-tools/`** (pages skill: app
   component created in app, selector `app-`, theme.ts, README). It is projected
   from `AppComponent` into the shell `[footer]` slot; the shell stays layout
   only and does not depend on app services.

## 3. Target API

### `ShellHeaderComponent` (`src/frontend/src/components/root-shell/header/header.component.ts`)

| Member | Kind | Type | Default | Notes |
|:--|:--|:--|:--|:--|
| `background` | `input` | `ShellHeaderBackground` (`'transparent' \| 'theme'`) | `'transparent'` | maps to `theme.background[background()]` |
| `showFooterToggle` | `model` | `boolean` | `true` | unchanged |
| `showRightToggle` | `model` | `boolean` | `true` | unchanged |
| `footerToggleLabel`, `rightToggleLabel`, `footerControls`, `rightControls`, `footerPressed`, `rightExpanded` | `input` | existing types | unchanged | unchanged |
| `footerToggleEvent`, `rightToggleEvent` | `output` | `void` | — | unchanged |
| inherited `DcfHeaderComponent` inputs | inherited | existing | unchanged | `showMenuButton`, `showBackButton`, `title`, `showSearch`, `searchBreakpoint`, `menuId`, `backButtonLink`, `className`, `uid`; template no longer renders theme/lang buttons |

Template: remove `ngx-decaf-theme-toggle-button` and `ngx-decaf-lang-toggle-button`
imports/render blocks and their `@if`s; bind root header `<header [class]="theme.header + ' ' + theme.background[background()] + ' ' + elementClass()">`.
Theme: `IShellHeaderTheme` adds `background: Readonly<Record<ShellHeaderBackground, string>>`;
`themeToggle` slot removed if unused (check no remaining caller; if kept, leave dead slot out per OOCSS rule).

### `RootShellComponent` (`src/frontend/src/components/root-shell/root-shell.component.ts`)

| Member | Kind | Type | Default | Notes |
|:--|:--|:--|:--|:--|
| `headerEnabled` | `model` | `boolean` | `false` | shell/page turns header on explicitly |
| `mobileBreakpoint` | `input` | `number` (px) | `768` | drives `narrow` `matchMedia` |
| `headerBackground` | `input` | `ShellHeaderBackground` | `'transparent'` | forwarded to `app-shell-header [background]` |
| existing region models/inputs | — | — | — | unchanged except footer visibility default |
| `narrow` | internal signal | `boolean` | computed from `mobileBreakpoint` | recomputed in effect when input changes |
| `headerOn` | internal computed | `boolean` | `headerEnabled() && narrow() && !minimal() && menuService.headerVisible()` | gates `@if (headerOn())` |

Template: `@if (headerOn()) { <app-shell-header ... [background]="headerBackground()" ... /> }`;
drop `[class.dcf-shell-header-mobile-only]` and `showThemeButton`/`showLangButton`
bindings; footer binding drops `!narrow()` from `available`. Remove the copied
`ion-split-pane.split-pane-visible .dcf-shell-header-mobile-only` rule from
`root-shell.component.scss` if nothing else uses it (grep confirms only this
binding).

### `ShellModel` (`src/frontend/src/components/root-shell/ShellModel.ts`)

- `ShellHeader`: remove `showThemeButton` and `showLangButton` (no longer rendered
  by the shell header); remove `mobileOnly` (replaced by shell `headerEnabled` +
  narrow gating). Keep `showSearch` and `searchBreakpoint`.
- `ShellMenu`: unchanged (`when` 1200 stays).
- `ShellLogo`: unchanged.

### `ShellFooterComponent` (`src/frontend/src/components/root-shell/footer/`)

- No API addition required; it inherits `available` from the shell. Theme
  `visible` drops `max-[769px]:hidden`; keep `[grid-column:2] [grid-row:7]`,
  border and palette pair. Default `footer.height` may need a minimum touch
  height: set default `height = 44` (or keep 36 and raise `minHeight` to 44);
  recommended 48px to fit 42px `dcf-touch-target` controls — flag as UI polish
  in the implementation, not a separate decision.

### New app component `ShellFooterToolsComponent` (`selector: 'app-shell-footer-tools'`)

| Member | Kind | Type | Default | Notes |
|:--|:--|:--|:--|:--|
| `logoutEvent` | `output` | `void` | — | emits on logout button click |
| `showTheme` / `showLanguage` / `showSettings` / `showLogout` | `input` | `boolean` | `true` | optional per-control toggles (cheap, lets app hide any later) |

Internals: inject `ThemeModeService` for the 3-way theme control (3
`ngx-decaf-button` options or a dropdown, `aria-pressed`/`aria-label` via
translate pipe, library icons), render `ngx-decaf-lang-toggle-button` second,
`ngx-decaf-button` "Settings" third (`Router.navigateByUrl('/settings')`),
`ngx-decaf-button` "Log out" fourth (`logoutEvent.emit()`). All visible strings
through `translate` keys under `shell.footer.*`. Content order in the footer
HTML exactly: theme, language, settings, logout.

### `AppComponent`

- Template: pass header inputs if needed in a future page (`[headerEnabled]="false"`
  default can stay implicit; the shell default is off), project
  `<div footer><app-shell-footer-tools (logoutEvent)="handleLogout()" /></div>`
  into `app-root-shell` (add imports for the component).
- Add `handleLogout(): void` with a TODO comment naming the future auth handler
  (no auth implementation).

## 4. File list and batches

### Batch 1 — Header rework, breakpoint input, header gating

Owns:
1. `src/frontend/src/components/root-shell/header/theme.ts`
   — add `ShellHeaderBackground` union + `background` class map; strip border/bg from `header` base; remove unused slots only if dead.
2. `src/frontend/src/components/root-shell/header/header.component.ts`
   — add `background` input; drop theme/lang toggle imports if no longer referenced.
3. `src/frontend/src/components/root-shell/header/header.component.html`
   — remove theme/lang toggle blocks; apply background class map.
4. `src/frontend/src/components/root-shell/root-shell.component.ts`
   — add `headerEnabled` model, `mobileBreakpoint` input, `headerBackground` input, `headerOn` computed; replace `NARROW_QUERY` constant with reactive `matchMedia` effect on `mobileBreakpoint`; drop `!narrow()` from `footerOn`; update JSDoc.
5. `src/frontend/src/components/root-shell/root-shell.component.html`
   — gate header on `headerOn()`, pass `[background]="headerBackground()"`, remove theme/lang/mobileOnly bindings; footer `available` drops `!narrow()`.
6. `src/frontend/src/components/root-shell/root-shell.component.scss`
   — remove `.dcf-shell-header-mobile-only` rule if no longer used.
7. `src/frontend/src/components/root-shell/ShellModel.ts`
   — remove `ShellHeader.showThemeButton`, `showLangButton`, `mobileOnly`; update JSDoc.
8. `src/frontend/src/components/root-shell/store/shell-layout.store.ts`
   — `defaultShellLayout().footer.visibility = true` (and optional height 44/48).

### Batch 2 — Footer region availability, footer tools, app wiring, i18n

Owns:
1. `src/frontend/src/components/root-shell/footer/theme.ts`
   — remove `max-[769px]:hidden`; keep palette/border/grid slots; adjust height defaults if footer component/store touched (coordinate with batch 1 store height — assign footer height default change to batch 1 only; batch 2 keeps component API).
2. `src/frontend/src/app/services/theme-mode.service.ts` (new)
   — `ThemeMode` type, `ThemeModeService` with `mode` signal, init from `NgxStorage` + `NgxMediaService.STORAGE_THEME_KEY`, `setMode()` calling `NgxMediaService.setColorScheme()`.
3. `src/frontend/src/app/components/shell-footer-tools/shell-footer-tools.component.ts` (new)
   — standalone OnPush, imports library button/lang toggle/icon/translate, theme.ts wiring, outputs as above.
4. `src/frontend/src/app/components/shell-footer-tools/shell-footer-tools.component.html` (new)
   — exact order theme, language, settings, logout; tokens with `dark:` pairs.
5. `src/frontend/src/app/components/shell-footer-tools/shell-footer-tools.component.scss` (new, empty or minimal `:host` only if needed).
6. `src/frontend/src/app/components/shell-footer-tools/theme.ts` (new)
   — class map per component convention.
7. `src/frontend/src/app/components/shell-footer-tools/README.md` (new)
   — public API, order contract, persistence notes, logout TODO.
8. `src/frontend/src/app/app.component.ts`
   — import `ShellFooterToolsComponent`, add `handleLogout()` TODO.
9. `src/frontend/src/app/app.component.html`
   — project `<div footer><app-shell-footer-tools (logoutEvent)="handleLogout()" /></div>`.
10. `src/frontend/src/assets/i18n/en.json`
    — add `shell.footer.*` keys (see §5).
11. `src/frontend/src/assets/i18n/pt.json`
    — same keys in Portuguese.

Batch 2 depends on batch 1's footer `available`/`footerOn` template changes to make the footer render on mobile and by default; run batch 2 after batch 1 (they own disjoint files; a parallel run would compile-fail only if the `app.component.html` binds batch 1's new shell inputs — keep all new bindings in batch 1's files so the two batches touch disjoint files and can run in parallel once the API contract in §3 is frozen; recommended order is 1 then 2 for a single implementer).

### Batch 3 — Documentation / parity

Owns:
1. `PARITY.md`
   — record the header background input, breakpoint input, header gating change, footer region changes and footer tools (harness-specific extension) per the repository maintenance rule.
2. `workdocs/ai/analisys/root-shell-header-plan.md` is this plan (not edited by implementer).

Batch 3 depends on batches 1–2; run last or in parallel with batch 2 (no overlapping files, but content must describe final code).

## 5. i18n keys

`src/frontend/src/assets/i18n/en.json` — extend `shell`:

```json
"shell": {
  "toggleFooter": "Toggle footer",
  "footer": {
    "label": "Footer tools",
    "theme": "Theme",
    "themeLight": "Light",
    "themeDark": "Dark",
    "themeSystem": "System",
    "language": "Language",
    "settings": "Settings",
    "logout": "Log out"
  }
}
```

`pt.json`:

```json
"shell": {
  "toggleFooter": "Alternar rodapé",
  "footer": {
    "label": "Ferramentas do rodapé",
    "theme": "Tema",
    "themeLight": "Claro",
    "themeDark": "Escuro",
    "themeSystem": "Sistema",
    "language": "Idioma",
    "settings": "Configurações",
    "logout": "Sair"
  }
}
```

No existing keys need removal: `shell.toggleFooter` stays (footer toggle label
still passed to the shell header); `harness.theme.*` and
`harness.language.toggle` stay (command palette/settings usage, untouched).
Library component keys (`component.lang_toggle.*`, `component.theme_toggle.*`)
stay in the library catalogs; do not add app keys there.

## 6. Persistence

- `harness.shell-layout.v1` (`store/shell-layout.store.ts:34`): keeps only
  layout region state (visibility/resizable/size/position/expanded and the new
  footer default). Do NOT store theme mode or locale here.
- Theme mode: library key `dcf-color-scheme` via `NgxMediaService`
  (`media.service.ts:43,243-250,291-308`); `'light'`/`'dark'` stored by the
  library; `'system'` is represented by the key being absent (library clears it).
- Locale: library key `dcf-lang` via `DcfLangToggleButtonComponent` /
  `NgxStorage` (`lang-toggle-button.component.ts:177-181`); no shell store entry.
- Existing users with a persisted `footer.visibility: false` from v1 will keep
  the footer hidden after the default change (normalize merges stored values,
  `store/shell-layout.store.ts:64-73`). Either accept (the owner can toggle it
  via the header/footer toggle) or bump `SHELL_LAYOUT_PERSIST_NAME` to
  `harness.shell-layout.v2` to force default-visible; recommended: keep the key
  and accept the stored preference, flag in risks.

## 7. Verification steps for the implementer

1. Typecheck: `./node_modules/.bin/tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir src`
   (per prompt; also run `npx tsc -p tsconfig.json --noEmit` if the root program
   is touched — it is not expected to be).
2. Optional template build if available: `cd src/frontend && npx ng build --configuration development`
   (confirm Angular template compilation, since `tsc` does not check templates).
3. Browser checks (start no server; if a server already runs on 4210/3480 use it):
   - Desktop width (>= 769px): header not rendered (default `headerEnabled`
     false); footer visible by default with controls in order theme, language,
     settings, logout; check light, dark, system (OS emulation) and collapsed
     side rail; header background `theme` and `transparent` when header is
     forced on for a test route.
   - Mobile width (<= 768px): header renders only when enabled and only in
     narrow viewport; header has no bottom border and transparent background by
     default; footer remains reachable and controls work; drawer still opens
     from header menu button; breakpoint input change (e.g. 900) moves the mobile
     switch.
   - Login route: `minimal` layout hides header/footer/menu regardless of the
     new inputs.
   - Theme: selecting light/dark/system updates `.dcf-palette-dark` on
     `documentElement` and persists across reload; system follows OS change.
   - Language: selecting PT/EN updates strings and persists under `dcf-lang`.
   - Settings button navigates to `/settings`; logout emits and shows the
     pending TODO behaviour (no auth invented).
   - Accessibility: icon-only buttons have translated `aria-label`,
     `aria-pressed` on the active theme option, focus visible, touch targets
     meet 42px.
4. No spec work in this round (owner: specs at end of night).

## 8. Risks and open questions for the owner (max 5)

1. Should `headerEnabled` when turned on show only on mobile (as planned) or on
   all widths? (yes = mobile only as planned / all widths)
2. Should the footer stay visible on mobile (planned) or be desktop-only?
   (yes = visible on mobile / desktop-only)
3. Is accepting a previously stored `footer.visibility: false` on reload fine,
   or should the layout store key bump to force the new default visible?
   (keep key / bump key)
4. For the `theme` header background variant, keep the bottom border or remove
   it too (transparent has no border)? (keep border / no border)
5. Logout: keep the output + TODO handler until auth lands, or point it at a
   named future route/service stub? (TODO / stub)

## 9. Complexity score

7/10 — cross-cutting changes across shell, header, footer region, app-level
theme state and i18n, but each edit is small and the target API is fixed above.
