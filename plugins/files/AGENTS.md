# AGENTS.md — `@decaf-ts/harness-files`

## Purpose

Harness-internal plugin package (`harness/plugins/files`) porting the
audit-required capability surface of the at-file capability (SAA-2008
verdict: CLEAN). It lets the web composer reference workspace paths with
`@path` tokens while sending only the path and kind to the model — never file
content. It loads through `PluginLoaderService` from the v2
`decaf.plugin` manifest (`apiVersion: 2`, `id: "files"`,
`entry: "./lib/esm/index.js"`) and only when the package name is in the plugin
allowlist.

## Layout (v2, `shared`-first)

- `src/shared/` — the `@panel`-decorated `FilesSettings` model, pure contracts,
  defaults, environment config, errors, paste helpers, the exclusion-rule rules
  (`search-rules.ts`), the excluded-pattern matcher, the fixed extras list with
  pinned SHA-512 values (`extras.ts`), quote and workspace-files wire types.
  Imported by both the backend and the client.
- `src/backend/` — bounded walker (`files.ts`), mention rewrite (`mention.ts`),
  `ConfinedFiles` and `text-encoding` (proved-folder reads and saves),
  `extra-archive` (pinned download and archive reading), `FileSearchService`,
  `FileTreeService`, `FileContentService`, `FileMutationService`,
  `FileUploadService`, `FileWatchService`, `FilePreviewService`,
  `FilesExtrasService`, `FileQuotesService`, `FileOpenService`,
  `FilesSettingsService`, the HTTP controllers (`FilesController`,
  `FilesWorkspaceController`, `FilesExtrasController`, `FilesQuotesController`,
  `FilesPreviewController`, `FilesSettingsController`) and the `filesBundle`
  registration for the imperative seams.
- `src/ui/` — the plugin-owned Angular UI entry (`@decaf-ts/harness-files/ui`):
  the shared model re-export for the contribution plane,
  `HarnessWorkspaceFilesTab` (`components/tab/`, which
  keeps the tree, view and upload inside it), `DcfHarnessFileEditorComponent`
  (`components/editor/`, drawn over the shared `ngx-decaf-harness-text-editor` of the core plugin;
  it keeps the draft, save, quotes, revealed lines and scroll memory, and `provideHarnessFiles()`
  answers `HARNESS_EDITOR_LANGUAGES` with the `languages` extra), `DcfHarnessFileFrameComponent`
  (`components/frame/`, `sandbox="allow-scripts"` document frame
  for Word, PowerPoint, spreadsheets and rich PDF), `DcfHarnessFilesExtrasComponent`
  (`components/extras/`, the extras list shown under the Files
  settings form), pure helpers (`helpers/`: tree and grammars,
  document frame protocol, drafts, uploads, markdown media, search preferences)
  and the transport seams (`transport/`: `WORKSPACE_FILES_TRANSPORT`,
  `WORKSPACE_FILES_EXTRAS`, optional `WORKSPACE_FILES_CHAT` and
  `WORKSPACE_FILES_TABS`). `FilesPlugin` (`plugin.ts`, `panels.ts`) declares the
  tab and the file tree of the Workspace side menu (the same component with `treeOnly`), `provideHarnessFiles()` (`provide.ts`, `services/`) answers the chat, other
  plugins and the generated UI with the plugin on or off, `FILES_SECTION`
  (`helpers/settings-section.ts`) is the settings group, texts are in `i18n/`. The chat service
  (`services/chat.service.ts`) reads the open conversation through `HARNESS_WORKSPACE_PAGE`,
  the contract the application binds to `WorkspaceService`.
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
  :workspaceId/files/tree`, `.../search`, `.../changes` (SSE, at most 64 named
  directories and 64 streams per workspace), `.../download` (up to
  `files.download.maxBytes`, 32 MiB), `GET/PUT .../content`,
  `GET .../content/page`, `POST .../create`, `.../rename`, `.../delete` and
  `.../upload`. Extras live under `/files/extras*` (`GET /files/extras/job`
  answers the present install job) and quote chips under
  `/files/sessions/:sessionId/quotes` (`SessionQuotes` rows leave on
  `workspace/session-deleted` through `FileQuotesService.deleteSession`); `PUT/GET /files/settings` stays always
  mounted; `POST /files/open` also accepts `workspaceId`; the preview ticket
  route is `/files-preview/:ticket/<path>` (`POST .../files/preview` issues it);
  `POST /open-in-app/launch-path` belongs to the open-in-app plugin. The install
  job is the `FilesExtra` update item `all` (`updates/FilesExtraSource.ts`): each
  change travels as a piece of the updates entry, and the screen reads the job
  by its route.
- The Files settings section renders the existing `FilesSettings` model through
  the shared renderer and shows `DcfHarnessFilesExtrasComponent` below the form.
  `openInPlace` defaults to off (one right-panel tab per file); on, a file opens
  in place inside the Files tab.
  `splitView` defaults to on: a file clicked in the tree tab opens in a pane at its
  right when there is room (a pane beside, or 560 px).
- The right-panel entry `files.panel` is a `@panel` of `src/ui/panels.ts`, with host inputs
  `workspaceId`, `workspacePath` and `shortcut: "Mod+P"`.

## Boundaries

- Owns the files plugin's services, settings model, controllers, mention
  rewrite, bounded walker, config, errors, workspace files routes, and its
  Angular workspace files tab plus transport seam.
- Does not own the harness seams it consumes (`BundleContext`, `EventBus`,
  `ToolRegistry`, `SessionLogService`, the `agent/request` hook). The `@path`
  picker, dock and settings widgets live under `src/ui/undrawn/` and are exported
  by `@decaf-ts/harness-files/ui`; the `@path` helpers and types live in
  `plugins/core/src/ui/mentions` (`@decaf-ts/harness-core/ui/common`); the workspace
  files tab lives in `src/ui/components/tab/`.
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
- Writes happen only inside a registered workspace, on a user action, through
  `backend/confined-files.ts` (the proved folder). No tool is registered for
  them. Without `/proc` the folder is checked before and after the work, a weaker
  window.
- No `eval`, no `new Function`, no schemastery, no secret reads; schemas stay in
  code. No network call except the download of an extra, started by a user of
  this machine, from `registry.npmjs.org` and `cdn.sheetjs.com`, without
  redirects and compared with a pinned SHA-512 before it is opened.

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
  known gaps) is `PARITY.md` §4.3 and `src/backend/plugins/AGENTS.md` "Panels, slots,
  and cross-plugin extension".
- Authoring helpers live in the workspace SDK at `harness/harness-plugin-sdk`
  (`@decaf-ts/harness-plugin-sdk`); this package's v2 manifest entry now points
  at the `build-scripts` ESM output (`./lib/esm/index.js`).
