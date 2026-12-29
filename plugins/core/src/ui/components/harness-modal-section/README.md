# DcfHarnessModalSectionComponent (`ngx-decaf-harness-modal-section`)

Guide for LLM agents using this component.

## What it is

Content block for the body of `ngx-decaf-harness-modal` (`../harness-modal/README.md`). It wraps long
lines (paths, ids) and scrolls only vertically, so its content never widens the dialog. Exported from
`@decaf-ts/harness-core/ui/common`. It has no state and no colours of its own.

## Consumer API

```html
<ngx-decaf-harness-modal-section className="max-h-60">...</ngx-decaf-harness-modal-section>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `className` | input, `""` | Extra classes on the content block. |
| default slot | content | Any content. |
| `uid`, `locale`, `refreshing`, `enableDarkMode` | `IDecafComponent` | Standard surface; the host toggles the dark palette class from `NgxMediaService`. |

## Behaviour contracts (do not regress)

- The block carries `overflow-x-hidden`, `overflow-y-auto` and a wrap utility.
- It carries `data-modal-scroll`: when it scrolls and holds no control, the modal's focus trap counts
  it as a Tab stop.

## Gotchas

- It has no height limit of its own: the modal body scrolls first. Pass a `max-h-*` class to scroll
  one section alone.
- Wide content that must scroll sideways (a table, a code block) is cut. Put it directly in the modal
  body, or give it its own `overflow-x-auto` wrapper.

## Spec

`harness-modal-section.component.spec.ts`, run with
`npm run test:frontend -- '../../../plugins/core/src/ui/components/harness-modal*/**/*.spec.ts'`.

## When to use it

A content block for the body of `ngx-decaf-harness-modal`: it wraps long lines (paths, ids) and
scrolls only vertically, so its content never widens the dialog.

## Words

seção do modal, bloco do modal, conteúdo do diálogo, modal section, dialog body block

## Not for

- A page section: the library `ngx-decaf-section`.
- Wide content that must scroll sideways (a table, a code block): put it directly in the modal body or in its own `overflow-x-auto` wrapper.
- The dialog frame itself: `ngx-decaf-harness-modal`.

## Example

```html
<ngx-decaf-harness-modal [(open)]="open" title="Details">
  <ngx-decaf-harness-modal-section className="max-h-60">...</ngx-decaf-harness-modal-section>
</ngx-decaf-harness-modal>
```

## Common mistakes

- It has no height limit of its own: the modal body scrolls first; pass a `max-h-*` class to scroll this section alone.
- Content wider than the dialog is cut: give sideways-scrolling content its own wrapper.
- Do not add state to it: it has no state and no colours of its own.

## Accessibility

**Built in:** the block carries `data-modal-scroll`; when it scrolls and holds no control, the
modal focus trap counts it as a Tab stop. **You must provide:** focusable content inside it, or a
`max-h-*` and heading text that make the section easy to reach and read.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `""` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `""` | no |
| `refreshing` | `boolean` | `false` | no |
| `uid` | `string` | `'dcf-harness-modal-section-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
