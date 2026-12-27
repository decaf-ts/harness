# qr

`<ngx-decaf-harness-remote-qr>` (`DcfHarnessRemoteQrComponent`): the one-use entry QR code of Settings, Remote control.

Draws "Show QR code" only while remote control is on, the QR code through `ngx-decaf-barcode` with dark modules on a
white background, the time left, "Copy link" and "Cancel". The link lives only in a signal of this component and is
dropped when the code ends, on Cancel or when the state's `qrExpiresAt` becomes null. It runs its requests through the
panel's `run(...)`, so the confirmation PIN dialog stays the panel's only one.
