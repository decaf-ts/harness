# harness-settings-card

`<ngx-decaf-harness-settings-card [title]="...">` (`DcfHarnessSettingsCardComponent`): the card of
every settings page. `MainComponent` renders it once; a page never adds its own card.

- Inputs: `title` (text or translation key; nothing is drawn while empty), `theme`, `className`.
- Composes `ngx-decaf-card` and `ngx-decaf-card-title`.
- **Do not regress:** the content area has no inset, so rows and dividers reach both edges. Content
  that is not a row brings its own `px-6`.
- **Do not regress:** the card does not clip (`overflow-visible!`). The library card does, and cuts
  select panels and menus.

Spec: `harness-settings-card.component.spec.ts` (`npm run test:frontend -- "<glob>"`).
