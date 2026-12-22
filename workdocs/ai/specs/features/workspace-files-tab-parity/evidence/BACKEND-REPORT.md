# Backend lane report — workspace-files-tab-parity

Workdir `/home/demerson/development/pdm/harness`, branch `spec/terminal-plugin-owned-ui`, in place. Lane: backend (K0, A1, A2, A3, A4). Client slices U1 to U8 belong to the client lane.

## Slices and commits

| Slice | Commit | Summary |
| --- | --- | --- |
| docs | `7fb6a20` | Spec folder documents committed first (`plan.md`, `checks.md`, `REPORT.md`, `amendment-1.md`, `evidence/`). |
| K0 | `a306196` | `shared/search-rules.ts`, `shared/workspace-files.ts`, `shared/index.ts`, `tests/unit/plugins/files/search-rules.test.ts`. |
| A1 | `595d5f1` | Extended `indexWorkspace`, new `backend/workspace-search.ts`, `FileSearchService.workspaceSearch`, new `FilesWorkspaceController` with `GET /workspaces/:id/files/search`, bundle registration, `tests/unit/plugins/files/workspace-search.test.ts`, `tests/integration/server/files-workspace-search.test.ts`. |
| A2 | `edc625e` | New `FileWatchService` (`harness-files-watch`), `GET /workspaces/:id/files/changes` SSE, `FilesForbiddenError` / `FilesStreamLimitError`, `resolveRegisteredWorkspaceRoot` helper, `tests/unit/plugins/files/file-watch-service.test.ts`, `tests/integration/server/files-workspace-changes.test.ts`. |
| A3 | `a8f0e7c` | `files.download.maxBytes` config, `FileOpenService.download`, `GET /workspaces/:id/files/download` streaming route, `FilesTooLargeError`, `tests/integration/server/files-workspace-download.test.ts`. |
| A4 | `77baa84` | `POST /files/open` workspace branch (exact body, loopback first, strict path validation, relative reply), `POST /open-with/launch-path`, `buildLaunchSpec` `targetPath`, open-with docs, `tests/unit/plugins/files/open.test.ts`, `tests/unit/plugins/open-with/launch-spec.test.ts` C24, `tests/integration/server/files-workspace-open.test.ts` C23/C34. |

No push, no dependency install, no file under `src/core` or `src/server` changed, no AI attribution line. Client-lane work in `plugins/files/src/ui` and the client lane's edit to `plugins/files/src/shared/workspace-files.ts` were not touched, staged or committed by this lane.

## Proofs (verbatim)

Build before integration:

```
npm --prefix plugins/files run build
npm --prefix plugins/open-with run build
```

`Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/files tests/unit/plugins/open-with --runInBand --verbose`

```
    ✓ C18 watcher reports named directories only coalesces and closes on last unsubscribe (1996 ms)
    ✓ C13 exclusion rules normalize refuse and restore like dsh (4 ms)
    ✓ C9 search matches names and paths and never enters excluded or hidden directories (11 ms)
    ✓ C10 gitignore applies only inside a git repository (40 ms)
    ✓ C11 search enforces result entry and time budgets and never follows symlinks (100 ms)
    ✓ C24 reveal and launch-path argv per platform without a shell (5 ms)
Test Suites: 18 passed, 18 total
Tests:       81 passed, 81 total
```

`Run integration` (nine suites of checks.md):

