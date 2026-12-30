---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# apply_patch writes while fs_write is refused as read-only

Found on the browser walk of the git plugin, in one session of a test workspace with the default settings (composer showing "Accept edits").

**Symptom.** After approval, `fs_write` answered `[SANDBOX_DENIED][403] file access denied under read-only mode`. In the same session `apply_patch` with `*** Add File` created the file on disk.

**Not established.** Why the session was in read-only mode, and whether `apply_patch` skips the sandbox check or follows another policy.

**Start here.** `src/core/tools/builtin/patch.tool.ts` against the sandbox check of `fs.tool.ts`.

Resolved 2026-12-22: `apply_patch`, `str_replace` and `job_create` now take the sandbox decision (`src/core/tools/sandboxWrite.ts`); the read-only session is the server default, which the composer mode never reaches (`TICKET-20-12-2026-03`).
