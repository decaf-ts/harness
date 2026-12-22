---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Plugin catalog stream answers 404 on the path the client uses

Found on the browser walk of the git plugin.

**Symptom.** The client requests `GET /catalog/stream` and gets 404. A plugin enabled or disabled outside the page (API, another tab) is noticed only when the window gets focus again.

**Cause (by reading).** `catalog()` is declared only on `SseController` (`@Controller("sse")`, `src/server/controllers/events.controller.ts:83`), so it is served at `/sse/catalog/stream`. `RootSseController` repeats the events, interactions and approvals streams, not the catalog one.

**Start here.** Add the catalog stream to `RootSseController`.

Resolved 2026-12-22: `RootSseController` serves `catalog/stream` too (`tests/integration/server/root-catalog-stream.test.ts`).
