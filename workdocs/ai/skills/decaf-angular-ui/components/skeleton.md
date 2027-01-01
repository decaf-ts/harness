---
components:
  - selector: ngx-decaf-skeleton
    intent: Animated loading placeholder shapes shown while content is loading or refreshing.
    triggers: [esqueleto de carregamento, skeleton, placeholder de carregamento, loading placeholder, loading skeleton]
    notFor:
      - when: a compact spinning progress indicator is enough
        use: ngx-decaf-spinner
      - when: the full content area is busy with no placeholder shape
        use: ngx-decaf-loading
---

# skeleton

## Example

```html
<ngx-decaf-skeleton />
<ngx-decaf-skeleton [lines]="3" />
<ngx-decaf-skeleton shape="circle" [width]="48" [height]="48" />
<ngx-decaf-skeleton shape="rect" width="100%" height="120px" [animated]="false" />
```

## Common mistakes

- `lines` only applies to the `text` shape; `rect` and `circle` always render a single shape.
- `width` and `height` accept a CSS length (`'60%'`) or a pixel number (`48`); an unknown `shape` falls back to `text`.
- Use `animated="false"` when the surrounding UI already communicates loading motion or for reduced-motion snapshots.

## Accessibility

**Built in:** the wrapper is a `role="status"` live region with `aria-busy="true"` and an `sr-only` announcement (the `label` input or the translated `component.skeleton.loading` catalog value); every visual shape is `aria-hidden="true"`.
**You must provide:** a `label` when the default loading text is not specific enough; hide the skeleton with `aria-hidden="true"` when a parent status region already announces the loading state.

## API

<!-- api:start -->
### `ngx-decaf-skeleton`

Class `DcfSkeletonComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `animated` | `boolean` | `true` | no |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `height` | `string \| number \| undefined` | `undefined` | no |
| `label` | `string \| undefined` | — | no |
| `lines` | `number` | `1` | no |
| `shape` | `SkeletonShape` | `'text'` | no |
| `theme` | `Partial<ISkeletonTheme>` | — | no |
| `width` | `string \| number \| undefined` | `undefined` | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/skeleton/README.md).
