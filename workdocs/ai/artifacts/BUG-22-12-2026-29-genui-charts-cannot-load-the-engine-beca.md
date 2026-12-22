---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-21
---

# GenUI charts fail to render: nothing fills the plugin asset folder

Found on 2026-12-21 while reviewing BUG-22-12-2026-18. Older than that change: the engine was already fetched from the
server before it.

## Symptom

With the default settings every `echart` block shows "Chart could not be rendered".

`GET /genui/assets/echarts.js` answers 404. `genui.assets.directory` defaults to `dist/assets` inside `plugins/gen-ui`
(`plugins/gen-ui/src/shared/config.ts`), and no build or script in this repository creates that folder.

## Proof

Booted `node bin/harness.cjs web` with the mock provider and requested the asset: 404. With
`GENUI__ASSETS__DIRECTORY` pointing at a folder holding a copy of `echarts.min.js` named `echarts.js`, the same request
answered 200 and the chart was drawn.

The other engines of `GenuiAssetLoaderService` (Mermaid, Three.js, MapLibre) use the same route; they were not tried.

## Suggested fix

Copy the engine files into `plugins/gen-ui/dist/assets` in the plugin build (and add `dist` to the package `files`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