```
PASS tests/integration/server/files-open.test.ts
PASS tests/integration/server/files-plugin-inactive.test.ts
PASS tests/integration/server/files-plugin-v2.test.ts
PASS tests/integration/server/files-workspace-changes.test.ts (6.775 s)
    ✓ C20 changes stream sends ready and change frames and answers 400 401 403 404 429 (662 ms)
PASS tests/integration/server/files-workspace-download.test.ts
    ✓ C25 download serves attachments with safe headers and refuses bad paths (19 ms)
PASS tests/integration/server/files-workspace-open.test.ts
    ✓ C23 per-file open routes confine the path and refuse non-loopback peers (65 ms)
    ✓ C34 existing file routes and open-with launch keep their contracts (28 ms)
PASS tests/integration/server/files-workspace-search.test.ts
    ✓ C12 search route validates input and answers 200 400 401 404 (49 ms)
PASS tests/integration/server/open-with-plugin.test.ts
PASS tests/integration/server/workspace-files-raw.test.ts
Test Suites: 9 passed, 9 total
Tests:       20 passed, 20 total
```

Typecheck at lane end: `npx tsc -p plugins/files/tsconfig.json --noEmit` exit 0; `npx tsc -p plugins/open-with/tsconfig.json --noEmit` exit 0; `npx tsc -p tsconfig.json --noEmit` exit 0.

Lint: `npx eslint plugins/files/src/backend plugins/files/src/shared plugins/open-with/src` exit 0. The full `Build:` eslint command fails only in the client lane's in-progress files under `plugins/files/src/ui` (prefer-const / unused-vars in `workspace-files.client.ts`, its spec and the moved component files); those are a neighbour's half-done work, not this lane's files. Rerun once the client lane commits.

## Deviations and flagged decisions

- `DECISION FLAGGED FOR REVIEW: added resolveRegisteredWorkspaceRoot to plugins/files/src/backend/workspace-root.ts (outside Files to change) vs duplicating requireRoot in search, watch, download and open` - one canonical helper for the four services; the registry error (404) propagates unchanged.
- `DECISION FLAGGED FOR REVIEW: workspace search matches directory entries from the walk (empty directories included) and always skips VCS metadata names (.git, .svn, .hg, .bzr, .jj, .sl); symlinks are neither listed nor followed vs only files plus inferred ancestor directories as dsh's ripgrep does` - the criteria speak of entry names and the walked tree; VCS names match dsh; links stay closed per C11.
- `DECISION FLAGGED FOR REVIEW: FileWatchService.configure({ watch }) seam for C18 handle/sharing proof vs spying on node:fs` - matches the existing injectable-seam pattern (`indexWorkspace` opener, `OpenWithService.configure`).
- `DECISION FLAGGED FOR REVIEW: POST /files/open with workspaceId runs the loopback rule before body validation (as open-with launch does) vs after validation` - C23 asks for 403 before any lookup; non-loopback malformed bodies answer 403.
- `DECISION FLAGGED FOR REVIEW: launch-path accepts a file or directory target (rejects other types) vs files only` - none of the criteria rejects a directory; the entry must resolve inside the workspace.
- `DECISION FLAGGED FOR REVIEW: git ls-files failures other than "not a repository" (exit 128) and no git binary behave as no filter with a warning vs failing the search` - door 1 only prescribes "no git or no repository: no filter"; the deadline still ends in 503.
- `DECISION FLAGGED FOR REVIEW: download keeps resolveOpenTarget's lexical escape 403 and does not apply the strict .. → 400 validator` - C25 expects 403 for escapes; door 4's 400 rules apply to the two open routes.
- `DECISION FLAGGED FOR REVIEW: C12/C20 invalid input raises FilesValidationError (400, message carries [FilesValidationError][400]) vs a HarnessError named ValidationError` - plugin errors must be subclasses from the plugin's `shared/errors.ts`; the timeout error is named `WorkspaceSearchTimeout` with code 503 as C11 states.

## Difficulties

- `tests/integration/server/files-workspace-changes.test.ts` needed a short settle (200 ms) after closing the eight concurrent streams so the server observed the disconnects before Jest checked open handles; without it Jest kept running on a lingering FSWatcher handle after the suite passed.
- A neighbour modified `plugins/files/src/shared/workspace-files.ts` (adding optional `apps?` to `IWorkspaceFilesTransport` for the client lane) while this lane ran; the file was left untouched by this lane's commits.
- `npx tsc -p tsconfig.json --noEmit` transiently failed on a neighbour's `SessionExportService.ts` (`fflate` type), then passed again once the neighbour committed; final run exit 0.

