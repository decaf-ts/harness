---
author: claude-code/opus-5.6
session: reviewer of BUG-21-12-2026-16, round 2
date: 2026-12-22
---

# BUG: returning to a settings section loads it twice, and a late load replaces the form

## Found while

Reviewing `BUG-21-12-2026-16-settings-form-is-recreated-after-save.md`. Not caused by it: the version
before that task (`bbc8a3b^`), round 1 (`a77a848`) and round 2 (`aad027c`) give the same result.

## Symptom

Returning to a section sends two reads of its settings. Each one publishes a model when it ends, so
a late second read replaces the form that is already on screen with older values.

## Evidence

Real API and browser, 2026-12-22, `/settings/branding`: save a headline with the `PUT` held for 3 s,
open workflow and return, with the second `GET /settings` of the return read at once but answered
4.5 s late. The server stores the new headline, and the form ends with the old one. The next save of
that form would send the old value back (not run).

Likely cause, not confirmed: the page left behind stays mounted, so two `SettingsMenuComponent`
instances react to the navigation. `mainSeq` belongs to each instance and does not order the two.

## Expected

One load per navigation, or only the newest load publishes.

## Suggested fix

Keep the load sequence in the page store instead of the component, or let only the visible instance
load. Add a spec with two instances whose loads end in reverse order.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
