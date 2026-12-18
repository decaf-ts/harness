---
author: claude-code/deepseek-v4.1-flash-2
session: 864a4a22-8c15-43ec-abeb-b4a1321ef92a
date: 2026-12-18
---

# Browser: Tauri native webview carrier (deferred)

## Context

Found while amending the browser-backend spec
(`workdocs/ai/specs/features/browser-backend/`, base commit `4204e5e`, 2026-12-18) after the
owner's feedback: the product will be delivered per OS, including a desktop carrier built on
Tauri, and the implementer must stay aware of that. The browser-backend spec keeps the carrier
constraints (`Carrier awareness`) and writes no Tauri code; the native carrier itself is deferred
here.

## What is missing

The decaf harness has no Tauri desktop carrier and no native child-webview browser. The finished
`BrowserPanelComponent` (`plugins/browser/src/ui/browser-panel.component.ts`) renders the
screencast canvas fed by the server's Chromium view stream; `plugins/browser/src/backend/` (being
implemented under the spec) only launches Chromium through `playwright-core`. There is no native
bridge in `src/frontend` and no Rust command surface for hosting a guest webview.

In dsh the desktop path exists in the reference tree (read-only), in files opened for this
ticket:

- `src/web-sidebar/extended/client/native-browser.ts:176-204` — wraps
  `window.__TAURI__.core.invoke`; commands `browser_supported`, `browser_open`,
  `browser_navigate`, `browser_back`, `browser_forward`, `browser_reload`, `browser_set_bounds`,
  `browser_set_visible`, `browser_set_zoom`, `browser_eval`, `browser_design_drain`,
  `browser_close`, event `skt-browser:state`; pure layout/inspection rules (`presetFit`,
  `nativeFit`, `overlayCovers`, `parseDrain`, `elementReference`).
- `src/web-sidebar/extended/client/NativeBrowserView.tsx` — the native browser tab: a measured
  placeholder `div` overlapped by a real child webview, the screencast toolbar reused as chrome,
  overlay hiding via `OVERLAY_SELECTOR`, inspect mode through the injected design runtime.
- `src/web-sidebar/extended/client/native-host.ts`, `native-host-types.ts`,
  `native/{index.ts,surface.ts,tab-adapter.tsx}` — native right-sidebar host, tab registry,
  surface and adapter.

Blocked by its absence: a desktop build that hosts the browser inside a native child webview
instead of the server-streamed screencast.

Out of this ticket: the Chrome download installer (`src/tools/browser/chrome-install.ts`, dsh's
`@puppeteer/browsers` flow) is no longer deferred — the owner put the in-app installer in scope of
the browser-backend spec amendment, where it is ported on `playwright-core@1.65.0`'s own CLI and
extracts the portable archive under `<harness home>/externals`, with Linux system libraries
handled through `pkexec`. The official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`) is also
out of the spec: if a later carrier prefers the OS-managed Chrome installation over the portable
archive on macOS or Windows, that is an optional alternative to consider here.

## What the Tauri carrier will need

- Rust-side Tauri commands implementing the bridge above (`browser_supported` …
  `browser_close`) and the `skt-browser:state` event, hosting the guest webview with the
  `urlPolicy` loopback/security checks applied on open and navigation.
- A client-side view source implementing the spec's `IBrowserViewSource` seam
  (`plugins/browser/src/shared/view-source.ts`) or a native panel transport that feeds the same
  panel protocol, so the controllers and panel contract are reused without a fork.
- Native handling of bounds/zoom, overlay coverage (dialogs, menus, permission modal), inspect
  selection drain and design runtime injection.
- Per-OS packaging for the desktop carrier (Windows installer, macOS app bundle, Linux package)
  and CI builds for each OS.

## Why deferred

The server Chromium backend, the per-OS Chrome download/install flow and the `IBrowserViewSource`
seam are the current delivery. The Tauri carrier needs a desktop shell that the harness does not
ship yet and a per-OS package matrix, so it is tracked here until the carrier exists.

## Suggested starting point

1. Read the dsh files listed above and the spec's `Carrier awareness` section.
2. Register the Rust `browser_*` commands in the Tauri shell and bind them to the
   `IBrowserViewSource` seam from the client side.
3. Port `native-browser.ts` pure rules (fit, zoom, overlay, drain parsing) with unit tests per OS
   branch, matching the spec's `platform` module conventions.
4. Add per-OS packaging jobs and smoke-test a headed native webview on each OS.

## Dependencies on the browser-backend spec

- `IBrowserViewSource` seam (`plugins/browser/src/shared/view-source.ts`, door 6).
- Panel wire contract and `no-chrome` / install payload types in
  `plugins/browser/src/shared/protocol.ts`.
- The spec's platform module conventions (`plugins/browser/src/shared/platform.ts`).

## Closing instruction

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
