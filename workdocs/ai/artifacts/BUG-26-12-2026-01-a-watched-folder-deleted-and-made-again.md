---
author: claude/opus-5.6
session: 0ec9bf36
date: 2026-12-26
---

# BUG: a watched folder deleted and made again at once gets no more updates

Found on 2026-12-26 while reviewing the spec `live-connection-files` (commit `7ff8f453`). The defect is in code older than that delivery.

## Symptom and evidence

1. Observe the folder `src` of a workspace from one page and wait for the first update.
2. Delete `src` and make it again at once (`rm -rf src && mkdir src`).
3. Observe the same folder from a second page.
4. Create a file in `src` and wait 1 s.

Neither page is told. A third watch, opened directly on the source of the folder (`FolderUpdateSource.open`, which calls
`FileWatchService.openChanges`), is not told either:

```
PROBE P3b {"before":[3,1],"after":[3,1],"oldWay":0}
```

Required: each of the three is told once more.

Not tried: a longer pause between deleting and making the folder. The Files tab may then see the folder leave the list, stop observing it and
start again.

## Where to start

`plugins/files/src/backend/services/FileWatchService.ts`. The likely cause, by reading and not proven: `fs.watch` keeps following the deleted folder.
`onRawEvent` closes the watch only when the path is missing at the time of the check; here the folder is already back, so the old watch stays in
`watchers`, and `acquire` gives it to every new subscriber. Comparing the inode of the path with the one that was watched, and opening the watch
again when it differs, would cover both.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
