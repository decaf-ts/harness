# Browser lane: checks

`ui:` = `plugins/browser/src/ui/`. `core:` = `src/ui/harness/workspaces/`. `be:` = `plugins/browser/src/backend/`.
`views`, `runtime` = `tests/unit/plugins/browser/backend/{views,runtime}.test.ts`; `walk` = the one browser proof of the fix round.

## Fix round

| Id | Behaviour | Our file | Proof |
| --- | --- | --- | --- |
| F1 | A view of a session shows the browser of its agent; a person who comes first opens its first tab, before the first message too | `be:screencast/registry.ts` | views "gives a person who comes first the browser of the session"; walk |
| F2 | The agent then works in the same tab | `be:screencast/registry.ts`, `browser_start` | walk (one tab, the agent's page) |
| F3 | Each session has its own browser, kept while moving between sessions | `be:services/BrowserRuntimeService.ts` | walk |
| F4 | Leaving a workspace or reloading the page ends no browser; it ends when its session is archived, on `DELETE /browser/sessions/:sessionId` (the right panel does not call it yet) or with the server | `be:services/BrowserRuntimeService.ts` | tabs "forgotten when the session ends"; views "closes with 4404, once"; not walked |
| F5 | At most 32 browser tabs; past it the least recently used one not in use is closed | `be:services/BrowserRuntimeService.ts` | tabs "closed past the limit"; loading and media signals not proven |
| F6 | Open tabs are stored without credentials and come back stopped after a restart; only the selected one loads | `be:services/BrowserTabService.ts`, `be:browser/manager.ts` | tabs "come back stopped", "without credentials"; server integration restart on the file storage |
| F7 | "Show browser window" opens a real window and hides it again, tabs kept (TICKET-22-12-2026-08) | `be:bundle.ts`, registry | walk, under an own Xvfb |
| F8 | A panel that comes back during a restart adds no tab | `be:services/BrowserRuntimeService.ts` | views "opens no extra tab" |
| F9 | No "The browser was closed" in a new conversation (BUG-22-12-2026-33) | `be:screencast/registry.ts` | views (F1 test); walk |
| F10 | A change of session does not carry the address to the other browser | `ui:browser-panel.component.ts` | panel spec "starts over for another session" |
| F11 | With the browser disabled in the settings, the view owns a page of its own | `be:screencast/registry.ts` | not proven |
| F12 | One definition of the settings; the settings screen loads and saves | `shared/models/BrowserSettings.ts`, `plugin-settings.registry.ts` | walk (load, save, reload) |
| F13 | The two panel menus are the library dropdown, styled as Open with | `ui:browser-panel.component.html` | panel specs; walk (light, dark); keyboard order not proven |

A generated route did exist (`GET /harness-browser-settings/:id` answered from the adapter). `BrowserSettings` is off in `resolveHarnessControllerExposure`, as `FilesSettings` is: server `browser-plugin-boot` "[C4] generates no route for the settings model".

## Review round 2

| Id | Behaviour | Our file | Proof |
| --- | --- | --- | --- |
| R1 | An empty conversation has its id at once, the one the first message uses; nothing is saved or listed | `workspace.service.ts`, `harness-right-panel.component.ts` | service spec "gives an empty conversation the id"; not walked |
| R2 | A hidden panel closes its stream and opens it again when shown | `ui:browser-panel.component.ts` | panel spec "lets its stream go while hidden" |
| R3 | Approval mode is a select of the three values | `shared/models/BrowserSettings.ts` | not proven on screen |

## Review round 3

| Id | Behaviour | Our file | Proof |
| --- | --- | --- | --- |
| R4 | A pick made before the first message shows its chip and goes with that message, under the same id | `composer-insert.service.ts`, `workspace.service.ts` | chat spec "a pick made before the first message"; failed on the earlier code; not walked |
| R6 | A browser tab restored hidden opens no stream until shown | `ui:browser-panel.component.ts` | panel spec "lets its stream go while hidden"; not walked |

## Slice 7: picked elements and the window item

| Id | Behaviour | Our file | Proof |
| --- | --- | --- | --- |
| W1 | The more menu reads the host settings every time it opens; no readable settings, no "Show browser window" item | `ui:browser-panel.component.ts`, `ui:transport/browser-settings-client.ts` | panel spec "is absent when the settings cannot be read", "reads and writes the settings route" |
| W2 | "Show browser window" sits above "Fullscreen" and is checked while the browser is not headless | `ui:browser-panel.component.html` | panel spec "offers the window above fullscreen", "is checked" |
| W3 | No display on the host: the item is disabled and reads "Show browser window - No display on this server" | `ui:browser-panel.component.html` | panel spec "is disabled and says why" |
| W4 | Picking the item closes the menu and writes the flipped `headless` setting | `ui:browser-panel.component.ts` | panel spec "offers the window..."; live `GET /browser/settings` returned `headless:false` after the click |
| P1 | A picked element reaches the composer as ONE chip labelled "1 element" / "{n} elements" | `ui:helpers/inspect-picks.ts`, `core:composer-reference-chip` | panel spec "keeps one reference per conversation" |
| P2 | Picks accumulate in click order; a listed selector changes nothing; another page URL starts a new list | `ui:helpers/inspect-picks.ts` | `inspect-picks.spec.ts` "appends in click order" |
| P3 | The list holds 20 elements; a further pick says "Limit of 20 elements" in the panel | `ui:helpers/inspect-picks.ts`, panel | `inspect-picks.spec.ts` "stops at the cap"; panel spec "says when the list is full" |
| P4 | What the agent reads: fenced `text` block, `URL:` line, `n. tag selector` and `Text:` lines, fence longer than any backtick run | `ui:helpers/inspect-picks.ts` | `inspect-picks.spec.ts` "writes the block" |
| P5 | Pointing at (or focusing) the chip lists each pick: `#n`, text or `tag · selector`, remove button, `tag · selector`, page URL | `core:composer-reference-chip` | chip spec "lists the picks" |
| P6 | "Remove element {n}" drops one pick; dropping the last removes the chip | `ui:helpers/inspect-picks.ts`, chip | chip spec "asks to drop one pick"; panel spec "keeps one reference"; also Backspace/Delete on the chip, as deleting a chip from the draft |
| P7 | No composer to receive the pick: the panel says "Open a conversation to send elements to the chat" | `ui:browser-panel.component.ts` | panel spec "says so when there is no composer" |
| P8 | The chip is per conversation and goes with the sent message; a failed send keeps it | `core:composer-insert.service.ts`, workspace chat | chat spec "composer reference" (3 tests) |
