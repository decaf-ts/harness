# AGENTS.md — `@decaf-ts/harness-files`

## Purpose

Harness-internal plugin package (`harness/plugins/files`) porting the
audit-required capability surface of upstream `dsh-at-file` 0.7.0 (SAA-2008
verdict: CLEAN). It lets the web composer reference workspace paths with
`@path` tokens while sending only the path and kind to the model — never file
content. It loads through `PluginLoaderService` from the v2
`decaf.plugin` manifest (`apiVersion: 2`, `id: "files"`,
`entry: "./lib/esm/index.js"`) and only when the package name is in the plugin
allowlist.

## Layout (v2, `shared`-first)

- `src/shared/` — the `@panel`-decorated `FilesSettings` model, pure contracts,
  defaults, environment config, errors, paste helpers, the exclusion-rule rules
  (`search-rules.ts`) and the workspace files wire contracts
  (`workspace-files.ts`). Imported by both the backend and the client.
- `src/backend/` — bounded walker (`files.ts`), mention rewrite (`mention.ts`),
  `FileSearchService` (picker index and workspace search), `FilesSettingsService`,
  `FileOpenService` (open/reveal/download), `FileWatchService` (non-recursive
  per-directory watches), `FilesController`, `FilesWorkspaceController`, and the
  `filesBundle` registration for the imperative seams.
- `src/ui/` — the plugin-owned Angular UI entry (`@decaf-ts/harness-files/ui`):
  the shared model re-export for the contribution plane, `HarnessWorkspaceFilesTab`
  (`components/harness-workspace-files-tab/`), pure helpers (`helpers/`), and the
  transport seam (`transport/`: `WORKSPACE_FILES_TRANSPORT` with the default
  `DcfHarnessWorkspaceFilesService`, `provideWorkspaceFilesTransport`, and the
  optional `WORKSPACE_FILES_CHAT`). It imports no host service.
- Root-level `contracts.ts`, `defaults.ts`, `errors.ts`, `files.ts`,
  `mention.ts`, `paste.ts`, `config.ts`, `models/`, `services/`, `http/`, and
  `bundle.ts` are thin re-export shims kept for existing deep-import consumers
  (the client `plugins.page` and the harness test tree); new code imports the
  `shared/`/`backend/` roots directly.

## Contributions

- The `@panel({ id: "files.settings", slot: "sidebar", … })` decorator on
  `FilesSettings` is the plugin's client contribution; the loader v2 entry scan
  publishes it to the server catalog, and the shared model is what the client
  model renderer shows.
- `filesBundle` is the escape hatch for what is not metadata: registering the
  persisted `FilesSettings` model, the `agent/request` serial rewrite, the
  `/files` controller and `FilesWorkspaceController`. Every registration is
  pushed through `ctx.effect`, so a disable unwinds all of it.
- The workspace files routes are mounted at `/workspaces`: `GET
  :workspaceId/files/search`, `GET :workspaceId/files/changes` (SSE, at most 64
  named directories and 8 streams per workspace) and `GET
  :workspaceId/files/download` (up to `files.download.maxBytes`, 32 MiB).
  `POST /files/open` also accepts `workspaceId` for a confined per-file open or
  reveal; `POST /open-with/launch-path` belongs to the open-with plugin.
- The app registers the right-panel entry `files.panel` in
  `src/frontend/src/app/plugins/files-panel.registration.ts` with host inputs
  `workspaceId`, `workspacePath`, `defaultEditor` and `shortcut: "Mod+P"`.

## Boundaries

- Owns the files plugin's services, settings model, controllers, mention
  rewrite, bounded walker, config, errors, workspace files routes, and its
  Angular workspace files tab plus transport seam.
- Does not own the harness seams it consumes (`BundleContext`, `EventBus`,
  `ToolRegistry`, `SessionLogService`, the `agent/request` hook). The core
  `@path` picker/dock/settings widgets remain in `src/ui/files` of the harness
  (`@harness/files`); the workspace files tab lives in this package's `src/ui/`.
- `harness/upstream/plugins/**` is reference-only. Never modify it, never
  import from it, and never reference `upstream/` from shipped code.
- Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when
  this package changes.

## Security invariants (binding, from SAA-2008)

- The model receives existence-only `<workspace-reference path kind />`
  markers. Only `role: "user"` text is scanned, every attribute is XML-escaped,
  and tokens are confined to the configured workspace root.
- The workspace root comes from the server configuration. No client-supplied
  agent/workspace identity is trusted; a supplied `sessionId` must exist.
- Directory symlinks are indexed but not descended outside the canonical root
  (audit F-1). Regex file filters are length-capped and nested-quantifier
  patterns are rejected (audit F-2).
- Download opens with `O_NOFOLLOW | O_NONBLOCK` and serves only from that
  handle. On Linux it proves the handle itself via `/proc/self/fd/<fd>`: the
  canonical opened path must be inside the fresh canonical root, not deleted,
  regular and match the handle `dev`/`ino` on a fresh `stat`. Without `/proc`
  it falls back to two identical canonical resolutions compared on root,
  target, `dev` and `ino`, refusing on any difference; that fallback has a
  documented weaker race window (see the README). Swapped links answer 403 with
  no bytes. `POST /files/open` re-resolves the canonical target right before the
  launch; the external opener opens the path afterwards, so the check-to-open
  window belongs to that program.
- No `eval`, no `new Function`, no schemastery, no network calls, no secret
  reads; schemas stay in code.

## Conventions

- Every service is a core `@service("harness-files-…")` class extending
  `Service`; every public method takes trailing contextual args and resolves
  `logCtx(...)`. No `console.*`.
- All failures are `BaseError` subclasses from `src/shared/errors.ts`.
- Settings are one persisted singleton row (`FilesSettings`); `@pk()` alone for
  the id, `@prop()` otherwise, and every array-typed property also carries
  `@list(...)` whose accepted types match the elements — `@list([String, Object])`
  for `string | object` arrays. The fs adapter rejects array columns without
  `@list`, and `@list(() => Object)` alone rejects string entries.
- Config is `Environment.accumulate` under the `files` group.

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.

## Panel/slot model and SDK location

- A panel targets a host slot through `PanelContribution.slot`; there is no
  `@slot` decorator. The validated panel→slot and slot-control model (add /
  replace / remove / order / width / weight, contribution keys, precedence and
  known gaps) is `PARITY.md` §4.3 and `src/plugins/AGENTS.md` "Panels, slots,
  and cross-plugin extension".
- Authoring helpers live in the workspace SDK at `harness/harness-plugin-sdk`
  (`@decaf-ts/harness-plugin-sdk`); this package's v2 manifest entry now points
  at the `build-scripts` ESM output (`./lib/esm/index.js`).
