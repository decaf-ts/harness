# Subsystem survey — right-panel Terminal

Current behaviour at base `4424bf0`:

- `src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts:11-29`
  registers `stub.terminal` with `WorkspacePanelStubComponent` as a launcher card in
  the Workspace right panel. `WorkspacePanelStubComponent` only shows the
  "Not available yet." empty state.
- `src/frontend/src/app/components/workspace-right-panel/workspace-right-panel.component.ts:45-60,111-132,175-199`
  mounts a registered `RightPanelEntry.component` with `ngComponentOutlet` and
  inputs from `entry.data` plus `hostInputs` (`sessionId`, `apiBaseUrl`).
  Inactive tabs stay mounted and hidden; closing a tab removes the component
  and destroys it.
- `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts:14-20` imports the
  right-panel registration modules as side effects; `workspace-panel-stubs`
  imports the files/review/sites/sideConversation/terminal placeholders.
- `src/frontend/src/assets/i18n/en.json:195-198` and `pt.json:195-198` already
  carry `harness.workspace.rightPanel.terminal.label` / `.description`.

Backend the panel can use (existing, `plugins/terminal`):

- `plugins/terminal/src/backend/http/TerminalController.ts:241-439` exposes
  `/terminal/pty/sessions` GET/POST, `/terminal/pty/sessions/:id` GET
  snapshot/reconnect, `/read`, `/input`, `/resize`, `/signal`, `/close`,
  `DELETE /:id`. Owner comes from `x-harness-owner`, `x-harness-session-id`, or
  query `owner` (default `"default"`).
- `plugins/terminal/src/backend/pty/TerminalPtyService.ts:135-336` wraps the
  packaged PTY runtime: `open` returns a `snapshot` frame (`screen`, `lines`,
  `info`, `writable`), `reconnect` returns the current rendered screen,
  `write` takes `{ data, submit? }`, `resize` takes integer `cols`/`rows >= 2/1`,
  `close` ends the process and returns a `state` frame.
- The packaged runtime (`node_modules/@decaf-ts/integrations/lib/esm/pty/`)
  has no stream/subscription seam; its REST projection is snapshot + raw
  scrollback `read` polling. The old deleted terminal page
  (`c252eed2^:src/frontend/src/app/pages/terminal/terminal-tabs.controller.ts`)
  polled `reconnect` snapshots and fed input via `input(..., submit=false)`.

Terminal emulator component already built in for-angular (`angular-lib`):

- `TerminalEmulatorComponent` (`ngx-decaf-terminal-emulator`) from
  `@decaf-ts/for-angular/terminal`; inputs `writable`, `scrollback`, `maxCols`,
  `maxRows`, `ariaLabel`, `fontFamily`, `fontSize`; outputs `dataEvent`
  (`{ data, typed }`) and `resizeEvent` (`{ cols, rows }`); methods
  `write(data)`, `reset(snapshot?)`. It lazily dynamic-imports `@xterm/xterm`
  and `@xterm/addon-fit`, shows an inert availability message when missing,
  handles the accessible name and releases `Tab`/`Shift+Tab` focus.
- `angular-lib/terminal/components/terminal-emulator/README.md` documents the
  DOM contract and gotchas.

Reference (read-only): `upstream/packages/client/ui-sidebar-terminal/src/client/`
dsh terminal (`terminal.tsx`, `TerminalTitle.tsx`, `TerminalGuide.tsx`,
`index.ts`) shows a terminal session view with status (`loading`, `connected`,
`exited`, `reconnecting`), a snapshot followed by streamed output, input and
resize commands, and a New terminal action.

Test runners: Angular app specs under `src/frontend/src/app/**` run through
`npm run test:frontend -- '<path>'`; `src/ui/**/*.spec.ts` is not in the
current test discovery (TICKET-20-12-2026-04), so task Angular specs belong
under `src/frontend/src/app/` beside the new component/service.
