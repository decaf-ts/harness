# card

`<ngx-decaf-harness-settings-card [title]="...">` (`DcfHarnessSettingsCardComponent`): the card of
one group of settings, with the title of the group above it. The application draws one per group; a section
adds its own card only when it brings its title too (a layout with `static ownCard`).

- Inputs: `title` (text or translation key, small and muted, an `h2` that names the region; nothing is drawn while empty, which is
  how a page without groups looks), `theme`, `className`.
- `loading` draws a wait in the place of the content. `error` (the reason, text or key) and `errorTitle` (key of what failed) say that
  the content could not be read, with Retry: `(retryEvent)`. Only for a card with nothing else to draw: a save that failed shows over
  the page (`../failure`).
- The first card of the page of a plugin starts with the row that turns it on and off (`../switch`), which also says whether the plugin is on. It comes from `DcfHarnessSettingsStateService`, written by the application: a plugin never draws
  it, and one that is always on has none.
- Composes `ngx-decaf-card`.
- **Do not regress:** the content area has no inset, so rows and dividers reach both edges. Content
  that is not a row brings its own `px-6`.
- **Do not regress:** the card does not clip (`overflow-visible!`). The library card does, and cuts
  select panels and menus.

Spec: `card.component.spec.ts` (`npm run test:frontend -- "<glob>"`).

## When to use it

The card of one group of settings, with the group title above it, and its loading, error and Retry
states. The application draws one per group; a section adds its own card only when it brings its title too.

## Words

card de configurações, grupo de configurações, cartão de settings, settings card, settings group, settings panel

## Not for

- A generic content card: the library `ngx-decaf-card`.
- A list of settings rows inside the card: `ngx-decaf-harness-settings-rows`.
- An empty message inside the card: `ngx-decaf-harness-settings-empty`.

## Example

```html
<ngx-decaf-harness-settings-card title="settings.providers.title" [loading]="loading()" [error]="error()" (retryEvent)="load()">
  <ngx-decaf-harness-settings-rows [rows]="rows()">...</ngx-decaf-harness-settings-rows>
</ngx-decaf-harness-settings-card>
```

## Common mistakes

- The content area has no inset: content that is not a row brings its own `px-6`.
- The card does not clip (`overflow-visible!`); do not add clipping that would cut select panels or menus.
- `error` is only for a card with nothing else to draw; a failed save belongs over the page.
- Do not draw the plugin switch yourself: the first card of a plugin receives it from the state service.

## Accessibility

**Built in:** a `section` named by its `h2` title through `aria-labelledby`; the loading spinner
has a translated label; the error is a danger `ngx-decaf-alert` with a Retry button. **You must
provide:** a translated `title` and `errorTitle`, and a translated `error` message.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `""` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `error` | `string` | `""` | no |
| `errorTitle` | `string` | `"settings.card.failed"` | no |
| `loading` | `boolean` | `false` | no |
| `locale` | `string` | `""` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<IHarnessSettingsCardTheme>` | — | no |
| `title` | `string \| undefined` | — | no |
| `uid` | `string` | `'dcf-harness-settings-card-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `retryEvent` | `void` |

<!-- api:end -->
