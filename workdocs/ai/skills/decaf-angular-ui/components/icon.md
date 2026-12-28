---
components:
  - selector: ngx-decaf-icon
    intent: Tabler icon primitive rendered from the SVG sprite, decorative by default.
    triggers: [ícone tabler, ícone decorativo, tabler icon, decorative icon]
    notFor:
      - when: the icon is an interactive action
        use: ngx-decaf-button
      - when: an image with alternative text is shown
        use: ngx-decaf-image
---

# icon

## Example

```html
<ngx-decaf-icon name="home" size="large" color="primary" />
<ngx-decaf-icon name="close" [ariaLabel]="'Fechar'" [button]="true" (clickEvent)="close()" />
```

## Common mistakes

- Without `ariaLabel` the icon is `aria-hidden="true"`; give it a name only when it carries meaning.
- `shape` without `fill` is a silent no-op.
- Color is suppressed while a `fill` is active; the glyph inherits the fill text color.
- Sizing applies to the SVG, never to the wrapper; `size` accepts `small` (18), `large` (32), a number or numeric string, else 24.
- `name` strips a legacy `ti-` prefix; the sprite carries base names.

## Accessibility

**Built in:** `ariaLabel` sets `role="img"` and `aria-label`; without it the SVG is `aria-hidden`; button mode renders a native button with a visible focus ring and suppresses clicks when disabled.
**You must provide:** `ariaLabel` for meaningful icons, plus an accessible name on any icon-only button.

## API

<!-- api:start -->
### `ngx-decaf-icon`

Class `DcfIconComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLabel` | `string` | `''` | no |
| `borders` | `boolean` | `false` | no |
| `button` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `color` | `ElementColor \| string` | — | no |
| `disabled` | `boolean` | `false` | no |
| `fill` | `ElementFill` | — | no |
| `flipRtl` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `shape` | `IconShape` | — | no |
| `size` | `IconSize \| undefined` | — | no |
| `spritePath` | `string` | `'assets/icons-sprites.svg'` | no |
| `stroke` | `number` | `1.5` | no |
| `theme` | `Partial<IIconTheme>` | — | no |
| `type` | `string` | `'button'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `MouseEvent` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/icon/README.md).