## Documented symbols

- `plugins/files/src/shared/search-rules.ts`: all new exports (`ExclusionRule`, `RuleInvalidReason`, `RulePathResult`, `WorkspaceSearchPreferences`, `DEFAULT_EXCLUDED_PATHS`, `normalizeRulePath`, `defaultRules`, `defaultSearchPreferences`, `addRule`, `removeRule`, `setRuleEnabled`, `enabledPaths`, `isDefaultRules`, `readSearchPreferences`, `changedSearchPreferences`, `isHiddenEntry`).
- `plugins/files/src/shared/workspace-files.ts`: all new wire interfaces (`WorkspaceFilesListEntry`, `WorkspaceFilesListResult`, `WorkspaceFilesText`, `WorkspaceFilesReadOptions`, `WorkspaceFilesSearchQuery`, `WorkspaceFilesSearchMatch`, `WorkspaceFilesSearchResult`, `WorkspaceFilesWatchHandlers`, `WorkspaceFilesRevealResult`, `WorkspaceFilesLaunchResult`), `WorkspaceFilesRequestError`, `IWorkspaceFilesTransport`, `WORKSPACE_FILES_*` constants.
- `plugins/files/src/shared/errors.ts`: `FilesForbiddenError`, `FilesTooLargeError`, `FilesStreamLimitError`, `WorkspaceSearchTimeoutError`.
- `plugins/files/src/shared/config.ts`: `FilesEnvironmentShape.download`, `FilesEnvironment`.
- `plugins/files/src/shared/contracts.ts`: `WorkspaceFileOpenRequest`.
- `plugins/files/src/backend/files.ts`: `IndexOptions` (new fields) and `indexWorkspace`.
- `plugins/files/src/backend/workspace-search.ts`: `WorkspaceSearchQuery`, `WorkspaceSearchParams`, `WorkspaceSearchLimits`, `WorkspaceSearchOptions`, `parseWorkspaceSearchParams`, `searchWorkspace`, `matchesWorkspaceSearchQuery`.
- `plugins/files/src/backend/workspace-root.ts`: `resolveRegisteredWorkspaceRoot`.
- `plugins/files/src/backend/services/FileSearchService.ts`: `workspaceSearch`.
- `plugins/files/src/backend/services/FileOpenService.ts`: `FileDownload`, `validateWorkspaceOpenBody`, `open`, `download`.
- `plugins/files/src/backend/services/FileWatchService.ts`: `FileWatchStream`, `FileWatchFn`, `FileWatchServiceOptions`, `normalizeWatchDirs`, `FileWatchService` (`configure`, `reset`, `openChanges`, `closeAll`).
- `plugins/files/src/backend/open.ts`: `validateWorkspaceRelativePath`, `decideLocalOnlyAccess`.
- `plugins/files/src/backend/http/FilesController.ts`: `open`.
- `plugins/files/src/backend/http/FilesWorkspaceController.ts`: class documentation, `search`, `download`, `changes`.
- `plugins/open-with/src/shared/contracts.ts`: `OpenWithLaunchPathRequest`.
- `plugins/open-with/src/backend/launch-spec.ts`: `BuildLaunchSpecOptions.targetPath`, `buildLaunchSpec`.
- `plugins/open-with/src/backend/services/OpenWithService.ts`: `validateLaunchPathBody`, `launchPath`, class summary.
- `plugins/open-with/src/backend/http/OpenWithController.ts`: `launchPath`, class summary.
- `plugins/open-with/README.md`, `plugins/open-with/AGENTS.md`: `launch-path` route and local-only rules.

## Tokens

- implementer (backend lane): not available

STATUS: DONE
