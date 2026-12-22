# BUG-22-12-2026-29-genui-charts-cannot-load-the-engine-beca

**Base commit:** `0dc8f3f5^` (`0dc8f3f5` test, `404ecb8d` fix, plus this report/evidence commit)

## Playbook: bug-fix

## Root cause

`GenuiEnvironment.genui.assets.directory` defaults to `dist/assets` inside the plugin package
(`plugins/gen-ui/src/shared/config.ts:93`) and the bundle resolves it against
`ctx.plugin.directory` (`plugins/gen-ui/src/backend/bundle.ts:141-145`). `GET /genui/assets/:file`
(`plugins/gen-ui/src/backend/http/GenuiController.ts:81`) serves flat `.js` names from that folder,
and the client loader requests `echarts.js`, `mermaid.js`, `three.js` and `maplibre.js`
(`src/ui/gen-ui/genui-asset-loader.service.ts`). No step in the plugin build created
`plugins/gen-ui/dist/assets` nor copied any engine there, so every engine request answered 404 and
the chart block showed "Chart could not be rendered".

Only `echarts` (6.1.0, `node_modules/echarts/dist/echarts.min.js`) is installed in this repository;
`mermaid`, `three` and `maplibre-gl` are absent from every `node_modules` tree here. Their routes
keep answering 404 and the loader keeps its existing clear error
(`Failed to load GenUI asset '<file>'`).

Reproduced live before the fix with the repo `lib/esm` server and the repo plugin (mock LLM,
RAM persistence, own `HARNESS__HOME`, port 4729): all four engines 404
(`evidence/before-probe.txt`).

## Decision

Keep the fix inside `plugins/gen-ui`: a build step `scripts/build-assets.mjs` that resolves each
engine package installed in the repository and copies its distribution bundle into
`dist/assets` under the route names the loader requests; the package `files` gains `dist` so a
packed plugin ships the folder, and `build` / `build:prod` chain the step after
`build-scripts`. An absent engine package (or a missing distribution file) is skipped with a
printed note and produces no file, so the route 404 and the loader's message stay unchanged.
No change in `src/server` or `src/core`, no dependency installed.

## Files to change

