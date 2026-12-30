# asset-row

`HarnessBrandingAssetRowComponent` (`ngx-decaf-harness-branding-asset-row`): the control of one logo or
favicon row; the settings item draws its label and description.

- Draws only `ngx-decaf-file-input` (JSON base64 data URLs). The stored asset is read from
  `/branding/<target>?v=<version>` into the field as a data URL, so the library shows its preview in place
  of the field. Its Remove only brings the field back: nothing is deleted, and reloading shows the stored
  image again. Choosing a new file uploads it at once.
- Uploads through `HarnessPreferencesService` (`@decaf-ts/harness-core/ui/common`). An empty value is never sent. Server errors
  (400/413) show in the row and the field goes back to the stored image.
- **Gotcha:** the picker takes its size limit from `BRANDING_MAX_BYTES`, the cap of the server (512 KB
  logo, 256 KB favicon). Its `accept` stays a loose `image/*`: the server checks the exact media types. The
  library field words its own refusal of a too large or wrong file.

Spec: `asset-row.component.spec.ts`.
