# card

`<ngx-decaf-harness-settings-card [title]="...">` (`DcfHarnessSettingsCardComponent`): the card of
one group of settings, with the title of the group above it. The application draws one per group; a section
adds its own card only when it brings its title too (a layout with `static ownCard`).

- Inputs: `title` (text or translation key, small and muted, an `h2` that names the region; nothing is drawn while empty, which is
  how a page without groups looks), `theme`, `className`.
- `loading` draws a wait in the place of the content. `error` (the reason, text or key) and `errorTitle` (key of what failed) say that
  the content could not be read, with Retry: `(retryEvent)`. Only for a card with nothing else to draw: a save that failed shows over
  the page (`../failure`).
- The first card of the page of a plugin starts with the row that turns it on and off (`settings.active.*`), which also says, while
  it is off, that nothing is saved. It comes from `DcfHarnessSettingsStateService`, written by the application: a plugin never draws
  it, and one that is always on has none.
- Composes `ngx-decaf-card`.
- **Do not regress:** the content area has no inset, so rows and dividers reach both edges. Content
  that is not a row brings its own `px-6`.
- **Do not regress:** the card does not clip (`overflow-visible!`). The library card does, and cuts
  select panels and menus.

Spec: `card.component.spec.ts` (`npm run test:frontend -- "<glob>"`).
