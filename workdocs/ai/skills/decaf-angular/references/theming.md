# Theming (consumer side)

The token rules are in `decaf-angular-styling` ("Tokens and dark mode", "Text-field focus pattern"). Apply them;
ignore its `theme.ts`, `dcf-` prefix, Figma and `ionic.scss` editing rules (library-internal).

## Where the consumer sets colours

| Layer | Source (package path) | Consumer action |
| --- | --- | --- |
| Base tokens `--dcf-color-primary`, `-secondary`, `-success`, `-warning`, `-danger`, ... | `assets/theme/variables.scss` (`:root`, and `.dcf-palette-dark` for dark) | Override in the app theme file, loaded after the library styles (`bootstrap.md` section 4). |
| Tailwind scales `primary-25..950`, `error-*`, ... | `assets/tailwind.theme.css`, derived from `--dcf-color-*` | Nothing: overriding the base token re-derives the scale at runtime. |
| Ionic colours `--ion-color-*` | `assets/theme/overrides/ionic.scss`, mapped from `--dcf-color-*` | Nothing: same as above. |

- Use tokens (`var(--dcf-color-primary)`, Tailwind utilities), never raw hex, in component styles. App-only tokens
  get an app prefix and a value in both `:root` and `.dcf-palette-dark`.
- Keep one base per colour for both palettes; dark text uses a lighter step (`text-error-500 dark:text-error-400`).
  Check every new text colour against WCAG AA (4.5:1 text, 3:1 icons and focus rings) in both palettes.
- Dark mode is class-based: `NgxMediaService` toggles `.dcf-palette-dark` on `<html>`. It only works with
  `provideDecafDarkMode()`; `provideDecafDarkMode(WindowColorSchemes.light)` starts light whatever the OS says.
  Component SCSS uses `:host-context(.dcf-palette-dark)`, never `prefers-color-scheme`; code reads
  `NgxMediaService.isDarkModeSignal()`.
- A theme change the user asks for crossfades the page for 200ms (View Transition; direct without it,
  with reduced motion, on load and on a system change). The class and the signals change together
  one frame later inside the transition, and `setColorScheme` resolves after it. Code that reads
  `isDarkModeSignal()` right after `toggleDarkMode()` without awaiting still sees the old value;
  `toggleDarkMode()` returns the newly requested scheme.
- An app override of a library component goes in one app stylesheet section per gap, with a comment naming the
  gap. Prefer an input of the component when one exists.

## Menu drawer

With `ShellModel.inset: true` the desktop shell frames the page with `--dcf-shell-inset-gap` (0.5rem), `--dcf-shell-inset-radius` (0.5rem) and `--dcf-shell-inset-frame-color` (light gray-50, dark gray-950); the menu follows the frame colour unless `--dcf-menu-background` is set.

The drawer is themed by tokens: set `--dcf-menu-background`, `--dcf-menu-text`, `--dcf-menu-hover`
and `--dcf-menu-active` on `:root` or any ancestor, and the widths (`--dcf-sidebar-width-expanded`,
`--dcf-sidebar-width`, `--dcf-sidebar-width-mobile`) on `:root` or above the split pane. Unset,
they follow the palette. Read `decaf-angular-styling/references/menu-theming.md` before
overriding classes. Logo sources and sizes come from
`ShellLogo` (`logoSrc`, `logoSrcDark`, `iconSrc`, `logoWidth`, `logoHeight`, `iconSize`, `alt`); the three
path fields are optional and fall back to the `logo` of `provideDecafEnvironment`, then the built-in Decaf assets.
