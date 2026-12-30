# BUG-22-12-2026-49: a panel tab dropped on a document frame does not split

- Severity: low
- Area: right panel, drag and drop (`src/ui/harness/right-panel`)
- Status: resolved on 2026-12-22: while a tab is dragged no frame of the panel takes pointer events (component spec; browser: a tab dropped on a PDF frame and on the HTML preview splits).

## Observed

With a document open in its sandboxed frame (PDF, Word, slides, sheets), a tab of the right
panel dragged onto the body of the frame does not split the panel. Dropped a few pixels above
the frame it splits. Seen once per case in a browser, on 2026-12-22.

## Likely cause (not confirmed)

The frame is another document, so `dragover` and `drop` go to it and never reach the handlers
of the pane. The HTML preview frame would behave the same way (not tried).

## Likely fix

While a tab is dragged, take pointer events off the frames of the panel.
