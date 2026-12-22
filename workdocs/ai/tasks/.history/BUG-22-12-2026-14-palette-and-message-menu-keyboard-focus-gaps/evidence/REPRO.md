# Reproduction — palette focus loss and message menu Escape gap

Surface: scratch copy of the tree at `HEAD`, API on `127.0.0.1:4641`, Angular dev server on
`127.0.0.1:4642`. The current client does not mount the command palette and passes no contributed
action to the message menu, so the scratch copy's `src/frontend/src/main.ts` exposes a probe hook
(`globalThis.__kb` with `ApplicationRef`, `createComponent` and the two components); `probe.cjs`
mounts `HarnessCommandPaletteComponent` and `DcfChatMessageActionsComponent` in the running app
with the real app styles and no mocked CSS. Viewports: 1440×900 (`wide`) and 390×844
(`narrow390`), light and dark.

## Steps

1. Palette: mount `HarnessCommandPaletteComponent` with three commands; create a button with
   `id="opener"`, focus it, set `open` to `true`, wait for the search input focus. Screenshot.
   Press Escape; read `document.activeElement` and `open`. Reopen from the opener, press
   ArrowDown + Enter; read `document.activeElement` and `open`.
2. Message menu: mount `DcfChatMessageActionsComponent` with `role="user"` and two contributed
   actions (`rewind` destructive, `quote`); click `button[data-action='more']`, focus the trigger,
   screenshot, press Escape; read `menuOpen()` and whether the menu node is still rendered.
3. Repeat both at 390 px and in dark mode.

## Broken state (before, `edc500d` / no fix)

`before-measurements.json`:

```
palette-wide-light afterEsc:  {"activeIsOpener": false, "activeTag": "BODY", "open": false}
messages-wide-light afterEsc: {"menuOpen": true, "menuRendered": true, "activeIsTrigger": true}
palette-wide-dark afterEsc:   {"activeIsOpener": false, "activeTag": "BODY", "open": false}
messages-wide-dark afterEsc:  {"menuOpen": true, "menuRendered": true, "activeIsTrigger": true}
```

Same values at `narrow390-light` / `narrow390-dark`. `close()` cleared `open` and emitted
`dismissed` without recording the focused element, so focus fell to `BODY`; the Escape binding
lived on the menu element, so Escape pressed while focus was still on the trigger did nothing.

## Correct state (after, `e7c0184`)

`after-measurements.json`, all four viewport/palette keys:

```
palette-* afterEsc:  {"activeIsOpener": true, "activeTag": "BUTTON", "open": false}
palette-* afterSelect: {"activeIsOpener": true, "activeTag": "BUTTON", "open": false}
messages-* afterEsc: {"menuOpen": false, "menuRendered": false, "activeIsTrigger": true}
```

## Runs

- Before and after are separate Chrome contexts with isolated storage; the probe is deterministic
  (no state carried between runs). Both viewport sizes and palettes were run per phase.
- Cross-check: unit specs in `evidence`-backed test files failed before the fix with DOM assertions
  on `document.activeElement` (palette) and `menuOpen()` (message menu), and pass after.

## Attempts

- Fixed the palette focus in the constructor effect (track `wasOpen` + active element on open,
  restore on close) instead of `close()` only, so model-driven closes (Ctrl/Cmd+K toggle, external
  `[open]` change) also restore focus.
- Message menu: moved `(keydown.escape)` from the menu element to the overflow wrapper that holds
  both trigger and menu; the single listener covers trigger focus and menu-item focus, and
  `closeMenu()` restores trigger focus.

## Evidence files

- `before-bug14-palette-*`, `before-bug14-message-menu-*`, `after-bug14-palette-*`,
  `after-bug14-message-menu-*` at 1440/390, light/dark
- `before-measurements.json`, `after-measurements.json`, `probe.cjs`
