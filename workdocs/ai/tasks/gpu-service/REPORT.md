# GPU driver service in core

## Done

- `src/backend/core/gpu/`: `GpuDriverService` (`harness-gpu-driver`, `ctx.gpu`), `detect.ts`, `types.ts`.
  Card detection, CUDA/Vulkan order, pack install with load check and fallback, state and progress,
  missing system libraries. It holds no consumer name.
- Host: `ctx.gpu` in the context type, bootstrap (side-effect import, `configure`, reserved key) and
  the capability map (`services`, as `installer`). Without the map entry a plugin that reads
  `ctx.gpu` fails to activate; the integration tests caught it.
- Voice: `VoiceGpuService` now only declares its packs, load check, switch, `sizeBytes` and health
  row. Routes, view, texts, plan ids and folders are unchanged.
- Updated `PARITY.md`, `src/backend/core/AGENTS.md`, `plugins/voice/AGENTS.md`.

## Decision to check

`VoiceGpuService` stays as a thin consumer (the `/voice/gpu` routes need a holder, and harness
services use `@service`). The implementation is the core one only. Removing the class is possible if
the owner wants no voice class at all.

## Verification

- Voice unit: 85/85. Voice integration (after `npm run build` and the voice build): 9/9.
- `tests/unit/{plugins,structure,core/externals,core/gpu}`: 1349 passed, 1 failed, 4 skipped, and one
  suite that did not run. Both problems look environmental and touch nothing changed here (not
  checked on the parent commit): `with-ai-dependency-edge` (vendored package absent) and
  `plugin-ui-exports` (`@decaf-ts/harness-genui/ui` does not resolve).
- `tsc --noEmit` (root, frontend app, voice) and ESLint on the changed code: clean.
- Not run: voice frontend specs (no UI file changed), a real card, `pkexec` or download.
- JSDoc follows the neighbouring core files; the `@mermaid`/`@example` blocks of the global
  documentation prompts were not added.

## Review fix

An `enable()` still detecting the card when the consumer was disposed wrote the row and started a
download. `dispose()` now sets a flag that `enable()` checks after `card()`; one unit test.
`core/gpu` and `core/externals` unit, `tests/unit/structure`, voice unit, voice integration (after
`npm run build`), root `tsc --noEmit` and ESLint on the changed files were run again.

## Tokens

- Implementer: not available.
