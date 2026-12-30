# acceleration

`<ngx-decaf-harness-voice-acceleration>` (`DcfHarnessVoiceAccelerationComponent`): a card of Settings, Voice.
No inputs: what it shows comes from the services of the section.

The graphics card: name, size of the driver and the kit toggle (`ngx-decaf-checkbox`, switcher) whose state follows the server.
The card is only for Whisper: Parakeet always runs on the processor. Drawn only when the machine has a card; without
one the host is hidden and takes no space. Turning it off only disables acceleration and keeps the downloaded driver;
a separate Remove button (shown while a pack is installed, with the usual confirmation) deletes it from the disk.
Turning it on again uses an installed pack with no download.

Spec: `./acceleration.component.spec.ts` and `../../layout/VoiceLayoutModel.spec.ts`.
