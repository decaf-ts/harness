---
author: claude-code/opus-5.6
session: reviewer of BUG-22-12-2026-01
date: 2026-12-22
---

# BUG: the plugin switch shows the old status after leaving and returning during a toggle

## Found while

Reviewing `BUG-22-12-2026-01-plugin-toggle-in-settings-discards-unsav.md`. Not caused by it: the
versions before that fix and before `BUG-21-12-2026-16` show the same result.

## Symptom

In `/settings/files`, switch the plugin off, open another section and return before the request
ends. The request succeeds and the server has the plugin disabled, but the switch stays on, with no
message. It is right again only after the section is opened once more.

## Evidence

Real API and browser on 2026-12-22, with the `disable` request held for 4 s. State 5 s after
returning, the same at `bbc8a3b^`, `bbc8a3b`, `15ee7e8` and `a77a848`:

- switch: checked
- `GET /plugins`: `files` has `enabled: false`

Likely cause, read from the code: leaving clears the `plugin` property, so the effect in the
constructor of `MainComponent`
(`src/frontend/src/app/components/main/main.component.ts`) bumps `toggleSeq` and
`applyPluginEnabled` drops the result. The returned section had read the status before the toggle
landed.

## Expected

When the toggle ends and the same plugin is on screen again, its switch shows the resulting status.
Another section is left alone.

## Suggested fix

After the request, when the published `plugin` has the same `name`, publish the refreshed status and
write the `enabled` field. Add a spec: toggle pending, leave, return, toggle resolves.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
