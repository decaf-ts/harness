---
components:
  - selector: ngx-decaf-text
    intent: Inline text primitive with semantic color, size and case transform.
    triggers: [texto, text, tipografia, rótulo de texto, inline text]
    notFor:
      - when: a label linked to a form control
        use: ngx-decaf-label
      - when: a heading line inside a card
        use: ngx-decaf-card-title
---

# text

## Example

```html
<ngx-decaf-text color="success" size="medium" transform="uppercase">Active</ngx-decaf-text>
<ngx-decaf-text [content]="'Inline label'" />
```

## Common mistakes

- When `content` is non-empty it replaces projected content.
- `size="none"` (default) emits no size class and inherits the surrounding size.
- `color` keys come from the badge palette (`primary`, `success`, `error`, `warning`, `info`, `light`, `dark`).
- A `theme` override replaces only the keys given; nested `color` maps merge one level deep.

## Accessibility

**Built in:** Renders a single `<span>` with the optional `uid` as `id`, and follows the dark palette through `NgxMediaService` when `enableDarkMode` is true.

**You must provide:** Semantic text content, and a real heading/label element (`ngx-decaf-card-title`, `ngx-decaf-label`) when the text conveys structure or names a control.

## API

<!-- api:start -->
### `ngx-decaf-text`

Class `DcfTextComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `color` | `TextColor` | `'primary'` | no |
| `content` | `string \| undefined` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `''` | no |
| `refreshing` | `boolean` | `false` | no |
| `size` | `TextSize` | `'none'` | no |
| `theme` | `Partial<ITextTheme>` | — | no |
| `transform` | `TextTransform` | `'none'` | no |
| `uid` | `string` | `''` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/text/README.md).
