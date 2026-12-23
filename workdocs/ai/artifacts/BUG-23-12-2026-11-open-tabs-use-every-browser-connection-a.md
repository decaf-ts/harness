---
author: claude-code/claude-opus-5-6
session: 06a19732-d24c-43c8-a0a0-a80c299df5b8
date: 2026-12-23
---

# With a few tabs open, the browser has no connection left and workspaces never load

## Symptom

The home page or a workspace stays loading for ever. The server answers the same requests at once from outside the
browser (`GET /workspaces`, 200 in about 3 ms).

## Evidence

- Chrome allows 6 connections per host over HTTP/1.1. `ss -tnpi` showed 6 from Chrome to the API with nothing sent for
  more than 150 s: they were streams, since the server closes an idle connection after 6 s.
- Every tab opens two streams at start, on any page: `/catalog/stream`
  (`src/frontend/src/app/plugins/plugin-activity.provider.ts`) and `/terminal/live/:client`
  (`plugins/terminal/src/ui/panel/terminal-panel.service.ts`). The workspace page opens a second `/catalog/stream`
  (`src/frontend/src/app/transport/harness-agent-command.transport.ts`).
- Seen later the same day: two Chrome processes, each with 5 connections held and one left for every other request.

Not proven: that closing the other tabs makes a stuck page load. Commit `a4b8a8be` (2026-12-22) started both services at
boot. `npm start` opens one more Chrome tab at every run, unless `HARNESS__OPEN_BROWSER=false`.

## Suggested fix

Share `/catalog/stream` and `/terminal/live` between the tabs, with one tab that reads and relays, as the git plugin
does (`plugins/git/src/ui/transport/shared-events.ts`), and use one catalogue stream inside a tab. The terminal stream
belongs to a page, so it can instead open only when the page shows a terminal.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes
it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
