# panel

`<ngx-decaf-harness-voice-panel>` (`DcfHarnessVoicePanelComponent`): the desktop panel opened
from the tray, and the page of `/desktop/panel` (no menu, no header). It is 320 by 420 and
opens near the top right of the main monitor.

## Behaviour

- Reads `GET /voice/settings` (stored `VoiceSettings`) and `GET /plugins` (the voice plugin
  switch). With the plugin off the voice row shows only the switch and asks no microphone.
- The switch turns the voice plugin on and off (`POST /plugins/voice/enable|disable`).
- While the plugin is on it shows the engine in use, or the reason of `fallback`, and the
  microphone list (labels obtained after a short permission probe).
- Every control saves through `PUT /voice/settings`: the microphone, display
  (`floating`/`docked`), opacity and always-on-top save at once, the shortcut on its Save
  button. A refused save shows the message and puts the control back at the stored value.
- "Show"/"Hide" call the shell command `orb_show`; the choice lasts until the next start of
  the app. A taken global key shows its sentence from `voice_state`.
- Row "Voice capture" (`open=voice`) and "Settings" (`open=settings`) open their row; the
  panel reads `panel_ready` and listens to `panel-open` from the shell.
- It hides on `Escape` (`panel_close`) and the shell hides it 300 ms after it loses focus.
  A microphone list opened in the page does not blur the window.
- The footer button calls `panel_close`.
