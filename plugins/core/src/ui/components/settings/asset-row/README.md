# asset-row

`HarnessBrandingAssetRowComponent` (`ngx-decaf-harness-branding-asset-row`): the control of one logo or
favicon row; the settings item draws its label and description.

- Draws `ngx-decaf-file-input` (JSON base64 data URLs), the current preview (`ngx-decaf-image` at
  `/branding/<target>?v=<version>`) and a remove button while the version is greater than 0.
- Uploads and removes through `HarnessPreferencesService` (`@harness/ui`); server errors (400/413) show
  in the row.
- **Gotcha:** the picker takes its size limit from `BRANDING_MAX_BYTES`, the cap of the server (512 KB
  logo, 256 KB favicon). Its `accept` stays a loose `image/*`: the server checks the exact media types. The
  library field refuses a file without a message, so the row shows the description as the error.

Spec: `asset-row.component.spec.ts`.
