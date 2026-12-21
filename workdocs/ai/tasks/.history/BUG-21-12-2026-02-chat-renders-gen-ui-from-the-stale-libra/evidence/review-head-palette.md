# REVIEWER — palette measurements at head (Run 2, two-block reply)

Measured in the browser with `getComputedStyle` on the first `ngx-decaf-genui-block`.

## Light palette (no `.dcf-palette-dark` element)

```
{"darkPaletteEls":0,
 "htmlClass":"has-dark-mode ion-ce plt-tablet plt-desktop md",
 "rootBg":"rgb(255, 255, 255)",
 "rootColor":"oklch(0.21 0.034 264.665)",
 "btn":{"bg":"rgb(37, 99, 235)","border":"0px solid rgb(255, 255, 255)","radius":"8px","w":67.671875,"h":34.90625},
 "rowHover":{"matched":true,"bg":"rgba(0, 0, 0, 0)","tdBg":"rgba(0, 0, 0, 0)"}}
```

Pointer moved over the first table data row (`tr:hover` matched, 1 row hovered).

## Dark palette (Theme → Dark; 31 `.dcf-palette-dark` elements, html class ends `dcf-palette-dark`)

```
{"darkPaletteEls":31,
 "htmlClass":"has-dark-mode ion-ce plt-tablet plt-desktop md dcf-palette-dark",
 "rootBg":"oklab(0.999994 0.0000455678 0.0000200868 / 0.03)",
 "rootColor":"rgb(255, 255, 255)",
 "btn":{"bg":"oklch(0.799606 0.100365 254.634)","border":"0px solid oklch(0.13 0.028 261.692)","radius":"8px","w":67.671875,"h":34.90625},
 "rowHover":{"matched":true,"bg":"rgba(0, 0, 0, 0)","tdBg":"rgba(0, 0, 0, 0)"}}
```

## Result

- Button fill/border/radius render from the `src/ui/gen-ui` Tailwind theme in both palettes
  (light `rgb(37, 99, 235)` / border 0 / radius 8px; dark `oklch(0.799606 0.100365 254.634)` /
  border 0 / radius 8px).
- Table-row hover background is transparent (`rgba(0, 0, 0, 0)`) in both palettes; the
  `src/ui/gen-ui` table theme has no hover rule (pre-existing, also reported in the base symptom;
  filed as `BUG-21-12-2026-09`, out of scope).

Screenshots (scratch, not committed): listed in `review-head-run2.md`.
