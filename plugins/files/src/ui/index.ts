/**
 * @module harness-files/ui
 * @description Client entry of the files plugin (`@decaf-ts/harness-files/ui`).
 * @summary Exports the workspace files tab, the transport token and provider
 * helper, the default HTTP client, the optional chat reference token, the
 * component theme and the shared contracts a host needs. It never imports
 * `backend/`.
 */
export { FilesSettings } from "../shared/models/FilesSettings";
export { HarnessWorkspaceFilesTab } from "./components/harness-workspace-files-tab/harness-workspace-files-tab.component";
export type {
  IHarnessWorkspaceFilesTabTheme,
} from "./components/harness-workspace-files-tab/theme";
export { harnessWorkspaceFilesTabTheme } from "./components/harness-workspace-files-tab/theme";
export { DcfHarnessWorkspaceFilesService } from "./transport/workspace-files.client";
export { WORKSPACE_FILES_CHAT } from "./transport/workspace-files-chat";
export type { WorkspaceFilesChat } from "./transport/workspace-files-chat";
export {
  WORKSPACE_FILES_TRANSPORT,
  provideWorkspaceFilesTransport,
} from "./transport/workspace-files.transport";
export type {
  IWorkspaceFilesTransport,
  WorkspaceFilesAppsResult,
  WorkspaceFilesLaunchResult,
  WorkspaceFilesListEntry,
  WorkspaceFilesListResult,
  WorkspaceFilesOpenWithApp,
  WorkspaceFilesReadOptions,
  WorkspaceFilesRevealResult,
  WorkspaceFilesSearchMatch,
  WorkspaceFilesSearchQuery,
  WorkspaceFilesSearchResult,
  WorkspaceFilesText,
  WorkspaceFilesWatchHandlers,
} from "../shared/workspace-files";
export { WorkspaceFilesRequestError } from "../shared/workspace-files";
export {
  SEARCH_PREFERENCES_STORAGE_KEY,
  readWorkspaceSearchPreferences,
  writeWorkspaceSearchPreferences,
} from "./helpers/search-preferences";
export {
  NAVIGATOR_DEFAULT_WIDTH,
  NAVIGATOR_MIN_WIDTH,
  NAVIGATOR_STEP,
  navigatorGeometry,
  navigatorLayoutMode,
} from "./helpers/navigator-layout";
export type {
  NavigatorGeometry,
  NavigatorLayoutMode,
} from "./helpers/navigator-layout";
export {
  classifyFilesError,
  fileIconName,
  highlightParts,
  levelState,
  matchRanges,
  orderEntries,
  visibleEntries,
} from "./helpers/files-tree";
export type {
  FilesTreeDirectoryRecord,
  FilesTreeError,
  FilesTreeIcon,
  FilesTreeLevelState,
  HighlightPart,
  MatchRange,
} from "./helpers/files-tree";
