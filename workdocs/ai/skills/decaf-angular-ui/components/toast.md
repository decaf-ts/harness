---
components:
  - selector: ngx-decaf-toast
    intent: Floating notification overlay with an optional auto-dismiss timer and action buttons.
    triggers: [notificação temporária, aviso flutuante, toast notification, temporary notification]
    notFor:
      - when: the message must stay in the page flow
        use: ngx-decaf-alert
      - when: the user must confirm or cancel an action
        use: ngx-decaf-modal-confirm
---

# toast

## Example

```html
<ngx-decaf-toast
  [(isOpen)]="toastOpen"
  header="Salvo"
  message="Registro atualizado"
  color="success"
  [duration]="3000"
  position="bottom"
  layout="baseline"
/>
```

## Common mistakes

- `isOpen` is the single source of truth; the constructor effect presents and dismisses on flips, and both paths write it back.
- The component input `duration` defaults to 2000 ms; `0` keeps it on screen. `DEFAULT_TOAST_OPTIONS` used by `getNgxToast`/`NgxToast` defaults to 3000 ms.
- `create()` forwards only the enumerated `ToastOptions` keys; a new input needs its type entry or it is dropped.
- The toast stacks above Ionic overlays and the loading spinner (`z-index: 50000`); do not lower it.
- Auto-destroy is deferred 50 ms after dismiss so the exit animation finishes.

## Accessibility

**Built in:** `role="status"` with `aria-live="polite"`; translated close button label; decorative icon is `aria-hidden`; button handlers run before dismissal and returning `false` suppresses it.
**You must provide:** readable header/message text and action labels, a sensible `duration`, and a decision path for messages the user must act on (toast is not the place for confirmations).

## API

<!-- api:start -->
### `ngx-decaf-toast`

Class `DcfToastComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `animated` | `boolean` | `true` | no |
| `baseClassName` | `string` | `''` | no |
| `borders` | `boolean` | `false` | no |
| `buttons` | `(IToastButton \| string)[] \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `color` | `ToastColor \| undefined` | `undefined` | no |
| `duration` | `number` | `2000` | no |
| `header` | `string \| undefined` | `undefined` | no |
| `icon` | `string \| undefined` | `undefined` | no |
| `isOpen` | `boolean` | `false` | no |
| `keyboardClose` | `boolean` | `false` | no |
| `layout` | `ToastLayout` | `'baseline'` | no |
| `message` | `string \| undefined` | `undefined` | no |
| `position` | `ToastPosition` | `'bottom'` | no |
| `theme` | `Partial<IToastTheme>` | — | no |
| `translucent` | `boolean` | `false` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `didDismissEvent` | `IToastEventDetail` |
| `isOpenChange` | `boolean` |
| `presentEvent` | `void` |
| `willDismissEvent` | `IToastEventDetail` |
| `willPresentEvent` | `void` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/toast/README.md).
