---
author: claude/claude-code
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "fixed"
resolution_note: "e8ba3e3a, reviewed"
---
# Inline SVG block overflows the bottom of its card when `height` is set

**Symptom.** In the "Map and diagrams" session the "Dispatch windows" SVG block (height 220) draws a few pixels past the bottom edge of its card, below the figure box.

**Where.** `plugins/gen-ui/src/ui/components/svg/svg.component.ts:70-74` (`figureStyle`) sets both `max-height: 220px` on the figure and `--svg-max-height: 220px`; `plugins/gen-ui/src/ui/components/svg/svg.component.html:1-10` puts the `figcaption` title and the `data-slot="frame"` div inside that figure; `plugins/gen-ui/src/ui/components/svg/svg.component.scss:9-16` caps the injected `svg` at `max-height: var(--svg-max-height)`, which is the full `height` value.

**Cause.** The `height` input is applied twice at its full size: as the figure's `max-height` and as the drawing's `max-height`. The title (`figcaption`, `theme.title` line in `plugins/gen-ui/src/ui/components/svg/theme.ts` adding a line and bottom margin) sits above the frame inside the same figure and takes vertical space, but the drawing still gets the whole `height`; the figure has no `overflow` clipping and no space is reserved for the caption. Content height (`svg` 220px + title) exceeds the figure's `max-height: 220px`, so the drawing hangs past the card bottom by the caption height. The story data keeps `height: 220`, as the renderer supports; nothing in the drawing changes the cause.

**Check.** Render any `svg` Gen UI node with a `title` and `height` (for example the "Dispatch windows" block of the "Map and diagrams" session); the frame must end inside the figure/card, with the height shared between the caption and the drawing or the frame capped instead of only the figure.
