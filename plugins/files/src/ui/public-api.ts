/**
 * @module harness-files/ui
 * @description Client entry of the files plugin (`@decaf-ts/harness-files/ui`).
 * @summary Exports the workspace files tab, the transport token and provider
 * helper, the default HTTP client, the optional chat reference token, the
 * document frame, the component theme and the shared contracts a host needs. It never imports
 * `backend/`.
 */
export { FilesSettings } from "../shared/models/FilesSettings";
export { FILES_FORM, FILES_SECTION } from "./helpers/settings-section";
export type { FilesSettingsApi } from "./helpers/settings-section";
export { FilesPlugin } from "./plugin";
export { filesFormValues, filesSettingsUpdates } from "../shared/settings-form";
export { HarnessWorkspaceFilesTab } from "./components/tab/tab.component";
export type {
  IHarnessWorkspaceFilesTabTheme,
} from "./components/tab/theme";
export { harnessWorkspaceFilesTabTheme } from "./components/tab/theme";
export { DcfHarnessWorkspaceFilesService } from "./transport/workspace.client";
export { DcfHarnessFileEditorComponent } from "./components/editor/editor.component";
export type { FileEditorContent } from "./components/editor/editor.component";
export { DcfHarnessFilesExtrasComponent } from "./components/extras/extras.component";
export { DcfHarnessFileFrameComponent } from "./components/frame/frame.component";
export type {
  IDcfHarnessFilesExtrasTheme,
  IFilesExtraRow,
} from "./components/extras/theme";
export { dcfHarnessFilesExtrasTheme } from "./components/extras/theme";
export { WORKSPACE_FILES_CHAT } from "./transport/chat";
export { isFileUnsaved, moveFileText } from "./helpers/buffers";
export { WORKSPACE_FILES_TABS } from "./transport/tabs";
export type { WorkspaceFilesTabs, WorkspaceFilesTarget } from "./transport/tabs";
export type { WorkspaceFilesChat } from "./transport/chat";
export {
  WORKSPACE_FILES_TRANSPORT,
  provideWorkspaceFilesTransport,
} from "./transport/workspace.transport";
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
export { DcfHarnessFilesExtrasService } from "./transport/extras.client";
export { WORKSPACE_FILES_EXTRAS } from "./transport/extras.transport";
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
} from "./helpers/tree";
export type {
  FilesTreeDirectoryRecord,
  FilesTreeError,
  FilesTreeIcon,
  FilesTreeLevelState,
  HighlightPart,
  MatchRange,
} from "./helpers/tree";
export { AtFileComposerComponent } from "./undrawn/at-file-composer/at-file-composer.component";
export { AtFileService } from "./undrawn/AtFileService";
export { AT_FILE_EN, AT_FILE_NAMESPACE, AT_FILE_PT } from "./undrawn/at-file-locales";
export type { AtFileKey } from "./undrawn/at-file-locales";
export { AtFileDockComponent } from "./undrawn/at-file-dock/at-file-dock.component";
export { AtFilePickerComponent } from "./undrawn/at-file-picker/at-file-picker.component";
export { AtFileSettingsComponent } from "./undrawn/at-file-settings/at-file-settings.component";
