---
components:
  - selector: ngx-decaf-loading
    intent: Full-viewport loading overlay with spinner and optional live-updatable message.
    triggers: [carregando overlay, loading overlay, tela de carregamento, aguarde, blocking loader]
    notFor:
      - when: an inline loading indicator
        use: ngx-decaf-spinner
      - when: determinate progress with a percentage
        use: ngx-decaf-progress
  - selector: ngx-decaf-spinner
    intent: Inline SVG/CSS loading spinner (crescent, dots, pulse) with an accessible status wrapper.
    triggers: [indicador de carregamento, spinner, carregando, loading spinner, rodinha]
    notFor:
      - when: a blocking full-screen loading overlay
        use: ngx-decaf-loading
---

# loading

## Example

```html
<ngx-decaf-spinner name="dots" color="primary" label="Loading results" />
<ngx-decaf-loading [(isOpen)]="loading" message="Loading records..." />
```

## Common mistakes

- On `ngx-decaf-loading`, `spinner: null` removes the spinner slot while `undefined` shows the default.
- `htmlAttributes` skips the reserved `class`, `id` and `style` keys; the class/id inputs own them.
- `dismiss()` returns `false` when nothing is presented; `willDismiss()`/`didDismiss()` replay the last detail after dismissal.
- On `ngx-decaf-spinner`, unknown `name` values fall back to `crescent`, and `duration`/`paused` bind as styles rather than classes.
- Dots and pulse animation classes stay on the inner circles, not on the svg box.
- Overlay hosts created in specs must be destroyed through `NgxRenderingEngine.destroyHostComponent`.

## Accessibility

**Built in:** The loading host is `role="dialog"` with `aria-modal` and `aria-labelledby` while a message exists; the backdrop is a focusable `role="button"` when dismissible; both wrappers expose a status region with `sr-only` text. The spinner wrapper is `role="status"` with `aria-live="polite"` and a decorative `aria-hidden` svg.

**You must provide:** Translated `message`/`label` text, and an accessible name for dismissible backdrops (supplied by the translated dismiss label).

## API

<!-- api:start -->
### `ngx-decaf-loading`

Class `DcfLoadingComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `animated` | `boolean` | `true` | no |
| `backdropDismiss` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `duration` | `number` | `0` | no |
| `htmlAttributes` | `Record<string, unknown> \| undefined` | `undefined` | no |
| `id` | `string \| undefined` | `undefined` | no |
| `isOpen` | `boolean` | `false` | no |
| `keyboardClose` | `boolean` | `true` | no |
| `message` | `string \| undefined` | `undefined` | no |
| `overlayIndex` | `number` | `0` | no |
| `showBackdrop` | `boolean` | `true` | no |
| `spinner` | `SpinnerName \| null \| undefined` | `undefined` | no |
| `spinnerColor` | `ElementColor` | `'primary'` | no |
| `theme` | `Partial<ILoadingTheme>` | — | no |
| `translucent` | `boolean` | `false` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `didDismissEvent` | `ILoadingEventDetail` |
| `isOpenChange` | `boolean` |
| `messageChange` | `string \| undefined` |
| `presentEvent` | `void` |
| `willDismissEvent` | `ILoadingEventDetail` |
| `willPresentEvent` | `void` |

### `ngx-decaf-spinner`

Class `DcfSpinnerComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `color` | `ElementColor` | `'primary'` | no |
| `duration` | `number \| undefined` | — | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `label` | `string \| undefined` | — | no |
| `name` | `SpinnerName` | `'crescent'` | no |
| `paused` | `boolean` | `false` | no |
| `size` | `SpinnerSize \| number` | — | no |
| `stroke` | `number` | `2` | no |
| `theme` | `Partial<ISpinnerTheme>` | — | no |

<!-- api:end -->

## More

See the [loading README](../../../src/lib/components/loading/README.md) and the [spinner README](../../../src/lib/components/spinner/README.md).
