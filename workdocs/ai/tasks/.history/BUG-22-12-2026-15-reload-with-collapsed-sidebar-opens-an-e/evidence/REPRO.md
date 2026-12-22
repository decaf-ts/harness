# Reproduction — reload with a collapsed sidebar opens an empty workspace

Surface: scratch copy of the tree at `HEAD`, API on `127.0.0.1:4641`, Angular dev server on
`127.0.0.1:4642` (see the bug-21 `REPRO.md` for the exact boot recipe), one workspace with 20
sessions and one mock turn ("Hello live proof") in the first session. `probe.cjs` opens
`/workspace/<workspaceId>?sessionId=<sessionId>` in real Chrome, clicks the pin button
(`data-testid="root-shell-menu-pin"`), reloads the page, waits for the Angular bootstrap and
reads the visible text and URL. Viewports: 1440×900 (`wide`) and 390×844 (`narrow390`), light and
dark.

## Steps

1. Open `/workspace/<workspaceId>?sessionId=<sessionId>`; confirm the reply ("Mock response: Hello
   live proof") and the session tab are visible.
2. Click the pin button (`root-shell-menu-pin`) to collapse the sidebar.
3. Reload the page.
4. Read the visible text: the URL still carries the sessionId; check whether the reply and the
   session tab are rendered or the empty prompt "What do you want to work on?" / "Select model"
   is shown.

## Broken state (before, `b785482` / no fix)

`before-measurements.json`, `wide-light` and `wide-dark`:
`collapsed: true`, `url` still
`http://127.0.0.1:4642/workspace/workspace-37a7e2a7-d5b7-45fa-9dc2-da170c39d60d?sessionId=56338d73-1df5-46bc-a898-84dbeda48173`,
but `hasReply: false`, `hasEmptyPrompt: true`, and the visible text starts with
"`What do you want to work on?\nMessage\nAttach...Select model`" — the session transcript never
loads because the only caller of `WorkspaceService.init()` is
`HarnessWorkspaceSidebarComponent.ngOnInit`, which is not mounted while the sidebar is collapsed.
Screenshot `before-bug15-wide-dark.png`.

## Correct state (after, `a1e2efe`)

`after-measurements.json` (`wide-light`, `wide-dark`, `narrow390-light`, `narrow390-dark`):
`hasReply: true`, `hasEmptyPrompt: false`, URL unchanged. Screenshot
`after-bug15-wide-dark.png` shows the collapsed rail and the session tab ("Session number 1")
with the user message "Hello live proof" and "Mock response: Hello live proof".

## Cross-check

The component spec asserts `HarnessWorkspaceChatComponent.ngOnInit()` calls `page.init()` once
(fails at `b785482` with `expected "vi.fn()" to be called 1 times, but got 0 times`, passes at
`a1e2efe`).

## Evidence files

- `before-bug15-{wide,narrow390}-{light,dark}.png`, `after-bug15-{wide,narrow390}-{light,dark}.png`
- `before-measurements.json`, `after-measurements.json`, `probe.cjs`
