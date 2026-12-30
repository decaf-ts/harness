---
components:
  - selector: ngx-decaf-not-found
    intent: Full-screen 404 page with inlined artwork, translated copy and a back-home button.
    triggers: [página não encontrada, 404, not found, rota inexistente, página 404]
    notFor:
      - when: an empty list or result area inside a page
        use: ngx-decaf-empty-state
---

# not found

## Example

```html
<ngx-decaf-not-found appName="My App" homeRoute="/dashboard" />
```

## Common mistakes

- Render it on a `**` wildcard route; it is a full-screen page, not an inline block.
- The 404 artwork is inlined on purpose; do not extract it to an asset file.
- `currentYear` is captured once at construction and is not reactive.
- The back button always navigates with `Router.navigateByUrl(homeRoute())`; it never calls history back.

## Accessibility

**Built in:** The inline artwork carries `role="img"` with `aria-label="404"`; the back action is an `ngx-decaf-button`; heading, message and button text run through the translate pipe.

**You must provide:** `notFound.title`, `notFound.message` and `notFound.back` catalog keys in both languages, a meaningful `appName`, and the real `homeRoute`.

## API

<!-- api:start -->
### `ngx-decaf-not-found`

Class `DcfNotFoundComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `appName` | `string` | `''` | no |
| `homeRoute` | `string` | `'/'` | no |
| `theme` | `Partial<INotFoundTheme>` | — | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/utils/not-found/README.md).
