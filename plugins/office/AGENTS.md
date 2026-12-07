# AGENTS.md — `harness/plugins/office`

Standalone decaf harness plugin that contributes three model-facing Office
document tools backed by a sandboxed external engine. This package is
**backend-only**; it has no panel, page, controller, or client surface.

Ported from upstream DeepSeek Harness `packages/document/office-kit`,
`packages/document/tool-document` and `packages/skill/skill-office`
(AR-03 / plan 5.3). The upstream `libreoffice-kit` native bindings are replaced
by a pluggable sandbox runner so the plugin can be tested with deterministic
fixtures and deployed against any OS-confined `soffice`-style engine.

## Identity and activation

`package.json` declares the v2 manifest:

```json
{ "decaf": { "plugin": {
  "apiVersion": 2,
  "id": "office",
  "capabilities": ["tools", "services"],
  "entry": "./lib/esm/index.js"
} } }
```

Activation is allowlist-only through `PluginLoaderService`; this package edits
no shared registry. When the package is not installed or not allowlisted the
loader never imports it, so **no office tool exists and boot is unaffected**.
The loader scans the entry for the exported `officeBundle` (`name: "office"`).

Registration performs no engine probe. An allowlisted plugin always loads even
when no office engine or OS sandbox is installed; the first tool call then
fails as a structured `unavailable` result.

## Module map

| Path | Responsibility |
|:--|:--|
| `src/shared/contracts.ts` | Data-only request/result/tool/context contracts. |
| `src/shared/formats.ts` | Extension→family mapping, accepted conversion outputs, argument validation. |
| `src/shared/errors.ts` | `OfficeError` hierarchy with a stable `reason`; never a raw `Error`. |
| `src/shared/config.ts` | `OfficeEnvironment` (`office.*` env slice) and defaults. |
| `src/backend/services/OfficeWorkspace.ts` | Bounded workspace reads with lexical + realpath containment; a symlink escape fails `sandbox-denied`. |
| `src/backend/services/OfficeOutputStore.ts` | Contained per-owner output directory, atomic writes, retention and byte budget. |
| `src/backend/services/OfficeSandbox.ts` | Default `ProcessOfficeSandboxRunner`; scratch dir, bounded process, optional OS confinement via `@decaf-ts/integrations`. |
| `src/backend/services/OfficeKitService.ts` | `@service("harness-office-kit")`: admission queue, content cache, input/output/image budgets. |
| `src/backend/tools/*.tool.ts` | `office_render`, `office_convert`, `office_recalculate`. |
| `src/backend/bundle.ts` | `officeBundle`: store + service + tool registration, fully reversible via `ctx.effect`. |

## Tools (names are the contract)

| Tool | Arguments | Output |
|:--|:--|:--|
| `office_render` | `input` (required), `pages`, `sheet`, `range`, `dpi`, `renderer` | `OfficeRenderValue`: `path`, `pageCount`, `dpi`, `renderer`, `missingFonts`, `images[{index,file,bytes,width,height,page?,sheet?,range?}]` |
| `office_convert` | `input`, `format` (required), `sheet` (CSV only) | `OfficeFileValue`: `operation:"convert"`, `path`, `file`, `format`, `bytes`, `pageCount?`, `missingFonts` |
| `office_recalculate` | `input`, `format` (`xlsx`/`ods`) | `OfficeFileValue`: `operation:"recalculate"`, same fields |

`format` enums: conversion `pdf, docx, odt, txt, xlsx, ods, csv, pptx, odp`;
recalculation `xlsx, ods`. Input families: Word (`doc/docx/odt`), Excel
(`xls/xlsx/ods`), PowerPoint (`ppt/pptx/odp`); render also accepts `pdf`.

Every tool returns JSON content. Success is `{"ok":true,"value":…}`; a
classified failure is `{"ok":false,"error":{"name","code","reason","message"}}`
with `isError:true` on the tool output. Reasons: `unavailable`, `busy`,
`input-too-large`, `output-too-large`, `invalid-document`, `unsupported-format`,
`invalid-request`, `invalid-output`, `timeout`, `cancelled`, `source-changed`,
`sandbox-denied`, `failed`.

## Configuration (`office.*`)

`OfficeEnvironment` is an `Environment.accumulate` slice; nested env vars such as
`OFFICE__SANDBOX__REQUIRE_CONFINEMENT=false` override the defaults.

- `office.enabled` (true)
- `office.sandbox.{enabled,requireConfinement,executable,scratchDirectory,timeoutMs,graceMs,maxProcessOutputBytes,maxConcurrent,maxQueued}`
- `office.limits.{maxInputBytes,maxOutputBytes,maxImages,maxImagePixels,maxImageDimension,maxImageBytes,defaultDpi,cacheEntries,cacheBytes,outputRetentionMs,maxOutputStoreBytes,outputDirectory}`

The output directory defaults to `<workspaceRoot>/.harness/office/outputs`.

## Testing contract

Tests live in `harness/tests/**` (the Tester's allowlist), never inside this
package's `src`. Build the plugin first:

```bash
npx tsc -p plugins/office/tsconfig.json --noEmit   # types
npm --prefix plugins/office run build              # emits lib/esm
```

- **Unit / sandbox fixtures**: inject a fake `OfficeSandboxRunner` into
  `new OfficeKitService().initialize({...})` and construct the tools directly
  with `{ kit, workspace, outputStore, maxInputBytes, defaultDpi }`. The runner
  receives `{ operation, extension, bytes, format?, pages?, sheet?, range?,
  dpi?, renderer?, signal? }` and returns one of `kind:"pdf"`, `kind:"file"`,
  or `kind:"images"`. This exercises render/convert/recalc without a native
  engine.
- **Integration / absence**: boot from `lib/esm` with `enabledPlugins: []` and
  assert no `office_*` tool is registered. With the plugin allowlisted, load it
  via `pluginDirs: [join(process.cwd(), "plugins/office")]` and
  `enabledPlugins: ["@decaf-ts/harness-office"]`, then assert the three tools
  are registered and fully unwound on disable.

Fixture inputs live in `tests/fixtures/` (`sample.docx`, `sample.xlsx`,
`sample.pptx`, `sample.pdf`); see `tests/fixtures/README.md`.

## Conventions

- Decaf services, `logCtx`, and the `BaseError` hierarchy; no `console.*`.
- Every registration is pushed through `ctx.effect` for reverse unwind.
- No shared registry edits in this sub-phase; phase gate 5.10 batches wiring.
