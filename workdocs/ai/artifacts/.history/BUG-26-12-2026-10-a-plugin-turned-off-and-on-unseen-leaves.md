---
author: claude/neutron
session: df1bb430-f56d-4ffb-9680-2d646f4854f8
date: 2026-12-26
---

# A plugin turned off and on again without the page noticing leaves the item dead

Severity: medium. Found on 2026-12-26 by the review of connections step 1 (note 3 of
`workdocs/ai/specs/features/connections/REVIEW.md`). Not fixed there; it belongs to the updates entry.

## Symptom

A page that follows an item of a plugin (for example a Git workspace or a watched folder) stops receiving its
updates when the plugin is turned off and on again so fast that the page never sees it off (another tab, or the
agent updating it). By SSE the item comes back only when the page is hidden and seen again; by WebSocket only when
the page is loaded again.

## Reproduce

1. Open a page that follows an item of a plugin over the updates entry (SSE or WebSocket).
2. From another tab or the agent, disable and enable the plugin before the page's notices see it off.
3. Make a change that the item should tell (a shell commit, a file write).
4. The page is not told. Hiding and showing the page recovers it by SSE; by WebSocket a reload does.
   The reviewer's probe P7 shows `toldAfterOffOn: false` for both types (`toldAfterHideShow` true by SSE).

## Root cause

In the server, disabling the plugin removes its update source and ends its items (`UpdateSourceService.register`'s
disposer forgets the item from every page), and enabling it registers a new source. The page still sends the same
topic list, so decaf's subscription sync sees no change and sends no new subscribe; the item is never opened again
for that page until the page subscribes again (a new SSE connection after hide and show) or reloads the page (the
WebSocket sends its whole list again on a new connection). The old Git stream of before behaved the same, and files
does too.

## Suggested fix

When a source is removed, keep each page that followed its items known to the subscriptions (or drop its topics
from the page's list), so that the next observation or the next plugin load tells the page again; or let the page
see the change of the plugin status and subscribe again. Test both types: plugin off and on without the page
seeing it off, then a change that must be told.
