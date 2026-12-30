---
author: claude-code/claude-opus-5-6
date: 2026-12-28
---

# Ticket: what is worth adding to the browser plugin

The owner asked for this ticket so that a spec is written from it. Nothing here is started.
Found by comparing our `plugins/browser` with a reference application, by reading the code of both. Nothing was measured or run.

## Wanted, by value for a person who uses it each day

| # | What | What changes for the person | Where | Size |
| --- | --- | --- | --- | --- |
| 1 | The agent answers a dialog of the page (alert, confirm, prompt) | The work does not stop waiting for somebody at the panel | `src/backend/browser/operations`, `src/backend/tools/schemas.ts` | small |
| 2 | The agent takes a picture of the page, whole or cut | It sees layouts and canvases, not only marked elements | the same | medium |
| 3 | The agent waits for a condition (text, element, address, network quiet) | It goes on when the page is ready, with no fixed delay | `src/backend/browser/operations/wait.ts` | medium |
| 4 | Controlled downloads | The agent gets a file and says where it was saved | `src/backend/browser`, tools, settings | large |
| 5 | A tab of the browser of the person, lent on purpose | Sites where they are signed in work with no new sign-in | a local bridge and an extension, settings of the plugin | large |
| 6 | An inspector of the page that adjusts what it can | Precise design context goes to the chat | `src/ui/components`, `src/backend/screencast` | large |

Proposed for a first delivery: 1, 2 and 3. Then 4. 5 and 6 each need a spec of their own.

Also missing on our side, seen in the comparison: the agent has no tool for upload, console or network, and acts only on marked elements (no general locator, no click by coordinate).

## What ours has and must not be lost

- one session browser shared by the person and the agent, with the live view;
- picking an element and sending it to the conversation;
- observations that say only what changed, and the recall of older ones;
- the session that comes back, with addresses stored without credentials;
- approval of what changes something, permission by site and the rules of local addresses;
- page content marked as untrusted.

## Not worth it

- One script interface in place of our named tools.
- Accepting invalid certificates as a convenience.
- Importing the data of the person's browser: a lent tab (5) gives the same with no copy of logins.

## To decide in the spec

1. Item 1: which dialogs need the approval of the person ("Delete everything?" is one), by the approval mode of the session.
2. Item 2: limit of size and of pictures for each turn, since a picture costs tokens in each call that follows.
3. Item 4: the folder, the limit of size, the kinds refused, and how the sandbox sees the file.
4. Whether frames inside a page follow the address rules: today, in the independent view, they do not.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
