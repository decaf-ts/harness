---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Server stays alive on SIGTERM while an event stream is open

Found on the browser walk of the git plugin.

**Symptom.** With a browser connected, `kill <pid>` of `bin/harness.cjs web` closes the listener but the process stays alive with the stream connection established. The client never sees the stream end, so it does not connect to the new server. After `kill -9` of the old process it reconnected.

**Start here.** The shutdown path of the server: end the SSE responses before waiting for connections.

Resolved 2026-12-22: `close()` ends every event stream first and drops what is left after 5 s (`src/server/shutdown.ts`); the Nest signal hooks, which killed the process during the plugin unwinds, are gone.
