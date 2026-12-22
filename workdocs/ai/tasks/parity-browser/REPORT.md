# Lane `browser` (slice 7): report

## What works now

- A picked element reaches the composer as one chip ("1 element" / "{n} elements") with its list,
  per-row removal and the 20-element limit; the sent message carries a fenced block.
- The panel's more menu offers "Show browser window", checked while not headless, disabled with
  "No display on this server" on a host without one. It opens no window until the agent has a
  browser (`TICKET-22-12-2026-08`).

CHECKS table with its proofs: `CHECKS.md`.

## Proofs

Scoped run (`plugins/browser/src/ui`, the chip, the workspace chat), in a scratch copy:

```
Test Files  13 passed (13)
     Tests  120 passed (120)
```

Later, the chip spec in the scratch copy: `Tests 2 passed (2)`.
Workspace chat specs in the checkout after the `commands` lane committed: `Tests 36 passed (36)`.
An earlier run in the checkout had 1 failure (`/export` command test, 122 of 123) while that lane's
files were uncommitted. Red first: each slice failed to build on its missing module before the code
existed. `tsc -p src/frontend/tsconfig.app.json --noEmit` and `eslint` on the lane's files: clean.

Live run (own server, mock LLM, own HOME and ports, a local test page): two picks gave "2 elements";
the sent message was

    ```text
    URL: http://127.0.0.1:3392/index.html
    1. button #save
       Text: Save changes
    2. button #cancel
       Text: Cancel
    ```

After clicking "Show browser window" under an own Xvfb, `GET /browser/settings` answered
`"headless":false`. No browser window appeared on that display (`TICKET-22-12-2026-08`).

## Flagged decisions

- `DECISION FLAGGED FOR REVIEW: typed commands and claimed commands (/plan, /goal) leave the chip for
  the next message vs sending the block as command input, as a chip inside the draft would.`
- `DECISION FLAGGED FOR REVIEW: Backspace or Delete on the focused chip removes it whole vs no way but
  the per-row buttons.`
- `DECISION FLAGGED FOR REVIEW: with an empty draft while a turn runs, the chip alone is not queued
  (the composer ignores an empty queued draft) vs queueing it; the chip stays.`
- `DECISION FLAGGED FOR REVIEW: a chip made before a conversation's first message is keyed "" and shows
  on any not-yet-started conversation vs one per workspace.`
- `DECISION FLAGGED FOR REVIEW: edited files outside the plugin (composer-insert.service.ts, the new
  harness-composer-reference-chip, harness-workspace-chat, app.config.ts, browser-ui.d.ts,
  public-api.ts) vs plugin only - the composer is product core.`
- `DECISION FLAGGED FOR REVIEW: this lane's reference store holds one reference per conversation; the
  files lane committed its own "composer chip contract", so a second writer must not
  reuse the store as is.`

## Panel dialogs

The owner keeps the four dialogs of `browser-panel.component.html` for themself. This lane did not
edit them.

## Findings

