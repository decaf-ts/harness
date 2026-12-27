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
