### Description

`@decaf-ts/harness-office` is a standalone backend harness plugin that
contributes three model-facing tools:

- `office_render` renders document pages, slides or worksheet areas as PNG
  images saved in the plugin's private output store.
- `office_convert` converts Word, Excel, PowerPoint and OpenDocument files to
  another format and saves the result for the caller to copy into the
  workspace.
- `office_recalculate` recalculates every formula of an `xls`/`xlsx`/`ods`
  workbook and saves the refreshed workbook.

Ported from upstream DeepSeek Harness `packages/document/office-kit`,
`packages/document/tool-document` and `packages/skill/skill-office` (AR-03).
The native `libreoffice-kit` bindings are replaced by a pluggable sandbox runner
so the plugin can be exercised with deterministic fixtures and deployed against
any OS-confined `soffice`-style engine.

The plugin is absent-safe: when it is not installed or not allowlisted the
harness never imports it, so no office tool exists and boot has no extra error.
Registration performs no engine probe, so an allowlisted plugin loads even when
no engine is installed; the first call then fails as a structured
`unavailable` result.
