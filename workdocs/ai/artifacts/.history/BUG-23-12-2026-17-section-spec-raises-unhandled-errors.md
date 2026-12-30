---
author: claude/claude-sonnet-5-6
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# The settings section spec ends with three unhandled errors

## Context

Seen on 2026-12-23 in the front-end run of the Hooks and Skills work (`DECAF-895`); the spec and its component were not
edited there.

## Symptom

`npm run test:frontend -- '../../../plugins/core/src/ui/components/settings/section/*.spec.ts'`: the test passes, then
Vitest reports three `[InternalError][500] No Component registered under span` and exits with errors.

## Cause (likely, not confirmed)

`section.component.spec.ts` declares its fields with `tag: "span"`, which the rendering engine does not know.

## Where to start

Register a small stub component in the spec, or give the fields a registered tag.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