- `workdocs/ai/artifacts/TICKET-22-12-2026-08-*`: "Show browser window" shows no window until the
  agent has a browser (the panel's own view is always headless).
- `workdocs/ai/artifacts/BUG-22-12-2026-33-*`: the panel says "The browser was closed" after the first
  message of a session, with or without picks.

## Process notes

- Auto mode denied one command of this lane ("Undermining Oversight", without naming the part). The
  command bundled: copying the pictures, writing this report and a reviewer prompt, committing them,
  and deleting the lane's scratch copy and helper script. Nothing of it ran. The coordinator then
  asked for the report, the prompt and the pictures as separate steps, without any deletion.
- `en.json`/`pt.json` carried another lane's uncommitted keys while this lane edited them; only this
  lane's hunks were committed, once theirs were in.
- `graphify-out/` is not tracked, so no graph update went into the commits.

## Tokens

implementer: not available

## Fix round (2026-12-22)

The panel and the browser belong to the session. Rows and proofs: `CHECKS.md`, "Fix round".

- A view of a session shows its agent's browser and opens the first tab when the person comes first.
  A view with no session id, or with the browser disabled, keeps a page of its own.
- An unknown session id is a conversation that is not saved yet; the session-gone close is gone.
- Leaving the workspace closes its browsers (`POST /browser/workspace`); one at work closes at
  `turn/end`. A restart is waited for before a view takes the browser again.
- `BrowserSettings` is one model in `src/shared/models`; the settings screen loads and saves it, and
  an empty path clears `chromePath` and `outputDir`.
- The two panel menus are `ngx-decaf-dropdown`. Every method of the plugin services takes trailing
  contextual arguments; the two getters cannot.
- The prompt section is `tool:dcf-browser` and the page annotation ids are `dcf-browser-*`.
- New: `be/context.ts`, `ui/transport/browser-workspace-client.ts`,
  `app/plugins/browser-workspace.provider.ts`. No new component or model.

- The generated REST route of the settings existed; `BrowserSettings` is off in
  `resolveHarnessControllerExposure` (`src/server/module.ts`, outside the lane).

### Proofs

Plugin jest suite: `Tests: 181 passed`. Browser and registration specs: `Tests 87 passed`. Browser
walk on an own server with a scripted OpenAI-compatible model: all rows marked "walk". The tests of
F1, F4 and F8 were written after the code and were not seen failing first.

### Flagged decisions

- `DECISION FLAGGED FOR REVIEW: leaving a workspace means the active workspace changes; the settings
  and home screens keep it vs any screen outside the workspace counts.`
- `DECISION FLAGGED FOR REVIEW: the server keeps no count of open windows, so a second window leaving
  a workspace closes browsers a first one still shows (they start again) vs counting views.`
- `DECISION FLAGGED FOR REVIEW: the show-window item is a menuitemradio because the library menu moves
  focus over menuitem and menuitemradio only vs a change of the library for menuitemcheckbox.`
- `DECISION FLAGGED FOR REVIEW: the settings screen is wired in the app registry, as the files
  settings are vs a plugin component.`

### Not proven

Browser disabled in the settings; coming back to a workspace during a turn (unit test only);
keyboard navigation of the two menus.

## Review round 2 (2026-12-22)

- A workspace was left by any window and never taken back, so a second window lost its browsers after
  every turn. Each window now holds `GET /browser/workspace/stream`; a workspace is left when its
  last window went and none came back within the grace. A running or queued turn is waited for. This
  replaces `POST /browser/workspace` and the flag about a second window.
- An empty conversation gets its id when the workspace is selected. It also fixes a first message
  that went to the previous session: `chat.reset()` keeps the configured session id.
- Approval mode is a select; the settings route is proven closed; the two raw `Error` are
  `BrowserError`.

### Connections of hidden panels

Panels stay mounted per session and each browser panel held its stream while hidden. A browser allows
about six connections per server over HTTP/1.1, so enough sessions would stall the application. A
panel with no size now closes its stream. The window stream adds one connection per window, so many
windows of the app on one server still share the limit.

### Proofs

Plugin jest and exposure suite: `Tests: 184 passed`. Server `browser-plugin-boot`: `8 passed`.
Browser, registration, workspace service and right panel specs, on a copy of HEAD with this lane
only: `Tests 107 passed`. HEAD had a terminal change that does not typecheck yet; it was left out of
that copy. No browser walk in this round. The runtime and service tests failed on the earlier code
for a missing method; no test was run red against the behaviour itself.

### Flagged decisions

- `DECISION FLAGGED FOR REVIEW: the panel is given the draft id of the conversation, so the other
  panel entries (terminal, files) receive it too vs only the browser panel.`
- `DECISION FLAGGED FOR REVIEW: a working browser of a left workspace is looked at again every second
  vs a turn-release event of the session log.`

## Review round 3 (2026-12-22)

- A pick in a new conversation was filed under the draft id and read under `""`. The composer service
  now holds the draft id of each workspace, so `""` and that id are one conversation for every writer.
- The window connection retries any refusal, and asks for the token at each connection.
- A panel starts unmeasured and opens its stream when it first has a size.
- An earlier commit had dropped the `changedOnDisk` text from both locales; a later one put it back.

### Proofs

Browser, composer, chat, files-chat and registration specs: `Tests 134 passed`; app typecheck clean.
Plugin jest: `181 passed`. Run on a copy of HEAD with this lane's changes, the terminal plugin
before its unfinished change and the git specs left out: HEAD did not compile at that time.

### Not proven

The retry of the window connection (no test); anything on screen.

## Browser lifetime change (2026-12-22)

- Removed: the window presence stream, its client, its provider and the workspace grace logic.
- A browser ends on `DELETE /browser/sessions/:sessionId`, when its session is archived, or with the
  server (its tabs stay stored then). The core has no session delete.
- One limit of 32 browser tabs (`BROWSER__MAX_VIEWS`, default now 32); the refusal of a fifth view is gone.
- Open tabs are stored through `ModelService` and come back stopped. `GET /browser/sessions/:sessionId/tabs`
  lists them without starting a browser.
- Left for the right panel: call the panel component's `closed()` only when the person closes the tab,
  and open `browser.panel` when the list is not empty. Tab ids differ between live and stored tabs.
- After a Chrome crash the stored tabs are listed but not restored, and the next blank tab replaces them.
- DECISION FLAGGED FOR REVIEW: closing the last tab inside the panel still opens a blank one vs ending the
  browser; the browser ends with its panel tab.
- DECISION FLAGGED FOR REVIEW: stored addresses drop user, password, credential-like parameters and
  fragments with parameters vs storing them whole; a page that needs them opens without them.
- DECISION FLAGGED FOR REVIEW: loading and playing are read from the page when the limit applies vs
  events; downloads and Web Audio are not detected.
- Proofs: browser and exposure jest `186 passed`; browser panel specs `87 passed` on a copy of HEAD
  with these changes; server integration boot, view, restart and real Chrome `16 passed`, restart
  again with the stored tabs `1 passed`; plugin, app typecheck and eslint clean.
