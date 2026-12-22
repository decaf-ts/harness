---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# ngx-decaf-input loses a bound value when any router navigation starts

## Context

Found on 2026-12-21 in the live walk of `workdocs/ai/specs/features/harness-path-input`.

## Symptom

An `ngx-decaf-input` with `[value]` (no form group) goes blank when a navigation starts while it is on
screen. The first navigation of the application counts, so a field rendered at boot shows no prefilled
value. The parent keeps its value, so the binding does not write it again. A parent that listens to
`valueChange` receives `undefined` and loses the value too.

Reproduce: render `<ngx-decaf-input value="/projeto" />` in the root component of an app with
`provideRouter([])`; the input is empty after boot.

## Cause

`DcfBaseDirective` subscribes to the router and calls `this.value.set(undefined)` on
`NavigationStart` (`angular-lib/fesm2022/decaf-ts-for-angular.mjs`, near line 14834). It does not check
whether the component leaves the screen, nor whether the value is bound by a parent.

## Where to start

The fix belongs to the `@decaf-ts/for-angular` repository. Any harness field that survives a navigation
(a query-parameter change, a dialog in the shell) is affected. `DcfHarnessPathInputComponent.syncText()`
works around it and can go once the library is fixed.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
