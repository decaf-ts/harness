# AGENTS.md - open-in-app

Open-in-app plugin package (`@decaf-ts/harness-open-in-app`, manifest id `open-in-app`,
plugin API 2). It discovers the editors, terminals and file managers installed
on the machine, serves their own icons and launches a discovered application in
a registered workspace folder.

## Boundaries

- `src/shared/` holds the pure wire contracts (`OpenInApp`,
  `OpenInAppsResponse`, `OpenInAppLaunchRequest`, `OpenInAppLaunchResponse`,
  `OpenInAppIcon`, `OpenInAppTransport`) and the `OpenInAppError` hierarchy. It
  imports no host folder.
- `src/backend/` holds machine discovery (`discovery.ts`,
  `linux.desktop.ts`, `macos.apps.ts`, `windows.apps.ts`), icon resolution
  (`icons.ts`), launch-spec building (`launch-spec.ts`), the detached launcher
  (`launcher.ts`), the loopback decision (`loopback.ts`), `OpenInAppService`
  and `OpenInAppController`. Backend code must not import `src/backend/server`,
  `src/frontend` or `src/ui`; discovery probes stay injectable.
- `src/ui/` is the plugin's own screen: the split button
  (`components/button/`, `DcfHarnessOpenInAppButtonComponent`), its pure model
  rules (`helpers/apps.ts`), the transport (`transport/open-in-app.client.ts`,
  its token and provider), the texts (`i18n/`), the panel `open-in-app.action`
  that asks for the slot `workspace.topbar.action` (`panels.ts`), and
  `OpenInAppPlugin` (`plugin.ts`, light entry `shell.ts`). `ui/` imports
  `shared/`, never `backend/` nor `src/frontend`; the light entry imports no
  component.
- Do not import host internals. Use `@decaf-ts/*` packages only. Every
  registration goes through `ctx.effect(...)`. Failures are `OpenInAppError`
  subclasses (never raw `Error`), and services use `@service(...)` with
  `logCtx(...)`.
- The named editor and terminal products are verification fixtures only; never
  add a product allowlist. Any installed editor or terminal classified by the
  desktop entry categories, bundle category or shortcut/executable name
  appears.

## Surface

- `GET /open-in-app/apps` returns `{ apps: [{ id, name, kind, icon }] }` in menu
  order (file manager, terminals, editors); `icon` is
  `/open-in-app/apps/<id>/icon` or `null`; no command, argv or path is exposed.
- `GET /open-in-app/apps/:id/icon` serves the app's own icon bytes with
  `image/png`, `image/svg+xml` or `image/x-icon`; unknown id or no resolvable
  icon answers `404`.
- `POST /open-in-app/launch` accepts exactly `{ workspaceId, appId }` and answers
  `201 { opened: true, appId, appName }`; unknown workspace `404`, undiscovered
  app `400`, malformed body `400`, launcher failure or missing folder `502`
  (`OpenInAppLaunchError` naming the application and reason).
- `POST /open-in-app/launch-path` accepts exactly `{ workspaceId, appId, path }`
  with a workspace-relative `path` (at most 4096 chars, no NUL, not absolute,
  no `..` segment) and answers `201 { opened: true, appId, appName }`; invalid
  body or path or undiscovered app `400`, non-loopback peer or realpath escape
  `403`, unknown workspace or missing entry `404`, launcher failure `502`. The
  file's absolute path replaces `%f`/`%F`/`%u`/`%U` in the launch spec and the
  application starts with the workspace root as working directory; no reply
  contains an absolute path. The canonical root and target are re-resolved and
  compared after discovery right before the spawn (a changed entry answers
  403); the external application still opens the path afterwards.

## Machine discovery sources

- Linux: `[Desktop Entry]` files in `$XDG_DATA_HOME/applications`,
  `$XDG_DATA_DIRS/applications`, the flatpak export directories
  (`~/.local/share/flatpak/exports/share/applications`,
  `/var/lib/flatpak/exports/share/applications`), the snap desktop directory
  (`/var/lib/snapd/desktop/applications`) and the JetBrains Toolbox
  directories. Categories decide the kind: `TerminalEmulator` -> `terminal`;
  `Development`, `IDE` or `TextEditor` -> `editor`; `FileManager` or the
  `inode/directory` mimeapps default -> `file-manager`. `Hidden=true`,
  `NoDisplay=true` and unresolved `TryExec` entries are skipped and the user
  data directory wins over system duplicates.
- macOS: `.app` bundles in `/Applications`, `/System/Applications` and
  `~/Applications`; `Info.plist` supplies name, bundle id, category and icon.
- Windows: Start Menu `.lnk` shortcuts under `%APPDATA%` and `%PROGRAMDATA%`
  `Microsoft\Windows\Start Menu\Programs`, plus `App Paths` entries.

Discovered ids are server-derived and match `/^[a-z0-9][a-z0-9._-]{0,127}$/`.

## Rules

- Local-only: `POST /open-in-app/launch` refuses any peer socket address that is
  not loopback (`127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1`,
  `::ffff:127.0.0.1`) with `403` before any workspace lookup or launcher call;
  proxy headers are ignored.
- The persisted `Settings.values.workspace.defaultEditor` key stores a
  discovered editor id or `null`; it lives in the shared workspace settings
  group, not in a plugin settings row.
- Tests: `tests/unit/plugins/open-in-app/**/*.test.ts` and
  `tests/integration/server/open-in-app-plugin.test.ts`.
