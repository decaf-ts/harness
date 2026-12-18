# AGENTS.md — `@decaf-ts/harness-browser`

## Purpose

Harness-internal plugin package porting the dsh browser capability (`skt-browser`):
the agent browser tools, the shared browser contracts, and the live right-side
browser panel (screencast viewer). It loads through `PluginLoaderService` from the
v2 `decaf.plugin` manifest (`apiVersion: 2`, `id: "browser"`, entry
`./dist/index.js`) only when `@decaf-ts/harness-browser` is allowlisted.

## Layout

- `src/shared/` — pure contracts shared by the server and the client: settings
  defaults and validator, `BrowserSettings` model, errors, URL policy, frame and
  event protocol types, constants.
- `src/backend/` — server-only surface (bundle, services, tools, controller).
  Round 1 carries the export stub only; no Chromium or puppeteer code yet. The
  planned HTTP contract addresses a view by view id alone
  (`/browser/view/:viewId/stream`, `/browser/view/:viewId/:command`); `sessionId`
  is an optional `?sessionId=...` query parameter, never a path segment.
- `src/ui/` — client-only surface: decorated UI settings model, pure helpers
  (frame codec, input mapping, reconnect plan, client URL policy), the live
  `BrowserPanelComponent`, overlays and `theme.ts`; the dev-only fake feed used
  by specs and the marked dev fixture.
- `README.md` — pixel-parity table against the dsh reference (`file:line`).

## Boundaries

- Shared modules stay framework-free: no Angular, no Nest, no `node:*` imports.
- The backend never imports from `src/ui/`; the UI never imports `src/backend/`.
- Do not import host internals. Use the plugin context and the harness shared
  package only.
- Failures are `BaseError` subclasses from `src/shared/errors.ts`; never raw
  `Error`, never `console.*`.
- Styling follows the harness frontend rules: Tailwind utilities in `theme.ts`,
  class prefix `dcfh-`, no `dsw-`, no BEM hooks, `dark:` pairs on every colour,
  `styleUrl` only, library components first.

## Tests

- Pure shared modules: `tests/unit/plugins/browser/**/*.test.ts` in the root
  jest tree (`.test.ts`, never `.spec.ts`).
- Plugin-local tests: `plugins/browser/tests/unit/**/*.test.ts`.
- Angular UI specs live beside their source as `*.spec.ts` and run through the
  frontend test runner.
