---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# "Show browser window" opens no window until the agent has a browser

Found while verifying the browser lane of the parity work, 2026-12-22.

The menu item writes `headless`, which applies to the agent's browser only, and a panel view with no
agent browser used a separate browser that was always headless.

## Resolution (2026-12-22)

The panel shows the browser of its session from the start, so the item acts on what the panel shows.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
