---
components:
  - selector: ngx-decaf-container
    intent: Width-constrained, padded content container with optional flex alignment and fullscreen height.
    triggers: [contêiner, container, área de conteúdo, wrapper de página, caixa centralizada]
    notFor:
      - when: a bordered card surface
        use: ngx-decaf-card
      - when: a framed section around a decorated layout
        use: ngx-decaf-section
---

# container

## Example

```html
<ngx-decaf-container size="large" verticalPadding="small" position="center">
  <p>Content</p>
</ngx-decaf-container>
```

## Common mistakes

- `size="expand"` is the default (no max-width); sizes without a dedicated modifier keep the default 1200px.
- Without `flex` (default `true`) or a Tailwind `flex` through `className`, the container is `display: flow-root` and does not flex its children.
- `position` only styles positions with a `dcf-flex-*` utility; others resolve to an inert class.
- Never `@use` the full theme variables in the component stylesheet: it would override consumer palette tokens due to `ViewEncapsulation.None`.

## Accessibility

**Built in:** Renders a single plain `<div>`; no roles, labels or focus management are added.

**You must provide:** Semantic landmarks and headings inside the container, and horizontal alignment that still reads in DOM order.

## API

<!-- api:start -->
### `ngx-decaf-container`

Class `DcfContainerComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `flex` | `boolean` | `true` | no |
| `fullscreen` | `boolean` | `false` | no |
| `position` | `FlexPosition` | `'center'` | no |
| `size` | `ContainerSizes` | `ElementSizes.expand` | no |
| `theme` | `Partial<IContainerTheme>` | — | no |
| `verticalPadding` | `boolean \| ContainerSizes` | `ElementSizes.small` | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/container/README.md).
