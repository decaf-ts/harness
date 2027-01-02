---
components:
  - selector: ngx-decaf-dialog-section
    intent: Content block for the body of ngx-decaf-dialog that wraps long lines and scrolls only vertically.
    triggers: [seção do diálogo, bloco do diálogo, dialog section, dialog body block, conteúdo do diálogo]
    notFor:
      - when: a page section is needed
        use: ngx-decaf-section
      - when: the dialog frame itself is needed
        use: ngx-decaf-dialog
      - when: wide content must scroll sideways (a table, a code block)
        use: ngx-decaf-dialog
---

# dialog section

## Example

```html
<ngx-decaf-dialog [(open)]="open" title="Details">
  <ngx-decaf-dialog-section className="max-h-60">...</ngx-decaf-dialog-section>
</ngx-decaf-dialog>
```

## Common mistakes

- It has no height limit of its own: the dialog body scrolls first. Pass a `max-h-*` class to scroll this section alone.
- Wide content that must scroll sideways (a table, a code block) is cut. Put it directly in the dialog body or give it its own `overflow-x-auto` wrapper.
- It has no colours of its own: its classes come from `theme.ts` and can be overridden through the `theme` input.

## Accessibility

**Built in:** the block carries `data-dialog-scroll`; when it scrolls and holds no control, the dialog focus trap counts it as a Tab stop.

**You must provide:** focusable content inside it, or a `max-h-*` and heading text that make the section easy to reach and read.

## API

<!-- api:start -->
### `ngx-decaf-dialog-section`

Class `DcfDialogSectionComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `''` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<IDialogSectionTheme>` | — | no |
| `uid` | `string` | `'dcf-dialog-section-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
