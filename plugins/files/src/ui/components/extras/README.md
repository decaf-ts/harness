# DcfHarnessFilesExtrasComponent

`ngx-decaf-harness-files-extras` lists the optional extras of the Files plugin under the
Files settings form, in a card of its own: the settings page draws the card and its title. It reads the list and follows the install job through
`WORKSPACE_FILES_EXTRAS` (root default `DcfHarnessFilesExtrasService`).

## Behaviour

- Draws each extra of `FILES_EXTRAS` with what it opens, its size, host, licence and
  state: absent, installing (step and progress), installed, damaged, or failed with the
  server reason.
- Each extra is a `ngx-decaf-harness-settings-item`: name, description, size, host and licence on the left;
  state, the Install/Remove button under it, progress and failures on the right.
- Nothing is downloaded before the user asks. Install starts one job; Cancel stops it;
  Remove deletes an installed extra; a damaged or failed extra offers Install again.
- A 404 of `GET /files/extras` means the files plugin is off and the list says so.

## Proof

`extras.component.spec.ts` covers the list, install progress and cancel,
remove, the damaged state and the plugin-off notice.
