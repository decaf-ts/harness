# Fix proposals — right-panel Terminal

Base: `4424bf0`. Confirmed cause: the Workspace right-panel Terminal card opens
`stub.terminal`, registered in
`src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts`
with `WorkspacePanelStubComponent` ("Not available yet."). The emulator
(`TerminalEmulatorComponent` in `@decaf-ts/for-angular/terminal`) and the PTY
backend (`plugins/terminal`, `TerminalController` + `TerminalPtyService`) exist
but nothing in the frontend mounts the emulator or calls the PTY routes.

Shared constraints that apply to every proposal:

- `TerminalEmulatorComponent` owns no HTTP or backend knowledge; the host wires
  `write`/`reset`/`dataEvent`/`resizeEvent` to a transport.
- No `src/frontend/src/app/components/workspace-terminal/` exists yet.
- `TerminalController` resolves the PTY owner from `x-harness-owner`,
  `x-harness-session-id` or query `owner`, defaulting to `"default"`. The
  frontend API client does not send those identity headers today.
- The packaged PTY runtime has no stream/subscription seam; its REST projection
  is snapshot + scrollback `read` polling. Any streaming is built on top of
  runtime polling, at the server or at the browser.
- `@xterm/xterm` and `@xterm/addon-fit` are installed in `node_modules` (via
  `angular-lib` optional peers) but absent from the harness root `package.json`.
- Angular specs must live under `src/frontend/src/app/` (`src/ui/**/*.spec.ts`
  is outside test discovery, TICKET-20-12-2026-04).

## Design forks

Each proposal takes a position on all four forks:

1. **Panel component location** — frontend app component under
   `src/frontend/src/app/components/workspace-terminal/` vs shared
   `src/ui/harness` vs plugin UI entry (`plugins/terminal/src/ui`, consumed as
   `@decaf-ts/harness-terminal/ui`).
2. **PTY transport** — existing REST polling/append (`POST /input`,
   `POST /resize`, `GET /pty/sessions/:id` reconnect snapshots plus `/read`
   polling) vs a new backend SSE stream (server-side poller/fan-out under
   `/terminal/pty/sessions/:id/...`).
3. **Session model** — single active PTY session per panel tab vs multiple
   sessions/tabs with a client-side session list over `GET /pty/sessions`.
4. **`@xterm` dependency declaration** — declare `@xterm/xterm` and
   `@xterm/addon-fit` in the harness root `package.json` (matching versions
   already present, no `npm install` run) vs rely on the transitive install via
   `angular-lib`.

---

## P1 — Minimal and local

Smallest change at the point of the symptom: replace the Terminal stub entry
with a real terminal component.

- **Where it changes**
  - New `src/frontend/src/app/components/workspace-terminal/`:
    `WorkspaceTerminalComponent` (template, `theme.ts` class map, `@Dynamic()`),
    importing `TerminalEmulatorComponent` from
    `@decaf-ts/for-angular/terminal` and calling the existing PTY REST routes
    directly (or through a small component-local service).
  - `workspace-panel-stubs.registration.ts`: drop the `terminal` row from
    `STUBS`, or add a `workspace-terminal.registration.ts` that registers the
    `terminal` entry (same label/description keys, icon, order 30) and import
    it from `WorkspacePageModel.ts`.
  - Component inputs: `hostInputs: ['sessionId', 'apiBaseUrl']` so the panel
    host passes the active Workspace session and server base URL.
  - Root `package.json`: add `@xterm/xterm` and `@xterm/addon-fit` dependency
    entries matching the installed versions; no install run.
- **Fork choices**
  1. Component lives in the frontend app (`src/frontend/src/app/components/workspace-terminal/`).
  2. Transport is existing REST: open (`POST /pty/sessions`), poll
     `GET /pty/sessions/:id` snapshots on a timer and feed changed screen
     content to `TerminalEmulatorComponent.write`/`reset`, send `dataEvent` to
     `POST /input` with `submit: false`, send `resizeEvent` to `POST /resize`.
  3. Single active session per panel tab; the open/close lifecycle belongs to
     the component (destroy -> close or detach). Tabs stay mounted and hidden,
     so switching panel tabs keeps the session alive.
  4. Declare xterm in root `package.json` without installing (packages already
     present in `node_modules`).
