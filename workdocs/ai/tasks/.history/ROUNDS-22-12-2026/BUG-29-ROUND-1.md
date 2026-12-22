# BUG-29 fix round 1

## Finding

`plugins/gen-ui/scripts/build-assets.mjs:2` carried `/* global process */`, which both ESLint
configs reject: `'process' is already defined as a built-in global variable` (`no-redeclare`)
when running `./node_modules/.bin/eslint plugins/gen-ui/scripts` from the repository root and
`../../node_modules/.bin/eslint scripts` from `plugins/gen-ui`.

## Fix

Replaced the global comment with an explicit `import process from "node:process";` (no config
changed, no other file touched). Commit `10c47a29` `DECAF-895 fix(gen-ui): import process in the
asset build script` also corrects the ESLint line of the BUG-22-12-2026-29 `REPORT.md`.

## Proofs (verbatim)

ESLint from the repository root and from the plugin:

```
cd /home/demerson/development/pdm/harness && ./node_modules/.bin/eslint plugins/gen-ui/scripts
root_eslint_exit=0
cd plugins/gen-ui && ../../node_modules/.bin/eslint scripts
plugin_eslint_exit=0
```

`tests/unit/plugins/gen-ui/engine-assets-build.test.ts` at the head:

```
PASS tests/unit/plugins/gen-ui/engine-assets-build.test.ts
  genui engine asset build
    ✓ publishes dist and copies the engine assets in every build script (3 ms)
    ✓ copies installed engines under the loader's route names and skips missing ones (29 ms)
Test Suites: 1 passed, 1 total
Tests:       2 passed, 2 total
```

Plugin build on a scratch copy (`mktemp -d` under
`/tmp/claude-1000/s/495706334736/scratchpad`, root `node_modules` linked with `ln -sfn`,
`npm --prefix plugins/gen-ui run build`):

```
INFO [2026-12-22T03:44:16.220Z] Command - Scripts built successfully.
genui assets: copied echarts.js into <scratch>/plugins/gen-ui/dist/assets; skipped mermaid.js (mermaid not installed), three.js (three not installed), maplibre.js (maplibre-gl not installed)
build_exit=0
cmp dist/assets/echarts.js node_modules/echarts/dist/echarts.min.js -> IDENTICAL
```

Live route probe (scratch plugin at the fix head, mock LLM, RAM persistence, own
`HARNESS__HOME`, port 4739):

```
echarts.js 200 text/javascript; charset=utf-8  /* * Licensed to the Apache Software Fo
mermaid.js 404 null
three.js 404 null
maplibre.js 404 null
```

Scratch copy deleted with `node_modules/.bin/rimraf`; server closed after the probe.

## Flagged decisions

None: the fix is the minimal reversible change (explicit node built-in import) and matches the
finding.

STATUS: DONE
