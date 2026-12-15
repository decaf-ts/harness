# @decaf-ts/harness-office

Sandboxed Office document tools for the decaf harness: render Word, Excel,
PowerPoint and OpenDocument pages as images, convert documents between formats,
and recalculate workbook formulas — without modifying the workspace.

This is a standalone harness plugin (`decaf.plugin` v2, id `office`) and
a `plugins/*` npm workspace. It is absent-safe: when it is not installed or not
allowlisted the harness registers no office tool and boot is unchanged.

## Enable

Build the plugin, then allowlist it at boot. The default `source` loading mode
auto-discovers the built package under `plugins/office` in place:

```bash
# from harness/
npm run build
npm --prefix plugins/office run build

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-office node bin/harness.cjs web
```

`PLUGINS__MODE=npm` loads npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md).

## Tools

| Tool | Purpose |
|:--|:--|
| `office_render` | Render pages, slides or worksheet areas as PNG images saved in the office output store. |
| `office_convert` | Convert a document to `pdf`, `docx`, `odt`, `txt`, `xlsx`, `ods`, `csv`, `pptx` or `odp`. |
| `office_recalculate` | Recalculate every formula of an `xls`/`xlsx`/`ods` workbook and save it. |

The source is read through a bounded, containment-checked reader; only bytes
cross into the sandbox runner. A path that escapes the workspace (including
through a symlink) fails as a structured `sandbox-denied` result. Engine work
runs in a private scratch directory through the `@decaf-ts/integrations` managed
process seam, optionally confined by the OS sandbox.

## Build and test

```bash
npx tsc -p plugins/office/tsconfig.json --noEmit
npm --prefix plugins/office run build
```

Exit tests live in the harness `tests/**` tree. See `AGENTS.md` for the tool
contract, the injectable `OfficeSandboxRunner` fixture interface, and every
`office.*` environment setting.

## License

This plugin is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

Ported from DeepSeek Harness `packages/document/{office-kit,tool-document}` and
`packages/skill/skill-office`; those upstream sources remain under their own
MPL-2.0 terms.
