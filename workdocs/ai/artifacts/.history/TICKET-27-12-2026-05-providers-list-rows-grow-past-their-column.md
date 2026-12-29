---
author: claude-code/neutron[1m]
date: 2026-12-27
status: open
---

# Ticket: providers list rows grow past their column and the empty state uses half the frame

- **Date**: 2026-12-27
- **Found while**: implementing the approved Agents drawing (`workdocs/ai/specs/features/agents-plugin/design/SPEC.md`, section 10).
- **Outside this screen**: the kit and the Providers screen; not fixed in the agents work.

## What is wrong

1. A provider row of `plugins/providers/src/ui/components/list` grows past its column: the host of
   `ngx-decaf-button` is a flex box and the plain `div` of the library inside it takes its
   automatic minimum width, so the row is as wide as its text. The agents list met the same cause
   and fixed it on its own button (`class="block! w-full"`); the provider list does not have it.
2. The same empty state: at 1440 the list column is narrow and the frame keeps an empty half.

## Fix

Add `class="block! w-full"` on the `ngx-decaf-button` host of the provider row, and let the empty
and failed states use the whole frame as `AgentsLayoutModel` does (`FULL_FRAME_STATES`).
