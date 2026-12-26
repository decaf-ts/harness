# DcfHarnessChatContextMeterComponent

`DcfHarnessChatContextMeterComponent` (`ngx-decaf-harness-chat-context-meter`) draws the chat
context-window occupancy ring with a two-line tooltip.

## Inputs

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `used` | `number` | `0` | Tokens currently used in the session context. |
| `window` | `number` | `0` | Model context window in tokens; `<= 0` renders nothing. |
| `color` | `string` | — | Ring colour below the warning band; default `--dcf-harness-color-brand-primary` (`#9c67d2`). |
| `theme` | `Partial<IChatContextMeterTheme>` | — | Theme override merged with `mergeTheme`. |

## Behaviour

- Occupancy is `clamp(used / window, 0, 1)`; the arc is `occupancy * 100%` of
  the circle with an 8% minimum sliver for any positive reading.
- The ring exposes `role="progressbar"`, `aria-valuenow` (rounded percent) and
  `aria-valuetext` ("<used> / <window> tokens (<n>%)" with K/M compact units).
- Colour bands: below 0.7 the brand-primary token or the `color` input, from 0.7 warning, from 0.9 danger.
- Hover or focus shows the library tooltip (`ngx-decaf-tooltip`), above the ring: "Context window" and the
  compact token line, hidden from assistive technology, which reads them on the ring.
