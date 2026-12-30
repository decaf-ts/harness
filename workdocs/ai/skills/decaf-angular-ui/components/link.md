---
components:
  - selector: ngx-decaf-link
    intent: Accessible link with text, bare and button modes, disabled state and safe target/rel handling.
    triggers: [link, hiperlink, âncora, anchor, link de texto]
    notFor:
      - when: a clickable action that does not navigate
        use: ngx-decaf-button
      - when: an item inside a dropdown menu
        use: ngx-decaf-dropdown-item
---

# link

## Example

```html
<ngx-decaf-link href="/docs" target="_blank" color="primary" size="medium">Docs</ngx-decaf-link>
<ngx-decaf-link [disabled]="true" href="/docs">Disabled</ngx-decaf-link>
```

## Common mistakes

- `target="_blank"` adds `noopener noreferrer` to `rel` without duplicating caller tokens.
- A disabled link drops `href`, sets `aria-disabled="true"` and `tabindex="-1"`, and prevents navigation.
- In `button` mode, `medium` and `none` sizes map to the button's `default` size.
- `theme` overrides touch only the given slot/key; nested `color`/`size` maps merge one level deep.

## Accessibility

**Built in:** Renders a native `<a>` (or `ngx-decaf-button` anchor in button mode), exposes `aria-disabled` and removes tab focus when disabled, and includes the focus ring in `linkTheme.base`.

**You must provide:** Meaningful link text, a valid destination in `href`, and any extra `rel` tokens your policy needs.

## API

<!-- api:start -->
### `ngx-decaf-link`

Class `DcfLinkComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `color` | `LinkColor` | `'primary'` | no |
| `disabled` | `boolean` | `false` | no |
| `href` | `string \| undefined` | `undefined` | no |
| `mode` | `LinkMode` | `'text'` | no |
| `rel` | `string \| undefined` | `undefined` | no |
| `size` | `TextSize` | `'none'` | no |
| `target` | `string \| undefined` | `undefined` | no |
| `theme` | `Partial<ILinkTheme>` | — | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/link/README.md).
