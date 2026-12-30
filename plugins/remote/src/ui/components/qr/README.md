# qr

`<ngx-decaf-harness-remote-qr>` (`DcfHarnessRemoteQrComponent`): the Connection card of Settings, Remote control.

Drawn only while remote control is on: the address (with Copy for the temporary one, input `quick`), "Show QR code", the
square QR code through `ngx-decaf-barcode` on its own white quiet zone, rounded like the cards of the kit and fluid
inside its centred container, the time left and, centred under it, "Copy link" and "Hide". The link lives only in a
signal of this component and is dropped when the code ends, on Hide or when the state's `qrExpiresAt` becomes null;
leaving the page ends the shown code on the server. It runs its requests through the input `run`, so the PIN question
(a confirmation PIN, or the entry PIN when the server asks it) stays the page's only one. Output `changed`: read the
state again.
