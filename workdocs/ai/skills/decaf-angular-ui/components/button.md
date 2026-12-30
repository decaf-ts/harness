---
components:
  - selector: ngx-decaf-button
    intent: Semantic action control that renders a native button or anchor with the library button styles.
    triggers: [botão de ação, botão com ícone, action button, submit button]
    notFor:
      - when: a text hyperlink to a page or URL is needed
        use: ngx-decaf-link
      - when: the row lives inside a menu or dropdown
        use: ngx-decaf-dropdown-item
      - when: a standalone decorative or status icon is needed
        use: ngx-decaf-icon
---

# button

## Example

```html
<ngx-decaf-button color="primary" fill="solid" size="default" (clickEvent)="save()">Salvar</ngx-decaf-button>

<ngx-decaf-button shape="round" fill="clear" [ariaLabel]="'Remover'">
  <ngx-decaf-icon name="trash" aria-hidden="true" />
</ngx-decaf-button>
```

## Common mistakes

- An icon-only button needs `[ariaLabel]`; a plain `attr.aria-label` on the host dies before reaching the inner native control.
- `href` switches the render to an anchor; `type` is ignored there and `target="_blank"` adds `noopener noreferrer`.
- `disabled` blocks `clickEvent` on both branches; on anchors it drops `href` and sets `aria-disabled` plus `tabindex="-1"`.
- The native button `type` is normalized to `button` or `submit`.
- No size or shape guarantees the 44px enhanced target: the height follows `--dcf-control-height` (36px, 42px on coarse pointers), `size="small"` is lower still, and `shape="round"` is a `--dcf-control-height` square. Raise the token where 44px is required.

## Accessibility

**Built in:** native `<button>`/`<a>`; `ariaLabel` alias (also `aria-label`) translated; `ariaDescribedBy`, `ariaControls`, `ariaHasPopup`, `ariaPressed`, `ariaExpanded` forwarded to the native control; disabled semantics (`aria-disabled`, removed tab stop on anchors); focus ring with a forced-colors Highlight outline.
**You must provide:** an accessible name (text, `label`, or `ariaLabel`), toggle state via `ariaPressed`/`ariaExpanded` when applicable, and a translated label.

## API

<!-- api:start -->
### `ngx-decaf-button`

Class `DcfButtonComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `aria-expanded` | `boolean \| undefined` | `undefined` | no |
| `aria-haspopup` | `ButtonHasPopup \| undefined` | `undefined` | no |
| `aria-label` | `string \| undefined` | `undefined` | no |
| `ariaControls` | `string \| undefined` | `undefined` | no |
| `ariaDescribedBy` | `string \| undefined` | `undefined` | no |
| `ariaExpanded` | `boolean \| undefined` | `undefined` | no |
| `ariaHasPopup` | `ButtonHasPopup \| undefined` | `undefined` | no |
| `ariaLabel` | `string \| undefined` | `undefined` | no |
| `ariaPressed` | `boolean \| 'true' \| 'false' \| 'mixed' \| undefined` | `undefined` | no |
| `autofocus` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `color` | `ElementColor` | `'primary'` | no |
| `disabled` | `boolean` | `false` | no |
| `download` | `string \| boolean \| undefined` | `undefined` | no |
| `endIcon` | `string \| undefined` | `undefined` | no |
| `expand` | `ButtonExpand` | `'default'` | no |
| `fill` | `ElementFill` | `'solid'` | no |
| `flex` | `ButtonFlex` | `'none'` | no |
| `form` | `string \| undefined` | `undefined` | no |
| `href` | `string \| undefined` | `undefined` | no |
| `label` | `string \| undefined` | `undefined` | no |
| `rel` | `string \| undefined` | `undefined` | no |
| `shape` | `ElementShape` | `''` | no |
| `size` | `ButtonSize` | `'default'` | no |
| `startIcon` | `string \| undefined` | `undefined` | no |
| `strong` | `boolean` | `false` | no |
| `tabIndex` | `number \| undefined` | `undefined` | no |
| `target` | `ButtonTarget \| undefined` | `undefined` | no |
| `theme` | `Partial<IButtonTheme>` | — | no |
| `type` | `ButtonType` | `'button'` | no |
| `unstyled` | `boolean` | `false` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `Event` |
| `disabledChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/button/README.md).
