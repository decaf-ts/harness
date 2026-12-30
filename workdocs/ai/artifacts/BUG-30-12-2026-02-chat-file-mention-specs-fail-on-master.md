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

## Not known

Cause, and whether opening a file mention is broken in the running app.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
