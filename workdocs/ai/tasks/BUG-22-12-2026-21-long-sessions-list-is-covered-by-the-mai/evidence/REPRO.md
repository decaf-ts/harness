# Reproduction — long sessions list covered by the main navigation

Surface: scratch copy of the tree at `HEAD`, `bin/harness.cjs serve` on `127.0.0.1:4641`
(`HARNESS__HOME`, `PERSISTENCE__ROOT`, `HARNESS__WORKSPACES__ROOTS` isolated under the scratch
folder, `HARNESS__LLM__PROVIDER=mock`, CORS origin `http://127.0.0.1:4642`), Angular dev server
`ng serve` on `127.0.0.1:4642` with `src/frontend/src/environments/environment.ts` pointing at the
API port. Seeded: one workspace with 20 sessions attached (`POST /workspaces`, 20 × `POST
/sessions`, `POST /workspaces/:id/sessions`), one mock turn in the first session. `probe.cjs`
opens `/workspace/<workspaceId>?sessionId=<sessionId>` in real Chrome, expands the sessions list
when "Show N more sessions" is present, measures the list geometry, hit-testing
(`document.elementFromPoint`) and screenshots. Viewports: 1440×900 (`wide`) and 390×844
(`narrow390`), light and dark.

## Steps

1. Open `/workspace/<workspaceId>?sessionId=<sessionId>` at 1440×900.
2. Click `sessions-list-overflow` ("Show ... more sessions") to render all 20 rows.
3. Read the computed geometry of the sidebar root and the inner list, and hit-test the rows and
   the overflow button with `document.elementFromPoint`.
4. Repeat at 390 px and in dark mode (`document.documentElement.classList.add("dcf-palette-dark")`).

## Broken state (before, `6ed0d3a` / no fix)

`before-measurements.json`: at `wide-dark` the list scroll container has
`clientHeight: 814`, `scrollHeight: 814`, `overflowY: auto` — it never scrolls — while the sidebar
root is capped at `height: 500` (`max-h-[calc(100dvh_-_25rem)]`); the host
`ngx-decaf-harness-workspace-sessions-list` is `display: block`, `min-height: auto`, so it keeps
the full 848 px content height and overflows the 500 px sidebar. 22 of 40 rendered rows are
clickable; the overflow control sits at `top: 908, bottom: 936`, outside the sidebar (bottom 604),
and `hitIsButton: false` (the navigation behind takes the click). Screenshot
`before-bug21-wide-dark.png` shows the sessions running over the Settings/Log out footer.

## Correct state (after, `840aab5`)

`after-measurements.json` and `bug21-scroll-check.json`: the inner list is the scrolling
container, `clientHeight: 480`, `scrollHeight: 814`, top 124, bottom 604 (exactly the sidebar
root bottom). Scrolling it to the end moves `scrollTop` from `0` to `334`; the overflow button is
then at `top: 560, bottom: 588` with `hitIsButton: true`, and the last row hit-tests true.
`bug21-tab-check.json`: after expansion, pressing Tab from the first row reaches
`data-testid="sessions-list-overflow"` in 62 steps. Light and dark behave the same; at 390 px the
sidebar is hidden in the rail (height 0), unchanged.

## Cross-check

The before/after DOM chain in the measurement JSON (`chain` array) shows the host element
`ngx-decaf-harness-workspace-sessions-list` moving from `minHeight: auto` to the flex column with
`min-height: 0`, and the overflowing row positions (bottom 952 before, clipped at 604 after).

## Evidence files

- `before-bug21-{wide,narrow390}-{light,dark}.png`, `after-bug21-{wide,narrow390}-{light,dark}.png`
- `before-measurements.json`, `after-measurements.json`, `bug21-scroll-check.json`,
  `bug21-tab-check.json`, `probe.cjs`
