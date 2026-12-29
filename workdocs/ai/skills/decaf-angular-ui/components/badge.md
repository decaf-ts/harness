---
components:
  - selector: ngx-decaf-badge
    intent: Compact semantic label for a status, category or count inside content.
    triggers: [etiqueta de status, selo de categoria, status badge, category chip]
    notFor:
      - when: the element is a clickable action
        use: ngx-decaf-button
      - when: the row is a menu action
        use: ngx-decaf-dropdown-item
---

# badge

## Example

```html
<ngx-decaf-badge color="success" fill="light" shape="circled" size="small">Ativo</ngx-decaf-badge>
```

## Common mistakes

- `BadgeColor` is the subset `primary | success | error | warning | info | light | dark`; an unsupported color is a compile error.
- The `content` model replaces projected content when set.
- `startIcon` and `endIcon` take a registered Tabler icon name (preferred, rendered through `ngx-decaf-icon`); inline `<svg` markup is legacy and renders through `safeHtml` (developer-controlled markup only).
- The badge has no interaction outputs.

## Accessibility

**Built in:** optional `ariaLive` sets `aria-live` on the visible label span; the badge adds no role by itself.
**You must provide:** the visible status text and `ariaLive` only when the badge updates dynamically.

## API

<!-- api:start -->
### `ngx-decaf-badge`

Class `DcfBadgeComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLive` | `BadgeAriaLive` | — | no |
| `className` | `string` | `''` | no |
| `color` | `BadgeColor` | `'primary'` | no |
| `content` | `string \| undefined` | — | no |
| `endIcon` | `string \| undefined` | `undefined` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `fill` | `ElementFill` | `'light'` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `shape` | `BadgeShape` | `'circled'` | no |
| `size` | `BadgeSize` | `'default'` | no |
| `startIcon` | `string \| undefined` | `undefined` | no |
| `theme` | `Partial<IBadgeTheme>` | — | no |

**Outputs**

| Output | Type |
| --- | --- |
| `contentChange` | `string \| undefined` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/badge/README.md).
