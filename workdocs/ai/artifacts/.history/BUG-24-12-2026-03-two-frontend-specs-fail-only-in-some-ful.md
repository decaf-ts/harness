---
generated_at: 2026-12-24T06:55:00Z
author: claude/sonnet-5.6
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Two frontend specs fail only in some full-suite runs

## What happens

`npm run test:frontend` (whole suite) is not stable for two files:

1. `src/frontend/src/app/pages/settings/plugin-settings.registry.spec.ts`, "settings menu > keeps each plugin section in
   its place": received 14 or more section names where 12 are expected. Seen once, at commit `e43b9275`.
2. `plugins/providers/src/ui/components/tabs/tabs.component.spec.ts`: unhandled errors `No Component registered under
   ngx-decaf-harness-providers-list` and `... -providers-pane` while its tests pass. Seen once, at commit `4aed822f`.

Neither came back in a second run at `4aed822f`, and the `tabs` spec run alone raises no error.

## Suspected cause (not confirmed)

State shared between spec files of one Vitest worker (section registry, decaf component registry), and a renderer that
draws after its test ended.

## Reproduce

Run `npm run test:frontend` a few times; which file fails depends on how the specs fall on the workers.
