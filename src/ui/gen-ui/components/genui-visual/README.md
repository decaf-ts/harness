# GenuiVisualComponent (`ngx-decaf-genui-visual`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The freeform `visual` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
A `visual` node carries a self-contained HTML fragment (`html`, optional `title`) that may run
local interaction. It is the only node that renders model-authored markup, and it does so **only**
inside an isolated browsing context: the fragment is composed into a nested `srcdoc` document
(`buildVisualDocument`) and mounted through an iframe with `sandbox="allow-scripts"` — no
`allow-same-origin`, `allow-forms` or `allow-popups`. The host DOM is never touched by the
fragment. The component takes its Tailwind class slots from `genuiVisualTheme` (`theme.ts`), implements
`IDecafComponent`, carries `@Dynamic()` and follows the media service's dark palette; its
stylesheet keeps only the host geometry and compiles the entry's `_genui-palette.scss` dark mixin.

## Consumer API

```html
<ngx-decaf-genui-visual
  [html]="node.html"            <!-- unknown; default '' -->
  [title]="node.title ?? null"  <!-- string | null; default null -->
/>
```

| Member            | Default                | Contract                                                                                                                        |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `html`            | `''`                   | Input `unknown`; the model fragment. Blank, non-string or over `GENUI_LIMITS.maxCode` renders the rejection and never executes. |
| `title`           | `null`                 | Input; heading rendered as `figcaption` and as the iframe accessible name; falls back to the localized `visual.label`.          |
| `height`          | `null`                 | Public signal; child-reported height clamped to `MAX_VISUAL_FRAME_HEIGHT`. Resets when `html` changes.                          |
| `error`           | `null`                 | Public signal; latest child-reported error sliced to `MAX_VISUAL_ERROR_LENGTH`. Resets when `html` changes.                     |
| `limit`           | `GENUI_LIMITS.maxCode` | Public constant used by the rejection message.                                                                                  |
| `renderable`      | Computed               | Whether `html` is a non-blank string within the limit.                                                                          |
| `frameTitle`      | Computed               | Title or the localized fallback.                                                                                                |
| `document`        | Computed               | The escaped, fully sandboxed `srcdoc` document.                                                                                 |
| `t(key, params?)` | -                      | Localizes a gen-ui chrome key.                                                                                                  |
| `sendTheme()`     | -                      | Posts the bounded host theme tokens to the child; no-ops without a view/frame.                                                  |
| `uid`             | Generated              | `IDecafComponent` instance id.                                                                                                  |
| `className`       | `''`                   | Caller classes appended to the root slot.                                                                                       |
| `elementClass`    | Computed               | Root slot plus caller classes.                                                                                                  |
| `locale`          | `''`                   | Shared `IDecafComponent` locale model.                                                                                          |
| `refreshing`      | `false`                | Shared `IDecafComponent` refresh model.                                                                                         |
| `enableDarkMode`  | `true`                 | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.                                               |

## Sandbox, CSP and bridge contract (do not weaken)

- **CSP:** `default-src 'none'` with inline script/style only, `img`/`font`/`media` restricted to
  `data:`, `connect-src 'none'`, and `object-src`, `base-uri`, `form-action` (`navigate-to` where
  supported) all `'none'`.
- **Bridge:** the outer relay forwards only `ready`, `height` and `error` from the child to the
  host and only `theme` from the host to the child.
- **Validation:** a report is accepted only when `event.source` is the frame's `contentWindow`,
  `event.origin` is the opaque `"null"` origin and `data.bridge` is `GENUI_VISUAL_BRIDGE`.
  Heights must be finite and non-negative before the clamp; errors are sliced.
- **Invalid input** (blank, whitespace, non-string, over-limit) renders the localized
  `visual.invalid` rejection with no iframe, so it is never executed.
- **Listener lifecycle:** `ngOnInit` registers the `message` listener on `document.defaultView`;
  `ngOnDestroy` removes it and disconnects the theme `MutationObserver`.

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-visual` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-visual` + `data-slot="root"` | Figure root, joined with `className`.      |
| `title`           | `data-slot="title"`   | Optional `figcaption`.                                        |
| `frame`           | `data-slot="frame"`   | The sandboxed iframe.                                         |
| `error`           | `data-slot="error"`   | Child-reported error alert host (`ngx-decaf-alert`, `danger`, permanent, unanimated).  |
| -                 | `data-slot="invalid"` | Structured rejection alert host (`ngx-decaf-alert`, `warning`, permanent, unanimated). |

## Gotchas

- **Keep the root hook and `data-slot` attributes stable.** Consumers, the wiring spec and the
  stories select on `dcf-genui-visual` and the `data-slot` values.
- **The alert surfaces are library components.** Both alerts render through `ngx-decaf-alert`;
  their icon, border, palette and `role="alert"` belong to the alert theme. The error alert host
  carries the `mt-2` spacing slot; do not restyle the alert surface from this component.
- **Colors live as palette utilities in `theme.ts`.** Every colour utility comes from palette
  tokens with its `dark:` pair; the stylesheet keeps only host geometry and compiles
  `_genui-palette.scss` for the dark token vocabulary. A literal hex is a palette violation.
- **The dark palette comes from the media service.** The `IDecafComponent` effect toggles
  `dcf-palette-dark`, which activates the utilities' `dark:` variants and the stylesheet's palette
  mixin.
- **The clamped child height is behavior, not styling.** It is applied through `[ngStyle]` on the
  iframe; do not move it into a class.
- **Security review of the sandbox/bridge is a merge gate.** Do not relax the sandbox flags, the
  CSP, the source/origin checks or the input bounds without an explicit decision.

## Spec

```bash
npm run test:fast -- --include='**/genui-visual*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-visual.component.spec.ts` proves the input bounds and localized rejection, the script-only
sandbox, the title/fallback, every bridge rule (source, opaque origin, bridge id, height clamp,
error slice), the five theme slots, the `IDecafComponent` surface and the dark palette reaction.
`genui-palette.spec.ts` proves this component's compiled stylesheet defines all 12 dark
`--decaf-*` tokens under `.dcf-palette-dark` and none outside it.
