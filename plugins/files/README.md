[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-files

Codex-style @path workspace references for the decaf harness: bounded workspace path search without injecting file content

![Licence](https://img.shields.io/github/license/decaf-ts/harness.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/harness?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/harness?style=plastic)

[![Build & Test](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/harness.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/harness.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/harness.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/harness.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/harness.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/harness.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-files.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

Codex-style @path workspace references for the decaf harness: bounded workspace path search without injecting file content

Codex-style `@path` workspace references for the decaf harness composer. The
plugin searches the configured workspace without sending file content to the
model: it returns bounded path metadata to the picker and marks validated
references at the agent boundary as existence-only
`<workspace-reference path="…" kind="file|directory" />` markers.

Ported from the at-file capability (audited CLEAN in SAA-2008) as a
harness-internal plugin package.

## Activation

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest (`./lib/esm/index.js`, manifest id `files`). The plugin is on by
default (`DEFAULT_ENABLED_PLUGINS`); `PLUGINS__DISABLED__0=@decaf-ts/harness-files`
turns it off. The default `source` loading mode reads the built package from
`plugins/files` in place, so no npm-workspace symlink is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot the web server (the plugin is already on by default)
HARNESS__TOOLS__WORKSPACE_ROOT=/path/to/workspace \
node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead; see
[plugin loading modes](../../workdocs/plugin-loading-modes.md).

## Services and HTTP surface

| Surface | Description |
|:--|:--|
| `harness-files-search` (`FileSearchService`) | Bounded workspace walk (`maxIndexedFiles`, `ignoreDirs`, exact/regex file filters) over the server-configured workspace root. |
| `harness-files-settings` (`FilesSettingsService`) | Persisted singleton settings row: `enabled`, `ignoreFiles`, `workspaceIgnoreFiles`, `ignorePastedMentions`, `excludedPatterns`, `compactFolders`, `gitGutter`, `pinnedApps`, `openInPlace`, `askUnsaved`. |
| `GET /files/search?sessionId=` | `{ files: { path, relative, kind }[], truncated }`. The optional session must exist; no client agent/workspace identity is trusted. |
| `GET /workspaces/:workspaceId/files/search` | Workspace search: required `q`, repeatable `exclude`, `hidden=false`, `gitignore=true`; budgets: 512 matches, 100000 entries, 30 s timeout (503). |
| `WorkspaceFolder` updates (`/updates`, not a route of the plugin) | A folder of a workspace as a source of `harness-update-sources`; item `[workspaceId, dir]`. The update says only that the folder changed; at most 1024 watched folders per workspace. |
| `FilesExtra` updates (`/updates`, not a route of the plugin) | The install job of the extras as a source of `harness-update-sources`; one item, `all`. Each change carries the whole job as a piece; the screen reads the present job by `GET /files/extras/job`. |
| `GET /workspaces/:workspaceId/files/download?path=` | Confined attachment download up to `files.download.maxBytes` (32 MiB), with `nosniff`, sandbox CSP and `no-store`. |
| `POST /files/open` | Confined open/reveal; body `{ workspaceId, path, action }` uses the loopback rule and returns a workspace-relative path. |
| `GET /files/settings` | Resolved settings. |
| `PUT /files/settings` | One `{ field, value }` update; returns the resolved settings. |

### Workspace writes and extras

`/workspaces/:workspaceId/files/` also serves `tree`, `content` (read, page,
save), `create`, `rename`, `delete` and `upload`, all through
`backend/confined-files.ts`: the folder is opened, proved to be inside the
workspace and then used by name (`/proc/self/fd/<fd>/<name>`). Without `/proc`
it is resolved before and after the work and any difference is refused, a weaker
window. `/files/extras` installs the optional viewers into
`<harness home>/externals/files` (`GET /files/extras/job` is the present install
job), and `/files/sessions/:sessionId/quotes` keeps the composer chips.

### Download confinement

`GET /workspaces/:workspaceId/files/download` resolves a link first and
refuses a target outside the workspace, then opens the lexical path (or the
resolved target of a link) with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` and serves
bytes only from that opened handle; the path is never re-opened after the proof. The handle must be
a regular file that is not deleted (`nlink > 0`).

On Linux with procfs mounted, the route proves the opened handle itself by
reading `/proc/self/fd/<fd>` after the open, requiring that canonical path to
be inside the fresh canonical workspace root, not ending in ` (deleted)`, and
matching the handle's `dev`/`ino` on a fresh `stat`. A parent directory or
final file swapped for a symlink around the open still answers `403` with no
bytes.

On platforms without `/proc` (or Linux without procfs), the route falls back to
resolving the canonical root and target, checking them against the handle
`dev`/`ino`, then running the same resolution a second time and refusing on
any difference in root, target, `dev` or `ino`. This fallback is weaker: a
parent directory swapped between the `realpath` and `stat` of one resolution
and restored before the second can still race. Only the Linux `/proc/self/fd`
proof closes that window; the fallback is a documented limitation for hosts
without procfs.

## Boundary behavior

- Scans only `role: "user"` message text for `@[^\s@]+` tokens, deduplicated in
  first-seen order.
- Resolves each token inside the workspace root; missing or escaping paths stay
  plain prose.
- Appends XML-escaped, existence-only reference markers to the request on every
  step (not persisted), so tool output can never forge a reference.
- Pasted `@` tokens carry a U+2060 marker; when `ignorePastedMentions` is on
  they are stripped and never treated as references.

## Configuration (`files` group)

| Key | Default | Meaning |
|:--|:--|:--|
| `files.search.enabled` | `true` | Enable the search service and endpoint. |
| `files.search.maxIndexedFiles` | `5000` | Hard cap per index pass; the result reports `truncated`. |
| `files.search.ignoreDirs` | built-in list | Directory basenames skipped by the walk. |
| `files.mentions.enabled` | `true` | Install the `agent/request` reference rewrite. |
| `files.mentions.ignorePastedMentions` | `true` | Boundary half of the pasted-token policy. |
| `files.surface.enabled` | `true` | Mount `/files`. |
| `files.open.enabled` | `true` | Enable `POST /files/open`. |
| `files.open.dryRun` | `false` | Validate and return a receipt without launching a process. |
| `files.download.maxBytes` | `33554432` | Largest workspace file the download route serves (32 MiB). |

## Angular surface

The plugin-owned UI is exported as `@decaf-ts/harness-files/ui` from
`src/ui/public-api.ts`: `HarnessWorkspaceFilesTab` (the host-agnostic workspace files
tab), the sandboxed document frame (`DcfHarnessFileFrameComponent`), its pure
helpers, and the transport seam (`WORKSPACE_FILES_TRANSPORT` with
the default `DcfHarnessWorkspaceFilesService`, `provideWorkspaceFilesTransport`,
and the optional `WORKSPACE_FILES_CHAT`, `WORKSPACE_FILES_TABS` and
`WORKSPACE_FILES_EXTRAS` (which has a root default)). The tab consumes inputs `workspaceId`,
`workspacePath`, `focusRequest`, `openRequest`, `savedState` and
`saveState`; `FilesPlugin` declares it as the right-panel tab `files.panel` (host
inputs `workspaceId`, `workspacePath`, `savedState`,
`saveState`; `Mod+P` shortcut; a tab with unsaved text is marked), and
`provideHarnessFiles()` (`ui/shell`) provides `WORKSPACE_FILES_CHAT`,
`WORKSPACE_FILES_TABS` and the mermaid engine of the generated UI, with the plugin
on or off. The "File mentions" settings group is `FILES_SECTION`. Its search preferences persist in
`localStorage` key `dcf-harness-workspace-files-search.v1` per workspace root.
When `files/tree` answers `404` while `files/list` works, the tab keeps the
tree and file view and hides search, reveal, add-to-chat, download and save-as.

The `@path` picker UI is in this plugin's `src/ui/undrawn/` and is exported by
`@decaf-ts/harness-files/ui`: `ngx-decaf-harness-at-file-composer` (wraps
`ngx-decaf-harness-chat-composer`), `ngx-decaf-harness-at-file-picker`,
`ngx-decaf-harness-at-file-dock`, and `ngx-decaf-harness-at-file-settings`, plus `AtFileService`
(30 s index cache) and the pure ranking/token utilities.

## Deliberate gaps

Directory segment navigation with ArrowRight is not ported. The host open
path is exposed as `POST /files/open`; it accepts a workspace-relative path
plus `open` or `reveal`, confines the target to the configured workspace
root (lexical and realpath), and launches the platform opener detached. See
`harness/PARITY.md` for the full mapping.


### How to Use

`@decaf-ts/harness-files` is a `plugins/*` npm-workspace package. Build it, then
boot the harness; it is on by default. The default `source` loading mode reads
the built package from its own folder in place, so no npm-workspace symlink and
no `node_modules` staging copy is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with the default plugins
node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead.
`PLUGINS__MODE=auto` (the default) resolves to `source` when a compiled-source
root or plugin directory is configured. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) for the full
matrix and the [plugin catalog](../../workdocs/plugin-catalog.md) for what every
first-party plugin contributes.

See the [harness usage guide](../../workdocs/5-HowToUse.md) for configuration,
HTTP surface, and the full plugin lifecycle.


### Related

[![Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=harness)](https://github.com/decaf-ts/harness)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)



#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/harness/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](../../workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](../../workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

By developers, for developers...