- **Blast radius**
  - About 4–5 frontend app files (component + template + theme + spec,
    registration edit, `WorkspacePageModel` import) and root `package.json`.
  - No plugin or backend change; no change to `right-panel.registration.ts` or
    `WorkspaceRightPanelComponent`.
- **Pros**
  - Smallest diff; mirrors the deleted terminal page pattern (poll `reconnect`
    snapshots, input via REST) and the existing stub replacement note.
  - Uses the already-built emulator and already-mounted backend; no plugin
    rebuild, no new contract, no loader changes.
  - Specs live beside the component where test discovery works.
- **Cons**
  - Per-tab polling: every open terminal tab polls the server; hidden tabs
    (kept mounted by the panel host) keep polling unless explicitly paused.
  - Screen-level latency and no raw byte stream; snapshot diffing can replay
    full screens instead of incremental output.
  - Owner scoping falls back to `"default"` because the API client sends no
    `x-harness-session-id`/`x-harness-owner`, so all Workspace sessions share
    the same PTY owner namespace.
  - App-local component cannot be reused by plugin consumers; xterm stays an
    undeclared-in-plugin runtime dependency until the root entry is added.
- **Risk**
  - Medium-low: polling races (overlapping reconnect requests), emulator
    reset/append ordering, and re-render cost with many tabs.
  - The owner fallback is a correctness/isolation concern, not just polish.

---

## P2 — At the boundary

Fix where the call enters the system: put the PTY boundary (transport,
identity, session lifecycle) behind the terminal plugin / API boundary instead
of inside the panel component.

- **Where it changes**
  - Backend (`plugins/terminal`): a server-side PTY stream seam over the
    packaged runtime (a `TerminalPtyService` subscribe/poll-and-fan-out method)
    and an SSE endpoint on `TerminalController` for a session's output/state
    (e.g. under `/terminal/pty/sessions/:id/stream`), keeping the existing REST
    routes for open/input/resize/close. The packaged runtime still gets polled,
    but once per session on the server rather than once per browser tab.
  - Frontend boundary service (new, e.g.
    `src/frontend/src/app/components/workspace-terminal/WorkspaceTerminalService`
    or under `src/frontend/src/app/services/`): owns PTY session lifecycle,
    maps `hostInputs` (`sessionId`, `apiBaseUrl`, optional `apiToken`) to the
    trusted owner headers/session scoping, and exposes signals for the
    component.
  - Panel component: a thin `WorkspaceTerminalComponent` binding emulator
    inputs/outputs to that service; registered via the right-panel registry
    with `hostInputs`.
  - Root `package.json`: declare `@xterm/xterm` and `@xterm/addon-fit` without
    install.
- **Fork choices**
  1. Component stays a frontend app component; the reusable concern
     (transport/session lifecycle) moves to the service boundary.
  2. New backend SSE stream built on the plugin boundary; REST remains the
     command path (input, resize, open, close).
  3. Single active session in the panel UI, but the session is a server-side
     object keyed by owner so reconnect/reattach works across remounts; the
     service is ready to list `GET /pty/sessions` later.
  4. Declare xterm in root `package.json` (plugin UI is not the consumer here).
- **Blast radius**
  - `plugins/terminal` backend service + controller (+ plugin build:
    `npm run build:plugins`), shared types if the frame contract is extended.
  - Frontend service + component + registration + specs; `WorkspacePageModel`
    import if a new registration module is used.
  - Root `package.json`; terminal plugin tests and parity doc (§4.1).
- **Pros**
  - Streaming output instead of browser polling; one server poller per PTY
    session, hidden tabs cost no extra polling.
  - Owner identity handled at the boundary where `ownerOf` expects it, fixing
    cross-session PTY namespace collisions.
  - Component stays thin and testable; transport can be swapped without
    touching UI.
  - Reconnect/reattach semantics match the persistent PTY backend.
