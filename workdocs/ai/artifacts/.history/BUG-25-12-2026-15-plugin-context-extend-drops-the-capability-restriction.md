---
generated_at: 2026-12-25T02:22:54Z
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "wontfix"
---

# BUG: a context made with extend() is not limited by the capabilities of the plugin

- Status: open. Severity suggested by the reviewer: high. Found in the review of BUG-24-12-2026-15; not caused by it.

## Symptom

A plugin that declares only the capability `services` is refused `registerLlmProvider`, `registerController` and `registerCommand` when it
calls them directly. Through `ctx.extend({})` it reaches the real functions, and `llmCore`. Reproduced on a real server:
`registerController(null)` ran; the other two failed only on the invalid argument.

## Cause

`src/backend/server/bootstrap.ts`, `extend()` in `createBaseContext`: it returns a context without the restriction. `isolate()` is
built in the same way (read, not reproduced).

## Suggested fix

Apply the same restriction to what `extend()` and `isolate()` return. Test both with a manifest that has one capability.

## Decision of the owner

2026-12-25: the reference has no such restriction, so it stays as it is.
