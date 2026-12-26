---
author: claude/claude-opus-5-6
session: 3a7787cc-01bb-482d-b3ba-b94beb7844ca
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# A number field saves 0 when it is cleared in a settings form

## Context

Found on 2026-12-22 while moving the terminal plugin to the `@panel` registration and to the approved settings model
(`DECAF-895`), checking `/settings/terminal` in the browser. It is older than that work: a build made before the first
edit does the same.

## Symptom

1. Open `/settings/terminal`, clear "Question timeout (ms)" and press Update.
2. The page sends `PUT /terminal/settings {"questionTimeoutMs":0}`. The form shows no error.

The value 0 is legal there and turns the timer off, so the save succeeds and nobody is told. The approval timeout is the
same kind of field (it was not cleared in the test). In "Font size" the server refuses the 0 (`fontSize must be an integer
between 10 and 20`), a text about a value the person never typed.

`@required()` on the field does not stop it. After the field is cleared its control holds `""` and is not invalid.

## Cause

Read in the installed library code; not confirmed with a test.

- `parseToNumber` (`node_modules/@decaf-ts/ui-decorators/lib/esm/ui/utils.js:80`) returns `Number(value)`, and
  `Number("")` is 0.
- `NgxFormService.getFormData` uses it to build the submitted values
  (`node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs:4297`).
- `ValidatorFactory.getFieldValue` (same file, line 3463) uses a local copy of it (line 3395), so the validators would
  receive 0 too, which would explain why the required one accepts the field.

So `terminalSettingsFromValues` (`plugins/terminal/src/ui/transport/terminal-pty.client.ts:76`), which skips `""`, already
receives 0. Every number field drawn by the library form is likely affected; only the terminal section was tried.

## Where to start

In the library, not here: a blank text in `parseToNumber` should give `undefined`, in `@decaf-ts/ui-decorators` and in the
copy of `@decaf-ts/for-angular`. Then the required validator should refuse the field and an optional one should send
nothing. Cover: blank, spaces, `"0"` and `0`. After the libraries are updated here, repeat the steps above, and check a
number field of another section.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
