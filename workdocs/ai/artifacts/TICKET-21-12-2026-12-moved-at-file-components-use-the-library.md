---
author: claude/opus-5.5
session: skt-planner (subagent of 2f58d598-8f5d-43b1-a4b3-463d809b5934)
date: 2026-12-21
---

# TICKET: the moved `ngx-decaf-at-file-*` components still import `@decaf-ts/for-angular/agent`

## Found while

Planning `workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui`
(whole `files` entry moved into `src/ui/files`), 2026-12-21, base `643417f`.

## What is missing

`AGENTS.md` says harness components import agent pieces through `@harness/agent`, never the stale
library entry `@decaf-ts/for-angular/agent`. The four moved components keep the library import
(`AgentTranslateFallbackPipe`; the composer also wraps the library `DcfChatComposerComponent`)
because a plain switch changes behaviour: `src/ui/agent/components/chat-composer/chat-composer.component.ts:75-88`
names its outputs `send`, `stop`, `valueChange`, `slashQuery`, `atQuery`, `atNavigate`, `atPick`,
`atDismiss`, while `src/ui/files/components/at-file-composer/at-file-composer.component.html` binds
`sendEvent`, `stopEvent`, `slashQueryEvent`, `atQueryEvent`, `atNavigateEvent`, `atPickEvent`,
`atDismissEvent` (and inputs such as `[enabled]`, `[files]`, `[indexed]` belong to the inner
picker/dock).

## Blocked by its absence

The library `agent` entry stays bundled (166 sources at base) and must outlive the owner's cleanup
of the library while these components exist; two `ngx-decaf-chat-composer` implementations exist.

## Suggested start

Point the four imports at `@harness/agent`, rename the composer template's event bindings to the
`src/ui/agent` output names, and prove it with the composer spec once `src/ui` specs run
(`TICKET-20-12-2026-04`). Or delete the four components if the owner decides the app keeps only
`ngx-decaf-harness-at-file-picker`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
