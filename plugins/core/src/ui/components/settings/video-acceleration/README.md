# video-acceleration

`DcfHarnessSettingsVideoAccelerationComponent` (`ngx-decaf-harness-settings-video-acceleration`): the control of the
desktop "Video acceleration" row; the settings item draws its label and description.

- Shows a switch bound to the `videoAcceleration` form control (`GeneralSettings`). Toggling opens the dialog (`ngx-decaf-dialog`)
  (`ngx-decaf-dialog`) explaining that the app restarts and that running work stops.
- Confirm saves `videoAcceleration` through `HarnessPreferencesService.saveGeneral` and invokes the desktop shell
  command `restart_app_at` with `location.pathname + location.search`, so the app comes back on the same page even
  when the server port changes. Cancel, the close button, Escape and the mask put the switch back and save nothing.
  While the save or the restart command runs, the close button, Escape and the mask are ignored and the modal stays
  open (`closeDisabled` of `ngx-decaf-dialog`).
- A failed save reverts the switch and shows the server text under it; a failed restart keeps the saved value and
  says so (`settings.desktop.videoAcceleration.restartFailed`).
- The row knows the field and the restart command, never how the shell carries the choice to WebKit. The desktop
  group of the General tab draws it only inside the packaged app (`isDesktopApplication`).

Spec: `video-acceleration.component.spec.ts`.
