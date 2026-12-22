---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The production client build fails on its size budget

Found on 2026-12-21 while checking that `axe-core` stays out of the bundle. `axe-core` is not the cause: it is
imported only by specs, and the development bundle does not contain it.

`cd src/frontend && npx ng build --configuration production` exits 1:

```
bundle initial exceeded maximum budget. Budget 5.00 MB was not met by 847.97 kB with a total of 5.85 MB.
```

The commit that crossed the limit was not searched. Start with the initial chunks, and lazy-load what the first screen
does not need before raising the budget in `src/frontend/angular.json`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
