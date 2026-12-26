# @decaf-ts/harness-open-in-app

Open-in-app plugin for the decaf harness: a default-enabled v2 plugin that
discovers the applications installed on the machine, renders a split button at
the top right of the Workspace screen and adds the **Default editor** choice to
Settings > Workspace.

The plugin owns its screen in `src/ui`, exported as `@decaf-ts/harness-open-in-app/ui`
(light entry `@decaf-ts/harness-open-in-app/ui/shell`): the split button
(`DcfHarnessOpenInAppButtonComponent`) given to the slot `workspace.topbar.action`, its
`OpenInAppClient` transport and its en/pt texts. The Workspace settings ask the same
client for the editors of this computer.

## Routes

| Route | Body | Response |
| --- | --- | --- |
| `GET /open-in-app/apps` | none | `200 { apps: [{ id, name, kind, icon }] }` ordered file manager, terminals, editors; `icon` is `/open-in-app/apps/<id>/icon` or `null` |
| `GET /open-in-app/apps/:id/icon` | none | `200` image bytes (`image/png`, `image/svg+xml` or `image/x-icon`), or `404` for an unknown id or no resolvable icon |
| `POST /open-in-app/launch` | `{ workspaceId, appId }` only | `201 { opened: true, appId, appName }`; `400` invalid body or undiscovered app, `403` non-loopback peer, `404` unknown workspace, `502` launcher failure or unavailable folder |
| `POST /open-in-app/launch-path` | `{ workspaceId, appId, path }` only | `201 { opened: true, appId, appName }`; `400` invalid body, path or undiscovered app, `403` non-loopback peer or path escaping the workspace, `404` unknown workspace or missing entry, `502` launcher failure |

No command, argument, cwd or path ever crosses the wire: the request carries a
server-discovered application id, and the plugin re-discovers the machine on
every request (no cache).

## Machine discovery

The editor and terminal lists come from the machine, never a fixed catalog.
Each application is classified by its own metadata and shown with its own
display name and icon:

- **Linux** — `[Desktop Entry]` files from `$XDG_DATA_HOME/applications`,
  `$XDG_DATA_DIRS/applications`, the flatpak export directories
  (`~/.local/share/flatpak/exports/share/applications`,
  `/var/lib/flatpak/exports/share/applications`), the snap desktop directory
  (`/var/lib/snapd/desktop/applications`) and the JetBrains Toolbox
  directories (`~/.local/share/JetBrains/Toolbox` and generated
  `~/.local/share/applications/jetbrains-*.desktop` entries). `Categories`
  decide the kind: `TerminalEmulator` -> `terminal`; `IDE` -> `editor`
  (plain `Development` or `TextEditor` is not enough); `FileManager` or the
  `inode/directory` mime default in `mimeapps.list` -> `file-manager`. `Hidden=true`, `NoDisplay=true` and
  unresolved `TryExec` entries are skipped; the user data directory wins over
  system duplicates. Entries of one kind that start the same program (ignoring
  an `env VAR=value` prefix; a bare command matches a path ending in the same
  name; flatpaks compare by application id) are listed once, the first in menu
  order. `Icon=` resolves through the icon theme and pixmap paths.
- **macOS** — `.app` bundles in `/Applications`, `/System/Applications` and
  `~/Applications`; `Info.plist` `CFBundleDisplayName`/`CFBundleName`,
  identifier and `LSApplicationCategoryType` choose name and kind, and
  `CFBundleIconFile` (`.icns`, converted to PNG through `sips` when available)
  supplies the icon.
- **Windows** — Start Menu `.lnk` shortcuts under `%APPDATA%` and
  `%PROGRAMDATA%` `Microsoft\Windows\Start Menu\Programs` and `App Paths`
  entries; the shortcut/target display name and executable name choose the
  kind.

Discovered ids are server-derived, unique in the discovery result, and match
`/^[a-z0-9][a-z0-9._-]{0,127}$/`. Each app's own icon is served by the icon
route; the client falls back to a kind icon when `icon` is `null` or the icon
request fails.

The discovery kinds are `file-manager`, `terminal` and `editor`. When a launch
entry needs a terminal (`Terminal=true` in a Linux desktop entry), the launch
spec wraps it through the discovered terminal emulator; when none is installed
the launch fails with a `502` naming the application and reason.

## Default editor and local-only rule

Settings > Workspace stores one `workspace.defaultEditor` value: a discovered
editor id or `null`. The split button's main action opens that editor when it
is discovered and falls back to the discovered file manager otherwise.

`POST /open-in-app/launch` and `POST /open-in-app/launch-path` are loopback-only:
a peer socket address that is not `127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1` or
`::ffff:127.0.0.1` (or an absent address) is refused with `403` before any
workspace lookup or launcher call, even with a valid bearer token or proxy
headers. The REST bearer probe also runs first when `HARNESS__AUTH__TOKEN` is
configured.

`POST /open-in-app/launch-path` takes a workspace-relative `path` (non-empty, at
most 4096 characters, no NUL, not absolute and no `..` segment; refused with
`400` before resolution). The workspace root and the path's realpath must agree
on the root: a symlink leaving the workspace answers `403`, a missing entry or
unknown workspace `404`. The file's absolute path replaces `%f`/`%F`/`%u`/`%U`
in the launch spec and the application starts with the workspace root as its
working directory. No reply carries an absolute path.

## Develop

    npm --prefix plugins/open-in-app run build
    npm --prefix plugins/open-in-app run lint

Enablement: listed in `DEFAULT_ENABLED_PLUGINS`, so it activates on every boot
unless disabled (`PLUGINS__DISABLED__N=@decaf-ts/harness-open-in-app` or an
explicit `enabledPlugins` allowlist). Disabling it makes every `/open-in-app`
route answer `404` and hides the topbar action.
