/**
 * @module harness-core/ui
 * @description Client entry of the core plugin (`@decaf-ts/harness-core/ui`).
 */
export * from "./common";
export {
  HARNESS_MEMORY_DISCOVER_PATH,
  HARNESS_MEMORY_HISTORY_PATH,
  HARNESS_MEMORY_HISTORY_UNDO_PATH,
  HARNESS_MEMORY_LINKS_PATH,
  HARNESS_MEMORY_MERGE_APPLY_PATH,
  HARNESS_MEMORY_MERGE_PREVIEW_PATH,
  HARNESS_MEMORY_PLUGIN_ID,
  HARNESS_MEMORY_RENAME_APPLY_PATH,
  HARNESS_MEMORY_RENAME_PREVIEW_PATH,
  HARNESS_MEMORY_ROUTE,
  HARNESS_MEMORY_SETTINGS_PATH,
  HARNESS_MEMORY_SKILLS_PATH,
  MEMORY_SKILL_NAME_MAX,
  MEMORY_SKILL_NAME_PATTERN,
  MEMORY_SKILL_ROOT_MAX,
  buildMemoryMergePreview,
  buildMemoryRenamePreview,
  canApplyMemoryPreview,
  computeMemoryLinkRewrites,
  diffMemoryLinkRewrites,
  emptyMemoryConfirmation,
  isCustomMemorySkillRoot,
  isValidMemorySkillName,
  isValidMemorySkillRoot,
  memoryPreviewBlockers,
  normalizeMemorySkillName,
  rewriteMemorySkillLink,
  toMemoryApplyRequest,
} from "./api/harness-memory.types";
export type {
  HarnessMemoryApplyRequest,
  HarnessMemoryConfirmation,
  HarnessMemoryDiscoveryLink,
  HarnessMemoryHistoryEntry,
  HarnessMemoryLinkDiff,
  HarnessMemoryLinkRewrite,
  HarnessMemoryMergeDraft,
  HarnessMemoryPreview,
  HarnessMemoryRenameDraft,
  HarnessMemoryRewriteOp,
  HarnessMemoryScopeSummary,
  HarnessMemorySkillLayer,
  HarnessMemorySkillRoot,
  HarnessMemorySkillSettings,
  HarnessMemorySkillSettingsUpdate,
  HarnessMemorySkillSource,
  HarnessMemorySkillView,
} from "./api/harness-memory.types";
export { GeneralSettings } from "../shared/models/GeneralSettings";
export { generalSettingsValues } from "../shared/settings";
export type { GeneralSettingsField, GeneralSettingsValues } from "../shared/settings";
export * from "./shell";
export { DcfHarnessOnboardingComponent } from "./components/onboarding/onboarding.component";
export { DcfHarnessOnboardingStepHostComponent } from "./components/onboarding/step-host.component";
export { DcfHarnessPluginHostComponent } from "./components/plugin-host/plugin-host.component";
export {
  harnessOnboardingStepTheme,
  harnessOnboardingTheme,
  onboardingWizardTheme,
} from "./components/onboarding/theme";
export type {
  IHarnessOnboardingStepTheme,
  IHarnessOnboardingTheme,
  IHarnessOnboardingWizardTheme,
} from "./components/onboarding/theme";
export { DcfHarnessFolderFieldComponent } from "./components/folder-field/folder-field.component";
export { folderFieldTheme } from "./components/folder-field/theme";
export type { IFolderFieldTheme } from "./components/folder-field/theme";
export { DcfHarnessFolderBrowserComponent } from "./components/folder-browser/folder-browser.component";
export { folderBrowserTheme } from "./components/folder-browser/theme";
export type { FolderBrowserEntry, FolderBrowserListing, IFolderBrowserTheme } from "./components/folder-browser/theme";
export { DcfHarnessHomeRowComponent } from "./components/home-row/home-row.component";
export { harnessHomeRowTheme } from "./components/home-row/theme";
export type { HomeRowErrorText, IHarnessHomeRowTheme } from "./components/home-row/theme";
export { DcfHarnessOnboardingRowComponent } from "./components/onboarding-row/onboarding-row.component";
export { harnessOnboardingRowTheme } from "./components/onboarding-row/theme";
export type { IHarnessOnboardingRowTheme } from "./components/onboarding-row/theme";
export { DcfHarnessOnboardingPluginsComponent } from "./components/onboarding-plugins/onboarding-plugins.component";
export { harnessOnboardingPluginsTheme } from "./components/onboarding-plugins/theme";
export type { IHarnessOnboardingPluginsTheme } from "./components/onboarding-plugins/theme";
export { DcfHarnessOnboardingSettingsComponent } from "./components/onboarding-settings/onboarding-settings.component";
export { onboardingSettingsTheme } from "./components/onboarding-settings/theme";
export type { IOnboardingSettingsTheme } from "./components/onboarding-settings/theme";
export { DcfHarnessOnboardingAccountComponent } from "./components/onboarding-account/onboarding-account.component";
export { onboardingAccountTheme } from "./components/onboarding-account/theme";
export type { IOnboardingAccountTheme } from "./components/onboarding-account/theme";
export { DcfHarnessAccountComponent } from "./components/account/account.component";
export { harnessAccountTheme } from "./components/account/theme";
export type { IHarnessAccountTheme } from "./components/account/theme";
export { DcfHarnessSlotOutletComponent } from "./components/slot-outlet/slot-outlet.component";
export type { IHarnessSlotOutletTheme } from "./components/slot-outlet/theme";
export { HarnessSettingsHandler, settingsFailureReason } from "./handlers/settings.handler";
export type { HarnessSettingsNotice } from "./handlers/settings.handler";
export { focusAfterDelete } from "./helpers/row-focus";
export {
  bindSettingsFilter,
  harnessSettingsHeading,
  nameRefreshButton,
  nameSettingsSearch,
} from "./helpers/section-parts";
export type { HarnessSettingsFilter } from "./helpers/section-parts";
export { GENERAL_SECTION } from "./helpers/settings-tabs";
export type {
  GeneralSettingsApi,
  GeneralSettingsGroup,
  GeneralSettingsStore,
  GeneralSettingsTab,
} from "./helpers/settings-tabs";
export * from "./components/artifact-diff/artifact-diff.component";
export * from "./components/artifact-diff/theme";
export * from "./components/code-block/code-block.component";
export * from "./components/code-block/theme";
export * from "./components/markdown/public-api";
export { DcfHarnessTextEditorComponent } from "./components/text-editor/text-editor.component";
export type { TextEditorMode } from "./components/text-editor/text-editor.component";
export { createTextEditor, FLASH_MS } from "./components/text-editor/editor-setup";
export type { TextEditorEvents, TextEditorHandle, TextEditorOptions, TextEditorSelection } from "./components/text-editor/editor-setup";
export { harnessTextEditorTheme } from "./components/text-editor/theme";
export type { IHarnessTextEditorTheme, TextEditorHeight } from "./components/text-editor/theme";
export { PLAIN_LANGUAGES } from "./components/text-editor/languages";
export type { HarnessEditorLanguages } from "./components/text-editor/languages";
export * from "./components/menu/public-api";
export { DcfHarnessInfoGroupComponent } from "./components/info-group/info-group.component";
export { harnessInfoRowTheme } from "./components/info-group/theme";
export type { IHarnessInfoGroupTheme, IHarnessInfoRowTheme } from "./components/info-group/theme";
export { DcfHarnessPinComponent } from "./components/pin/pin.component";
export { DcfHarnessApprovalQuestionComponent } from "./components/approval-question/approval-question.component";
export type { IHarnessApprovalQuestionTheme } from "./components/approval-question/theme";
export type { HarnessPinMode, IHarnessPinChange } from "./components/pin/pin.component";
export type { IHarnessPinTheme } from "./components/pin/theme";
export { HarnessBrandingAssetRowComponent } from "./components/settings/asset-row/asset-row.component";
export { DcfHarnessSettingsVideoAccelerationComponent } from "./components/settings/video-acceleration/video-acceleration.component";
export { harnessSettingsVideoAccelerationTheme } from "./components/settings/video-acceleration/theme";
export type { IHarnessSettingsVideoAccelerationTheme } from "./components/settings/video-acceleration/theme";
export { DcfHarnessSettingsCardComponent } from "./components/settings/card/card.component";
export { harnessSettingsCardSurfaceClass } from "./components/settings/card/theme";
export type { IHarnessSettingsCardTheme } from "./components/settings/card/theme";
export { DcfHarnessSettingsDeleteDialogComponent } from "./components/settings/delete-dialog/delete-dialog.component";
export type { IHarnessSettingsDeleteDialogTheme } from "./components/settings/delete-dialog/theme";
export { DcfHarnessSettingsEmptyComponent } from "./components/empty/empty.component";
export type { IHarnessSettingsEmptyTheme } from "./components/empty/theme";
export { DcfHarnessSettingsFailureComponent } from "./components/settings/failure/failure.component";
export type { IHarnessSettingsFailureTheme } from "./components/settings/failure/theme";
export { DcfHarnessSettingsFormComponent } from "./components/settings/form/form.component";
export { DcfHarnessSettingsGroupComponent } from "./components/settings/group/group.component";
export { DcfHarnessSettingsItemComponent } from "./components/settings/item/item.component";
export type { IHarnessSettingsItemTheme } from "./components/settings/item/theme";
export { harnessSettingsFieldActionTheme, harnessSettingsRowButtonClass, harnessSettingsRowTheme, harnessSettingsRowsClass } from "./components/settings/item/theme";
export { harnessSettingsCardsClass } from "./components/settings/page/theme";
export { DcfHarnessSettingsRowsComponent, HARNESS_SETTINGS_ROWS_PAGE } from "./components/settings/rows/rows.component";
export type { IHarnessSettingsRowsTheme } from "./components/settings/rows/theme";
export { DcfHarnessSettingsPreviewComponent } from "./components/settings/preview/preview.component";
export { DcfHarnessSettingsPageComponent } from "./components/settings/page/page.component";
export type { IHarnessSettingsPageTheme } from "./components/settings/page/theme";
export { HarnessThemeSettingsComponent } from "./components/settings/palette/palette.component";
export { DcfHarnessSettingsSectionComponent } from "./components/settings/section/section.component";
export type { IHarnessSettingsSectionTheme } from "./components/settings/section/theme";
export { DcfHarnessSettingsSwitchComponent } from "./components/settings/switch/switch.component";
export type { IHarnessSettingsSwitchTheme } from "./components/settings/switch/theme";
export { DcfHarnessSettingsTabsComponent } from "./components/settings/tabs/tabs.component";
export type { IHarnessSettingsTab } from "./components/settings/tabs/tabs.component";
export type { IHarnessSettingsTabsTheme } from "./components/settings/tabs/theme";
export { DcfHarnessSettingsStateService } from "./services/settings-state.service";
export type { HarnessSettingsFailure, HarnessSettingsSwitch } from "./services/settings-state.service";
export {
  DcfHarnessSettingsSaveQueueService,
  SETTINGS_REQUEST_LIMIT_MS,
  withinLimit,
} from "./services/save-queue.service";
export type { IHarnessSaveOptions } from "./services/save-queue.service";
export { HarnessFilePreviewComponent, filePreviewKind } from "./components/harness-file-preview/harness-file-preview.component";
export type { HarnessFilePreviewKind, IHarnessFilePreviewTheme } from "./components/harness-file-preview/theme";
export { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH, computeLayers, layoutGraph, subtreeOf } from "./undrawn/graph-layout";
export type { GraphLayout, GraphLayoutEdge, GraphLayoutNode, GraphSort } from "./undrawn/graph-layout";
export { HarnessBreadcrumbComponent } from "./undrawn/harness-breadcrumb/harness-breadcrumb.component";
export { HarnessCommandPaletteComponent } from "./undrawn/harness-command-palette/harness-command-palette.component";
export { HARNESS_DESTINATIONS, activeDestinationId, buildHarnessRailItems, isHarnessDestinationEnabled } from "./undrawn/harness-destinations";
export type { HarnessDestination } from "./undrawn/harness-destinations";
export { DcfHarnessPathInputComponent } from "./undrawn/harness-path-input/harness-path-input.component";
export type { IPathInputEntry, IPathInputListing, PathInputPickMode, PathInputTarget } from "./undrawn/harness-path-input/theme";
export { HarnessRailComponent } from "./undrawn/harness-rail/harness-rail.component";
export { HarnessScopedCredentialsComponent } from "./undrawn/harness-scoped-credentials/harness-scoped-credentials.component";
export { HarnessScopedIntegrationsComponent } from "./undrawn/harness-scoped-integrations/harness-scoped-integrations.component";
export { RunGraphMini } from "./components/run-graph-mini/run-graph-mini.component";
export {
  HIGH_ENTROPY_SECRET,
  MAX_CREDENTIAL_KEY_LENGTH,
  MAX_PROVIDER_LENGTH,
  RAW_SECRET_VALUE,
  extractSecretReferenceName,
  isSecretReference,
  isValidCredentialKey,
  isValidProvider,
  looksLikeRawSecret,
} from "./undrawn/scoping-validation";
export { groupSessionsByRecency } from "./undrawn/session-grouping";
export type { HarnessSessionGroup, HarnessSessionTimestamps } from "./undrawn/session-grouping";
export type { HarnessBreadcrumbItem, HarnessCommand, HarnessCommandCategory, HarnessRailItem, HarnessRailItemId } from "./undrawn/shell-types";
export { HarnessDecisionsComponent } from "./components/decisions/harness-decisions.component";
export type { HarnessDecision } from "./components/decisions/harness-decisions.component";
export { HarnessSessionActivitiesComponent } from "./undrawn/session-activities/harness-session-activities.component";
export {
  SESSION_ACTIVITY_DEFAULT_ORDER,
  SessionActivityRegistry,
  isSessionActivityStatus,
  normalizeSessionActivityItem,
  orderSessionActivitySections,
  projectSessionActivitySections,
  sessionActivityViews,
} from "./undrawn/session-activities/session-activities-model";
export type { HarnessSessionActivitySection, HarnessSessionActivityView } from "./undrawn/session-activities/session-activities-model";
export { DcfHarnessShortcutsComponent } from "./components/shortcuts/shortcuts.component";
export { ShortcutsLayoutModel } from "./layout/ShortcutsLayoutModel";
