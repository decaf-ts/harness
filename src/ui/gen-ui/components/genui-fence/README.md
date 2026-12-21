# GenuiFenceComponent (`ngx-decaf-genui-fence`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The assistant-message renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
It splits a message's `text` through `splitGenuiFences` into plain text and GenUI segments, renders
inline specs through `GenuiBlockComponent`, and publishes `panel: true` specs once per session to
`GenuiPanelService` instead of rendering them inline. The component takes its Tailwind class slots from
`genuiFenceTheme` (`theme.ts`), implements `IDecafComponent`, carries `@Dynamic()` and follows the
media service's dark palette; its stylesheet keeps only the host geometry and compiles the entry's
`_genui-palette.scss` dark mixin.

## Consumer API

```html
<ngx-decaf-genui-fence
  [text]="message.content"      <!-- required string -->
  [context]="context"           <!-- GenuiRenderContext; default EMPTY_GENUI_CONTEXT -->
  (action)="onAction($event)"   <!-- GenuiActionRequest -->
  (openLink)="onLink($event)"   <!-- GenuiOpenLinkEvent -->
/>
```

| Member           | Default               | Contract                                                                          |
| ---------------- | --------------------- | --------------------------------------------------------------------------------- |
| `text`           | -                     | Required input; the assistant message containing zero or more `decaf-ui` fences.    |
| `context`        | `EMPTY_GENUI_CONTEXT` | Input; base block identity for the part. A single-fence part keeps it unchanged; each fence of a multi-fence part gets `specId` suffixed with its segment index, and the panel session uses `context.sessionId`. |
| `action`         | -                     | Output; re-emits every action fired by an inline block.                           |
| `openLink`       | -                     | Output; re-emits every validated link request from an inline block.               |
| `panelHint`      | Localized             | `block.panelFallback` text shown for a panel-routed fence.                        |
| `segments`       | Computed              | `splitGenuiFences(text())` result driving the template branches.                  |
| `genuiSegmentCount` | Computed           | Number of GenUI segments in the text part.                                        |
| `segmentContexts` | Computed             | Render context aligned with `segments`; multi-fence parts give each fence a distinct `specId`. |
| `uid`            | Generated             | `dcf-genui-fence-<random>` `IDecafComponent` instance id.                         |
| `className`      | `''`                  | Caller classes appended to the root slot.                                         |
| `elementClass`   | Computed              | Root slot plus caller classes, bound on the wrapper.                              |
| `locale`         | `''`                  | Shared `IDecafComponent` locale model.                                            |
| `refreshing`     | `false`               | Shared `IDecafComponent` refresh model.                                           |
| `enableDarkMode` | `true`                | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

## Splitting and panel contract (do not weaken)

- A plain text segment is trimmed before rendering; empty segments are skipped and a non-GenUI
  fence stays text.
- A `panel: true` spec is **published, never rendered inline**: it reaches
  `GenuiPanelService.publish(context.sessionId, spec)` exactly once per
  `${sessionId}:${append|replace}:${JSON.stringify(spec)}` fingerprint. The hint span shows
  `panelHint` in its place.
- An unresolved GenUI spec renders a `<pre>` holding the raw fence body instead of crashing.
- Any other resolved spec renders `<ngx-decaf-genui-block>` and both of its outputs are re-emitted
  upward.
- Each inline block receives its own context from `genuiSegmentContext` (`render-context.ts`): a
  part with a single GenUI fence keeps `blockId = part.id` and `specId = ${part.id}:inline`, while
  a part with several fences suffixes `specId` with the zero-based fence index so persisted state
  and relayed actions stay per block. The `panel: true` path still publishes by `context.sessionId`.
- The whole message is wrapped in one root `div` so `elementClass()` has a hook; the rendered text,
  segment order and branches are unchanged.

## Class hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-fence` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-fence` + `data-slot="root"` | Root wrapper with preserved whitespace, joined with `className`. |
| -                 | `data-slot="text"`    | Plain text segment.                                           |
| `panel`           | `data-slot="panel"`   | Panel-routed hint.                                            |
| `fallback`        | `data-slot="fallback"` | Unresolved-spec `<pre>`.                                     |

## Gotchas

- **Panel specs are published, never rendered inline.** Do not add a block for them; the panel dock
  owns that content.
- **The root keeps the only class hook.** All other structure is exposed through `data-slot`
  attributes; these selectors and their `data-slot` values are the contract.
- **Colors live as palette utilities in `theme.ts`.** Every colour utility comes from palette
  tokens with its `dark:` pair; the monospace family is the `font-mono` utility and the stylesheet
  keeps only host geometry plus `_genui-palette.scss`. A literal hex is a palette violation.
- **The dark palette comes from the media service.** The `IDecafComponent` effect toggles
  `dcf-palette-dark` on the host; the utility `dark:` variants follow it and the stylesheet mixin
  carries the dark `--decaf-*` vocabulary.
- **A non-GenUI fence stays text.** Only a `decaf-ui` fence is parsed; everything else is prose.

## Spec

```bash
npm run test:fast -- --include='**/genui-fence*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-fence.component.spec.ts` proves the seven splitting behaviors, the four theme slots through
the DOM, the `IDecafComponent` surface and uid default, the caller-class merge, the dark palette
reaction and the engine registration. `genui-palette.spec.ts` proves this component's compiled
stylesheet defines all 12 dark `--decaf-*` tokens under `.dcf-palette-dark` and none outside it.
