/**
 * @module harness-files/ui
 * @description Client entry of the files plugin (`@decaf-ts/harness-files/ui`).
 * @summary Exports the workspace files tab, the transport token and provider
 * helper, the default HTTP client, the optional chat reference token, the
 * component theme and the shared contracts a host needs. It never imports
 * `backend/`.
 */
export { FilesSettings } from "../shared/models/FilesSettings";
export { filesFormValues, filesSettingsUpdates } from "../shared/settings-form";
export { HarnessWorkspaceFilesTab } from "./components/harness-workspace-files-tab/harness-workspace-files-tab.component";
export type {
  IHarnessWorkspaceFilesTabTheme,
} from "./components/harness-workspace-files-tab/theme";
export { harnessWorkspaceFilesTabTheme } from "./components/harness-workspace-files-tab/theme";
export { DcfHarnessWorkspaceFilesService } from "./transport/workspace-files.client";
export { DcfHarnessFileEditorComponent } from "./components/harness-file-editor/harness-file-editor.component";
export type { FileEditorContent } from "./components/harness-file-editor/harness-file-editor.component";
export { DcfHarnessFilesExtrasComponent } from "./components/harness-files-extras/harness-files-extras.component";
export type {
  IDcfHarnessFilesExtrasTheme,
  IFilesExtraRow,
} from "./components/harness-files-extras/theme";
export { dcfHarnessFilesExtrasTheme } from "./components/harness-files-extras/theme";
export { WORKSPACE_FILES_CHAT } from "./transport/workspace-files-chat";
export { isFileUnsaved, moveFileText } from "./helpers/file-buffers";
export { WORKSPACE_FILES_TABS } from "./transport/workspace-files-tabs";
export type { WorkspaceFilesTabs, WorkspaceFilesTarget } from "./transport/workspace-files-tabs";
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
export { WorkspaceFilesRequestError, dominantEol } from "../shared/workspace-files";
export type {
  WorkspaceFilesContent,
  WorkspaceFilesCreated,
  WorkspaceFilesEncoding,
  WorkspaceFilesEol,
  WorkspaceFilesGitBlame,
  WorkspaceFilesGitCode,
  WorkspaceFilesGitLines,
  WorkspaceFilesGitStatus,
  WorkspaceFilesPage,
  WorkspaceFilesPathResult,
  WorkspaceFilesSaveResult,
  WorkspaceFilesTreeEntry,
  WorkspaceFilesTreeResult,
  WorkspaceFilesUploadResult,
} from "../shared/workspace-files";
export type { AtFileSettings, AtFileSettingsUpdate } from "../shared/contracts";
export {
  compileExcludedPatterns,
  excludedPatternProblem,
} from "../shared/excluded-patterns";
export type { ExcludedPatternProblem } from "../shared/excluded-patterns";
export { FILES_EXTRAS } from "../shared/extras";
export {
  linesOfSelection,
  QUOTE_SELECTION_LIMIT,
  QUOTE_STORE_CAP,
  quoteHeader,
  quoteText,
  quoteWhere,
} from "../shared/quotes";
export type { FileQuote, FileQuoteKind, QuoteLines } from "../shared/quotes";
export type {
  FilesExtraId,
  FilesExtraJob,
  FilesExtraModule,
  FilesExtraRemoval,
  FilesExtraState,
  FilesExtraSummary,
  IFilesExtrasTransport,
} from "../shared/extras";
export { DcfHarnessFilesExtrasService } from "./transport/files-extras.client";
export { WORKSPACE_FILES_EXTRAS } from "./transport/files-extras.transport";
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
  fileIconTone,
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
