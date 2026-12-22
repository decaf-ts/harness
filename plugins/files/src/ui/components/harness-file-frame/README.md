# DcfHarnessFileFrameComponent

`ngx-decaf-harness-file-frame` shows a Word, PowerPoint, spreadsheet or PDF document
inside an iframe with `sandbox="allow-scripts"` alone. Word, PowerPoint, sheets and the
rich PDF viewer need the matching extra of the Files plugin; the parent component loads
the extra code files (`files`) and the document bytes (`data`) and passes them in.

## Contract

- The frame is created only when the code files and the bytes are there (`data` is `null`
  until read), one for each document. Its page (`documentFrameHtml`) holds no document data.
- Every frame page has a value of its own. `ready` must repeat it and is answered once with
  one `init` message (code files, bytes, file name, translated labels). A second `ready`, a
  wrong value or a second `load` of the frame removes it and shows the failure.
- Messages are accepted only when `event.source` is that frame's `contentWindow`.
- The page's content policy (`documentFrameCsp`) allows no network, form or base. A link
  in a document does nothing by itself: its address is shown, with a control that opens
  `http` and `https` addresses.
- A failure message or 30 s without `done` shows the reason and a Download button
  (`downloadEvent`).
- For PDF the toolbar changes the zoom from 25% to 400%, fits to width, and asks the host
  for the viewer of the browser (`browserViewerEvent`).

## Gotchas (do not regress)

- The `iframe` is created in code, with `srcdoc` set before it enters the page. One written
  in the template can load an empty page first, and the second load counts as a failure.
- A frame is never reused for another document; zoom and fit are the only later messages.

## Proof

`harness-file-frame.component.spec.ts` covers the sandbox token, the handshake, messages
of a foreign frame, the failure and the timeout, a second load or `ready`, the link bar and
the PDF controls. `helpers/document-frame.spec.ts` runs the frame script.
