# qr

`<ngx-decaf-harness-remote-qr>` (`DcfHarnessRemoteQrComponent`): the Connection card of Settings, Remote control.

Drawn only while remote control is on: the address (with Copy for the temporary one, input `quick`), "Show QR code", the
QR code through `ngx-decaf-barcode` with dark modules on a white background, the time left, "Copy link" and "Cancel". The
link lives only in a signal of this component and is dropped when the code ends, on Cancel or when the state's
`qrExpiresAt` becomes null. It runs its requests through the input `run`, so the confirmation PIN question stays the
page's only one. Output `changed`: read the state again.