- **Cons**
  - Touches plugin backend, requires plugin rebuild and allowlist/tests.
  - New SSE contract to define, version and test (chunk framing, sequence,
    reconnect, exit state).
  - Still polls the packaged runtime underneath; the stream seam is ours, not
    the runtime's.
  - Must handle server-side SSE lifecycle (subscriber cleanup, idle sessions).
- **Risk**
  - Medium: SSE reconnection/replay correctness, header plumbed through the
    frontend API client, and plugin disable path (controller/SSE unwound via
    `ctx.effect`).

---

## P3 — Structural

Remove the whole class of failure: right-panel capabilities become real plugin
contributions instead of placeholder stubs with hardcoded frontend app
components, and terminal transport/session state become shared UI/platform
concerns.

- **Where it changes**
  - Plugin UI ownership: move the terminal panel component into
    `plugins/terminal/src/ui` (published as `@decaf-ts/harness-terminal/ui`,
    matching `@decaf-ts/harness-browser/ui`), with the terminal plugin manifest
    contributing the right-panel entry so enable/disable of the plugin governs
    the card and tab.
  - Shared components: remaining reusable terminal view/state pieces (session
    chooser, status bar, emulator host wrapper) live under `src/ui/*`
    consumed through the `@harness/*` aliases, so other surfaces and plugins
    reuse them.
  - Contribution plane: right panel consumes plugin-declared entries (or its
    registry gains a loader-bridge from the client plugin catalog), replacing
    the stub registry entries for shipped capabilities; the `stub.terminal`
    entry and the terminal row in `workspace-panel-stubs` are deleted.
  - Transport/session model: a client terminal session service keyed by
    Workspace session/owner with multiple sessions and tabs
    (`GET /pty/sessions` list, open/attach/close, per-tab session binding),
    over the boundary from P2 (stream) or REST if P2 is deferred.
  - Dependency: `@xterm/xterm` and `@xterm/addon-fit` declared where the
    consuming package lives (harness root and/or plugin package peer/deps) and
    kept aligned with `angular-lib`'s optional peer versions; no install run.
- **Fork choices**
  1. Plugin UI (`plugins/terminal/src/ui`), with shared pieces in `src/ui/*`.
  2. Backend SSE stream (plugin-owned) as the transport contract, REST commands.
  3. Multiple sessions/tabs (session list, attach existing, per-tab session,
     close destroys only that session).
  4. Declared dependencies in root/plugin manifests matching existing installed
     versions.
- **Blast radius**
  - Terminal plugin package (`src/ui` entry, manifest, build), shared `src/ui`
    components and aliases, right-panel registry/contribution bridge, frontend
    app imports/registrations, i18n, docs (`PARITY.md` §4.1 and panel/slot
    §4.3), plugin fallback/degradation behavior when the plugin is disabled,
    tests (including discovery gap TICKET-20-12-2026-04 for `src/ui` specs).
- **Pros**
  - Removes the stub→real drift class: capabilities ship with their plugin and
    disappear cleanly when disabled.
  - Reusable shared components; consistent with the browser panel pattern
    (`@decaf-ts/harness-browser/ui`).
  - Supports multiple concurrent terminal sessions/tabs and reattach.
  - Fixes dependency declaration at the right package boundary.
- **Cons**
  - Largest scope; touches plugin architecture, UI library ownership,
    contribution discovery and docs.
  - Requires `npm run build:plugins` and coordination with plugin loader
    behavior; risk of over-engineering relative to a single panel need.
  - Existing spec discovery gap (`src/ui` specs not picked up) must be
    resolved or worked around.
  - Multiple sessions add UI state (session list, naming, close/exit handling).
- **Risk**
  - High: broad surface, cross-package build/runtime coupling, plugin manifest
    and catalog changes ripple to every right-panel consumer and parity
    documentation. Needs staging (e.g. P2 first, then move ownership) to stay
    verifiable.