- `plugins/gen-ui/scripts/build-assets.mjs` (new)
- `plugins/gen-ui/package.json` (`files` includes `dist`; `build` and `build:prod` run the copy)
- `plugins/gen-ui/README.md`, `plugins/gen-ui/AGENTS.md` (build step and missing-engine behaviour)
- `tests/unit/plugins/gen-ui/engine-assets-build.test.ts` (regression test)
- `workdocs/ai/tasks/BUG-22-12-2026-29-genui-charts-cannot-load-the-engine-beca/` (this report,
  `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `tests/unit/plugins/gen-ui/engine-assets-build.test.ts`
- asserts `files` contains `dist`, the config default is `dist/assets`, and both `build` and
  `build:prod` run `node scripts/build-assets.mjs`;
- runs the script into a temp directory and asserts every output file is one of the loader's
  route names (`echarts.js`, `mermaid.js`, `three.js`, `maplibre.js` read from the loader source),
  `echarts.js` is byte-identical to `node_modules/echarts/dist/echarts.min.js`, and each engine
  whose package is not installed produces no file.

Fails at `0dc8f3f5` (script missing, `files` lacks `dist`, build scripts do not call it), passes
at `404ecb8d`.

## Complexity

2/10: one new build script, package manifest and documentation lines, one jest test. No runtime
code path, API or contract changed; the asset route and loader untouched.

## Resolution

### Commits

- `0dc8f3f5` `DECAF-895 test(gen-ui): reproduce the missing GenUI engine asset build`
- `404ecb8d` `DECAF-895 fix(gen-ui): copy installed engine bundles into the plugin asset folder on build`
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

`plugins/gen-ui/scripts/build-assets.mjs` defines the engine table
(`echarts.js` ← `echarts/dist/echarts.min.js`, `mermaid.js` ← `mermaid/dist/mermaid.min.js`,
`three.js` ← `three/build/three.min.js`, `maplibre.js` ← `maplibre-gl/dist/maplibre-gl.js`),
resolves each `${pkg}/package.json` through `createRequire(pluginRoot/package.json)`, copies the
distribution file when present and prints copied/skipped. Default output is
`<plugin>/dist/assets` (matches the config default); the optional argument is the output folder.

`plugins/gen-ui/package.json`:

```json
  "files": [
    "lib",
    "skills",
    "dist"
  ],
...
    "build": "build-scripts --dev --buildMode build && node scripts/build-assets.mjs",
    "build:prod": "build-scripts --prod --buildMode build && node scripts/build-assets.mjs",
```

The script was first named `copy-assets.mjs`; the root `.gitignore` line `**/*copy*` ignores that
name, so the fix commit renamed it to `build-assets.mjs` and updated the manifest, docs and test.

### Proofs (verbatim)

Failing test at `0dc8f3f5`:

```
  ● genui engine asset build › publishes dist and copies the engine assets in every build script
    expect(received).toContain(expected) // indexOf
    Expected value: "dist"
    ...
  ● genui engine asset build › copies installed engines under the loader's route names and skips missing ones
    Error: Cannot find module '.../plugins/gen-ui/scripts/copy-assets.mjs'
Tests:       2 failed, 2 total
```

At the fix head (`404ecb8d`):

```
PASS tests/unit/plugins/gen-ui/engine-assets-build.test.ts
  genui engine asset build
    ✓ publishes dist and copies the engine assets in every build script
    ✓ copies installed engines under the loader's route names and skips missing ones
Test Suites: 1 passed, 1 total
Tests:       2 passed, 2 total
```

ESLint: the original fix carried `/* global process */`, which both the root and the plugin
ESLint configs reject (`no-redeclare`, `'process' is already defined as a built-in global
variable`); fix round 1 replaced it with `import process from "node:process"`. At the round-1 head
`./node_modules/.bin/eslint plugins/gen-ui/scripts` from the repository root and
`../../node_modules/.bin/eslint scripts` from `plugins/gen-ui` both exit 0.

Scratch build (`npm --prefix plugins/gen-ui run build` on a copy of the plugin at the fix head
with `node_modules` linked):

```
INFO ... BuildScripts.buildTs - Building harness-genui 0.3.0 module ...
INFO [..] Command - Scripts built successfully.
genui assets: copied echarts.js into <scratch>/plugins/gen-ui/dist/assets; skipped mermaid.js (mermaid not installed), three.js (three not installed), maplibre.js (maplibre-gl not installed)
```

`cmp dist/assets/echarts.js node_modules/echarts/dist/echarts.min.js` → identical (1.1M).

Live route before the fix (`evidence/before-probe.txt`, repo plugin, port 4729):

```
echarts.js 404 null
mermaid.js 404 null
three.js 404 null
maplibre.js 404 null
```

Live route after the fix (`evidence/after-probe.txt`, scratch plugin at the fix head, port 4729):

```
echarts.js 200 text/javascript; charset=utf-8  /* * Licensed to the Apache Software Foundation (ASF) under
mermaid.js 404 null
three.js 404 null
maplibre.js 404 null
```

### Evidence

`evidence/`: `before-probe.txt`, `after-probe.txt`, `probe.mjs` (boots `lib/esm` server with
`enabledPlugins: ["@decaf-ts/harness-genui"]`, mock LLM, RAM persistence, own `HARNESS__HOME`
and requests each engine route).

### Deviations and difficulties

- Only `echarts` can be served today: `mermaid`, `three` and `maplibre-gl` are not installed in
  this repository (checked in the root and workspace `node_modules`); no package was installed.
  Their routes still 404 and the loader's `Failed to load GenUI asset '<file>'` message is
  unchanged.
- The engine table paths for the uninstalled packages (`mermaid/dist/mermaid.min.js`,
  `three/build/three.min.js`, `maplibre-gl/dist/maplibre-gl.js`) could not be verified against an
  installed package; a wrong path degrades to the same skip plus a printed note when a package
  is later installed.
- Script name `build-assets.mjs` instead of `copy-assets.mjs` because the root `.gitignore`
  ignores `**/*copy*`.

DECISION FLAGGED FOR REVIEW: keeping the engine table in the plugin build script (three
unverified distribution paths for absent packages) vs copying only `echarts` now and adding the
others when installed — the table lets an installed engine get served with no code change, and an
absent/wrong file is skipped with a printed note and keeps today's 404/message; the alternative
would require a code change per engine later.

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
