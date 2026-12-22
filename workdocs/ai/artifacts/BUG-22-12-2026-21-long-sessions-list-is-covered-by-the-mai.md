---
author: claude/opus-5.6
session: not available
date: 2026-12-21
---

# A long sessions list in the workspace sidebar is covered by the main navigation

## Found while

Re-review of `TICKET-21-12-2026-13` (fix round 1, scratch copy of commit `a05d118`), 2026-12-21. Not caused by that
task: it also happens with ordinary sessions only, and the task did not change the sidebar layout.

## Symptom

1. Use a workspace with 20 ordinary sessions, window 1440 x 900.
2. Press "Show 15 more sessions".

20 rows are rendered and only 11 can be clicked (`document.elementFromPoint` at the centre of each row). The others are
below `nav[aria-label="Main navigation"]` (`dcf-menu-nav`), which takes the click, and the list does not scroll.

Forks make it easier to reach, because they do not count toward the 5-row limit: with 5 top-level rows and 6 forks the
"Show 3 more sessions" button is already covered at 900 px of height. At 1080 px it is not.

## Cause (observed, not confirmed by a fix)

The sidebar host is limited to 500 px while its content is 551 px, with `overflow: visible`, so the content runs under
the navigation. The inner list container has `overflow-y: auto`, but its height is not limited (517 of 517 px), so it
never scrolls.

## Suggested start

Limit the height of the list container inside `app-workspace-sidebar-host` (`min-h-0` along the flex chain), so that its
own scroll works. Check with 20 sessions at 900 px of height, with the mouse and with Tab.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
