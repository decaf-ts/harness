---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: global input size override in the harness stylesheet

## Found while

Owner request in a team-mode session (skt-teams planner run), 2026-12-20, at base `3bc3ed0`, branch
`task/genui-2f58d598`.

## What is missing

The library text inputs (`ngx-decaf-input input`) and the library select trigger
(`ion-select.dcf-select`, the `ionicTrigger` class of the library select theme) render at the library
default size. The owner wants them overridden app-wide to a 36px (2.25rem) control with 0.875rem input
text. Nothing in `src/frontend/src/global.scss` sets these today.

Requested CSS (the owner's, selectors and values kept as given):

```css
ngx-decaf-input input {
  height: 2.25rem; /* 36px */
  font-size: 0.875rem;
}

ion-select.dcf-select {
  min-height: 2.25rem;
  --padding-top: 0.375rem;
  --padding-bottom: 0.375rem;
}
```

## Blocked by its absence

Form screens (settings, crud forms) keep the larger library control size.

## Suggested start

Append the block to `src/frontend/src/global.scss` (the consumer app's global stylesheet, registered
in `src/frontend/angular.json` `styles`, outside any `@layer`) with a comment saying it overrides the
global size of the inputs. Verify the computed `height` and `font-size` in a browser before and after.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
