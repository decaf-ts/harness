---
author: claude-code/neutron
session: a33a906a-947b-49de-a122-8b655165bde5
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: a package named like the manifest id of another package wins by name

- Status: open. Low severity. Found during the review of FIX 15 round 2 and left unchanged on purpose.

## Symptom

When an installed package's package name equals the manifest `id` of another installed
package, `PluginLoaderService.findEntry(key)` (`src/backend/plugins/PluginLoaderService.ts`,
around line 3423) returns the package named `key` from `this.installed.get(key)` before it
looks for manifest-id matches. Public entry points that accept a package name or a manifest
id therefore resolve the name match even when the caller passed the id of the other package,
and the shared-id ambiguity check (409) never runs for that key.

Example: package `chat` (manifest id `third-party-chat`) and package `another-chat` (manifest
id `chat`) are both installed. `setEnabled("chat", ...)` resolves package `chat`, not the
manifest-id match `another-chat`, and answers no 409.

## Suggested fix

Decide and document the precedence when a key is both an installed package name and another
installed package's manifest id, then apply it in `findEntry`; either refuse the ambiguous
key with 409 or keep the package name winning explicitly and name both packages in the error
or log. Add a unit test next to `tests/unit/plugins/plugin-toggle-id.test.ts`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
