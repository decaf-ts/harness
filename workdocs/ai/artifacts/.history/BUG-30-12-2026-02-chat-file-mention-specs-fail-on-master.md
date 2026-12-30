---
author: claude/sonnet-5-6
session: d5729872-ec63-431a-96a7-84c6245b8968
date: 2026-12-30
---

# Bug: four chat file mention specs fail on master

## Symptom

`npm run test:frontend` fails 4 tests in `plugins/chat/src/ui`: `services/at-file.controller.spec.ts` (colours known mentions
and opens a file on a click), `components/chat/chat.component.spec.ts` (queued mention drawn as a link),
`components/reference-text/reference-text.component.spec.ts` (two tests: open a file mention, show a quoted path). The
reference-text failures say the open spy was not called with the path.

## Evidence

Run alone on `master` at `7f137e78b`, before the navigation performance merge: 4 failed, 125 passed.

## Cause

`ff5c98e07` ("open workspace file links from messages at their line") added an optional `target` to
`DcfHarnessComposerInsertService.openFile` (`plugins/core/src/ui/workspace/composer-insert.service.ts`) and made it
call `this.fileOpener?.(path, target)`. With no target the opener received `(path, undefined)`, so the four specs'
`expect(open).toHaveBeenCalledWith('README.md')` failed on the extra argument. Opening a mention was not broken in
the app: the path reached the opener; only the call shape changed.

## Fix

`openFile` now calls `this.fileOpener?.(path)` when no target is given and `this.fileOpener?.(path, target)` when one
is. The four specs pass unchanged; no assertion was altered.

## Resolution

- `plugins/core/src/ui/workspace/composer-insert.service.ts`: `openFile` passes only `path` without a target.
- Proofs: the four specs pass, the chat spec set (50 files, 869 tests with `plugins/files/.../chat.service.spec.ts`)
  passes, both `tsc` programs clean, eslint clean on the touched file, structure tests (124 tests) pass.

STATUS: DONE

## Review

Verdict: APPROVED

- Scope: `git diff master..HEAD` is commit `76459578b` — one code file (`plugins/core/src/ui/workspace/composer-insert.service.ts`) and this file moved from `workdocs/ai/artifacts/` to `.history/`. Working tree clean.
- Root cause: agreed. `ff5c98e07` changed `openFile` to always forward `target` (`this.fileOpener?.(path, target)`), so plain opens reached the registered opener as `(path, undefined)`. The fix restores `this.fileOpener?.(path)` when `target === undefined` and keeps `(path, target)` otherwise. The service, not the specs, was the wrong side: no `*.spec.ts` was touched, no assertion removed or weakened.
- Callers verified: `reference-text.component.ts:148`, `at-file.controller.ts:281`, `message.component.ts:543` (with and without line numbers) and the opener registered in `plugins/files/src/ui/services/chat.service.ts:37` all work with and without `target`.
- Gates rerun: chat spec set -> 49 files, 864 tests passed; `plugins/files/src/ui/services/chat.service.spec.ts` + `plugins/core/src/ui/mentions/utils.spec.ts` -> 2 files, 33 tests passed; `npx tsc -p tsconfig.json --noEmit` clean; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` clean; eslint on the touched file clean; `npx vitest run tests/unit/structure` -> 604 passed, 4 failed, identical to the pre-existing failures (chat-split C35, terminal-plugin-structure 2, ui-skill 1).
- Documentation: the JSDoc of `openFile` already states the new call contract; no fix needed.
- Sensitive data: none in the diff or in this file.
- Token report: not available.
