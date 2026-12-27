### Description

Codex-style @path workspace references for the decaf harness: bounded workspace path search without injecting file content

Codex-style `@path` workspace references for the decaf harness composer. The
plugin searches the configured workspace without sending file content to the
model: it returns bounded path metadata to the picker and marks validated
references at the agent boundary as existence-only
`<workspace-reference path="…" kind="file|directory" />` markers.

Ported from upstream `dsh-at-file` 0.7.0 (audited CLEAN in SAA-2008) as a
harness-internal plugin package.

## Activation

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest (`./lib/esm/index.js`, manifest id `files`). Activation is
allowlist-only. The default `source` loading mode reads the built package from
`plugins/files` in place, so no npm-workspace symlink is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-files \
HARNESS__TOOLS__WORKSPACE_ROOT=/path/to/workspace \
node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead; see
[plugin loading modes](../../workdocs/plugin-loading-modes.md).

## Services and HTTP surface

| Surface | Description |
|:--|:--|
| `harness-files-search` (`FileSearchService`) | Bounded workspace walk (`maxIndexedFiles`, `ignoreDirs`, exact/regex file filters) over the server-configured workspace root. |
| `harness-files-settings` (`FilesSettingsService`) | Persisted singleton settings row: `enabled`, `ignoreFiles`, `workspaceIgnoreFiles`, `ignorePastedMentions`. |
| `GET /files/search?sessionId=` | `{ files: { path, relative, kind }[], truncated }`. The optional session must exist; no client agent/workspace identity is trusted. |
| `GET /files/settings` | Resolved settings. |
| `PUT /files/settings` | One `{ field, value }` update; returns the resolved settings. |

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

## Angular surface

The reusable UI lives in `plugins/files/src/ui/undrawn/` (`@decaf-ts/harness-files/ui`):
`ngx-decaf-harness-at-file-composer` (wraps `ngx-decaf-harness-chat-composer`),
`ngx-decaf-harness-at-file-picker`, `ngx-decaf-harness-at-file-dock`, and
`ngx-decaf-harness-at-file-settings`, plus `AtFileService` (30 s index cache) and the
pure ranking/token utilities.

## Deliberate gaps

Directory segment navigation with ArrowRight is not ported. The host open
path is exposed as `POST /files/open`; it accepts a workspace-relative path
plus `open` or `reveal`, confines the target to the configured workspace
root (lexical and realpath), and launches the platform opener detached. See
`harness/PARITY.md` for the full mapping.
