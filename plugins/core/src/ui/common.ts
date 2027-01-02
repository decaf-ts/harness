/**
 * @module harness-core/ui/common
 * @description What every plugin takes from the core besides the settings (`@decaf-ts/harness-core/ui/common`).
 */
export {
  HARNESS_AI_CONTRIBUTION_KINDS,
  collectAgentRunners,
  collectUsageWidgets,
  normalizeAgentRunner,
  normalizeCostRow,
  normalizeUsageWidget,
  summarizeCostRows,
} from "./api/cost-types";
export type {
  HarnessAgentRunner,
  HarnessAiContributionKind,
  HarnessContributionCatalogLike,
  HarnessCostRow,
  HarnessCostTotals,
  HarnessModelDescriptor,
  HarnessRunnerAssignmentIntent,
  HarnessRunnerAssignmentStatus,
  HarnessRunnerAuthState,
  HarnessRunnerAuthStatus,
  HarnessRunnerCatalogView,
  HarnessRunnerCredentialRequirement,
  HarnessRunnerHealthState,
  HarnessRunnerHealthStatus,
  HarnessRunnerPending,
  HarnessRunnerPendingAction,
  HarnessRunnerPluginStatus,
  HarnessRunnerRegistrationStatus,
  HarnessRunnerView,
  HarnessUsageWidget,
} from "./api/cost-types";
export { harnessErrorMessage, isRefusedRead } from "./api/errors";
export type {
  EvalCaseResultView,
  EvalCaseView,
  EvalComparisonRow,
  EvalGatePolicy,
  EvalGraderKind,
  EvalGraderScore,
  EvalGraderSpec,
  EvalPromptCompareRequest,
  EvalRunRequest,
  EvalRunStatus,
  EvalRunView,
  EvalSuiteView,
  EvalTargetKind,
  EvalVariantInput,
  EvalVariantRegression,
  EvalVariantResult,
  PromptEvalCaseDetail,
} from "./api/eval-types";
export { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, HarnessUiApi, asWorkflowRunEvent } from "./api/harness-api.service";
export type { WorkflowValidationResponse } from "./api/harness-api.service";
export type { GraphLayout, GraphLayoutEdge, GraphLayoutNode } from "./undrawn/graph-layout";
export { HARNESS_PAGE_UPDATES } from "./api/page-updates";
export type { HarnessPageUpdates } from "./api/page-updates";
export { BLOCK_KINDS, TASK_PRIORITIES, TASK_STATUSES } from "./api/types/constants";
export { BLOCK_PALETTE } from "./api/types/workflows";
export type {
  AgenticCancelResult,
  AgenticRunBudget,
  AgenticRunBudgetInput,
  AgenticRunEventFrame,
  AgenticRunRequest,
  AgenticRunStatus,
  AgenticRunUsage,
  AgenticRunView,
  AgenticSessionEvent,
  AgenticSessionMeta,
  SessionSummary,
} from "./api/types/agentic";
export type {
  BindingScopeSelector,
  BindingScopeType,
  CreateCredentialBindingRequest,
  CreateIntegrationBindingRequest,
  CredentialBindingView,
  EffectiveCredentialBinding,
  EffectiveIntegrationBinding,
  IntegrationBindingView,
  UpdateCredentialBindingRequest,
  UpdateIntegrationBindingRequest,
} from "./api/types/bindings";
export type {
  BoardArchiveRequest,
  BoardArchiveResult,
  BoardColumn,
  BoardColumnList,
  BoardColumnRemoval,
  BoardColumnTasks,
  BoardColumnTasksQuery,
  BoardColumnView,
  BoardCostToday,
  BoardIntakeResult,
  BoardQuery,
  ChangeBoardColumnRequest,
  CreateBoardColumnRequest,
  OrderBoardColumnsRequest,
  BoardSourceDescriptor,
  BoardSourceConfig,
  BoardSourceFieldMap,
  BoardSourceLogPage,
  BoardSourceLogRow,
  BoardSourceSaveRequest,
  BoardSourceSettingsView,
  BoardSourceStatusAction,
  BoardSourceStatusBack,
  BoardSourceStatusMapRow,
  BoardSourceTestResult,
  BoardLinksRequest,
  BoardLinksResult,
  BoardView,
} from "./api/types/board";
export type {
  BudgetAgentUsage,
  BudgetAlertView,
  BudgetProjectView,
  BudgetProviderUsage,
  BudgetState,
  BudgetUpdateRequest,
  BudgetView,
  BudgetsView,
} from "./api/types/budgets";
export type {
  ChecksSource,
  ChecksView,
  CheckRunLog,
  CheckRunResult,
  CheckRunView,
  CheckRunsPage,
  ChecksRunAnswer,
  ChecksStopAnswer,
  ChecksSuggestion,
  WorkspaceCheck,
  WorkspaceChecksSaveRequest,
} from "./api/types/checks";
export type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyNodeInput,
  AgentHierarchyNodeView,
  AgentHierarchyValidationIssue,
  AgentHierarchyView,
  CreateAgentHierarchyRequest,
  ReorderAgentHierarchyRequest,
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
} from "./api/types/hierarchy";
export type {
  OrchestrationPage,
  OrchestrationRow,
  OrchestrationUsage,
  OrchestrationUsageTask,
} from "./api/types/orchestration";
export type {
  CreateProjectRequest,
  ChangeRecordView,
  ProjectApprovalMode,
  ProjectDefaults,
  ProjectDetail,
  ProjectHealth,
  ProjectHealthReason,
  ProjectLine,
  ProjectMoney,
  ProjectSuggestion,
  ProjectTaskNeed,
  ProjectTaskRow,
  ProjectsOverview,
  ProjectView,
  ProjectVisibility,
  UpdateProjectRequest,
} from "./api/types/projects";
export type {
  CreateTaskRequest,
  CostLine,
  CostProjection,
  CycleReport,
  DecomposeItem,
  DecomposeRequest,
  PlanDiff,
  PlanTask,
  TaskEdgeKind,
  TaskEvidence,
  TaskEvidenceCheck,
  TaskEvidenceVerdict,
  TaskFinished,
  TaskGraphEdge,
  TaskGraphNode,
  TaskGraphView,
  TaskMessageKind,
  TaskMessageView,
  TaskPriority,
  PullRequestProblem,
  TaskPullRequest,
  TaskPullRequestBrief,
  TaskPullRequestView,
  TaskRouteCurrentView,
  TaskRouteView,
  TaskSource,
  TaskStatus,
  TaskThreadPage,
  TaskView,
  UpdateTaskRequest,
} from "./api/types/tasks";
export type {
  BlockClass,
  BlockKind,
  BlockMix,
  BlockMixBadge,
  BlockPaletteEntry,
  CreateWorkflowRequest,
  RunWorkflowRequest,
  UpdateWorkflowRequest,
  WorkflowAverages,
  WorkflowBlock,
  WorkflowBlockAverage,
  WorkflowBlockCost,
  WorkflowBlockResult,
  WorkflowDocument,
  WorkflowEdge,
  WorkflowGateView,
  WorkflowRunCancelResult,
  WorkflowRunEvent,
  WorkflowRunEventType,
  WorkflowRunPage,
  WorkflowRunStatus,
  WorkflowRunView,
  WorkflowScheduleTiming,
  WorkflowTrigger,
  WorkflowTriggerEventRow,
  WorkflowTriggerOverview,
  WorkflowTriggerView,
  WorkflowValidationIssue,
  WorkflowVersionView,
  WorkflowView,
} from "./api/types/workflows";
export type {
  CreateWorkspaceRequest,
  SessionDeleteValue,
  SessionForkValue,
  SessionRenameValue,
  WorkspaceActiveSessionView,
  WorkspaceActivityView,
  WorkspaceArchiveValue,
  WorkspaceBaselineView,
  WorkspaceCreateValue,
  WorkspaceDirectoryEntry,
  WorkspaceDirectoryResult,
  WorkspaceFileEntryType,
  WorkspaceFileMeta,
  WorkspaceFileText,
  WorkspaceIndexStatus,
  WorkspacePickerEntry,
  WorkspacePickerListing,
  WorkspacePinValue,
  WorkspaceSessionActivity,
  WorkspaceSessionActivityState,
  WorkspaceUnreadValue,
  WorkspaceView,
} from "./api/types/workspaces";
export {
  MAX_UPLOAD_IMAGE_BYTES,
  MAX_UPLOAD_IMAGE_DIMENSION,
  imageOrientationOf,
  imageTargetDimensions,
  normalizeImageForUpload,
  validateImageForUpload,
} from "./attachments/image-normalize";
export type { NormalizeImageOptions } from "./attachments/image-normalize";
export { HARNESS_MERMAID_RENDERER } from "./components/harness-file-preview/mermaid-renderer.token";
export { ShellResizeHandleComponent } from "./components/harness-resize-handle/resize-handle.component";
export { shellResizeBorder, shellResizeHandleTheme } from "./components/harness-resize-handle/theme";
export type { IShellResizeHandleTheme, ShellResizeEdge } from "./components/harness-resize-handle/theme";
export { DcfHarnessThemeModeComponent } from "./components/harness-theme-mode/harness-theme-mode.component";
export { DcfHarnessApprovalQuestionComponent } from "./components/approval-question/approval-question.component";
export { HarnessInViewDirective } from "./directives/harness-in-view.directive";
export { HarnessInnerAriaDirective } from "./directives/harness-inner-aria.directive";
export type {
  AtFileCandidate,
  AtFileDraftMention,
  AtFileEntry,
  AtFileIgnoreRule,
  AtFileIgnoreRuleInput,
  AtFileSearchResult,
  AtFileSettings,
  AtFileSettingsScope,
  AtFileSettingsUpdate,
} from "./mentions/types";
export {
  INDEX_TTL_MS,
  MAX_CANDIDATES,
  activeAtQuery,
  candidateRows,
  draftMentions,
  ignoreRuleKey,
  mentionDrillToken,
  mentionToken,
  protectPastedMentions,
  rankEntries,
  scanMentionLexemes,
  toIgnoreRule,
} from "./mentions/utils";
export type { MentionLexeme } from "./mentions/utils";
export { componentFailed, componentOf, requestComponent, retryComponent } from "./plugin/lazy-component";
export type { ComponentLoader } from "./plugin/lazy-component";
export { addPluginTexts, isPluginActive, setActivePlugins } from "./plugin/plugin-activity";
export { HARNESS_PREFERENCES_API } from "./preferences/harness-preferences-api";
export type {
  HarnessBranding,
  HarnessBrandingUpload,
  HarnessGeneralValues,
  HarnessPreferencesApi,
  HarnessPreferencesDocument,
  HarnessWorkspaceValues,
} from "./preferences/harness-preferences-api";
export { DEFAULT_DOCUMENT_TITLE, HarnessPreferencesService } from "./preferences/harness-preferences.service";
export { HARNESS_PROVIDERS_API } from "./preferences/harness-providers-api";
export type { HarnessProvidersApi } from "./preferences/harness-providers-api";
export { DEFAULT_THEME_MODE, ThemeModeService } from "./theme/theme-mode.service";
export type { ThemeMode } from "./theme/theme-mode.service";
export { PALETTE_ATTRIBUTE, PALETTE_STORAGE_KEY, ThemePaletteService, buildPaletteStylesheet } from "./theme/theme-palette.service";
export { DcfHarnessComposerInsertService } from "./workspace/composer-insert.service";
export type { ComposerFileTarget, ComposerInsertRequest, ComposerInsertionPoint, ComposerReference } from "./workspace/composer-insert.service";
export { registerWorkspaceComposerMicEntry, workspaceComposerMicEntry, workspaceComposerMicExpanded } from "./workspace/composer-mic.registry";
export type { WorkspaceComposerMicEntry } from "./workspace/composer-mic.registry";
export { GenuiActionEvents } from "./workspace/genui-action-events";
export type { GenuiActionNotification } from "./workspace/genui-action-events";
export { HARNESS_SESSION_FOLLOWER } from "./workspace/session-follower";
export type {
  WorkspaceSessionFollower,
  WorkspaceSessionFollowerHandle,
  WorkspaceSessionFollowerHandlers,
  WorkspaceSessionFollowerOptions,
} from "./workspace/session-follower";
export { HARNESS_WORKSPACE_API } from "./workspace/workspace-api";
export { DcfHarnessApprovalService } from "./services/approval.service";
export type { HarnessApprovalOwner } from "./services/approval.service";
export { DcfHarnessConfirmService } from "./services/confirm.service";
export {
  DcfHarnessSettingsSaveQueueService,
  SETTINGS_REQUEST_LIMIT_MS,
  withinLimit,
} from "./services/save-queue.service";
export type { IHarnessSaveOptions } from "./services/save-queue.service";
export type {
  HarnessApprovalAccess,
  HarnessApprovalHeaders,
  HarnessApprovalPrompt,
  HarnessApprovalSecret,
} from "./approval/approval.types";
export type {
  CostTotals,
  HarnessBudgetProviderUsage,
  HarnessBudgetScope,
  HarnessBudgetState,
  HarnessBudgetView,
  HarnessFileEntry,
  HarnessFilesSettings,
  HarnessSession,
  HarnessSessionEvent,
  HarnessWorkspaceApi,
  HarnessWorkspaceIndex,
  WorkspaceApprovalAccess,
  WorkspaceApprovalRequest,
  WorkspaceApprovalSecret,
  WorkspaceNextCallCost,
  WorkspaceSessionPermission,
  WorkspaceSummary,
} from "./workspace/workspace-api";
export { currentNewSessionIsolation, newSessionIsolationProvider, registerNewSessionIsolation } from "./workspace/workspace-new-session.registry";
export type { NewSessionIsolationInfo, NewSessionIsolationProvider } from "./workspace/workspace-new-session.registry";
export { currentNewSessionCreator, registerNewSessionCreator } from "./workspace/workspace-new-session.registry";
export type { NewSessionCreator } from "./workspace/workspace-new-session.registry";
export { HARNESS_WORKSPACE_NOTICES } from "./workspace/workspace-notices";
export type { WorkspaceNotices } from "./workspace/workspace-notices";
export { HARNESS_WORKSPACE_PAGE } from "./workspace/workspace-page";
export type { HarnessWorkspacePage } from "./workspace/workspace-page";
export { durableEventFromFrame, mergeTurnEvent, turnTelemetryByMessage } from "./workspace/workspace-turn-state";
export type { WorkspaceLiveFrame } from "./workspace/workspace-turn-state";
export { DcfHarnessGitArtifactDiffComponent } from "./components/artifact-diff/artifact-diff.component";
export { DcfHarnessChatCodeBlockComponent } from "./components/code-block/code-block.component";
export { HARNESS_DESKTOP_GLOBAL, isDesktopApplication } from "./helpers/desktop";
export { menuFooterActions, registerMenuFooterAction } from "./plugin/menu-footer.registry";
export type { IMenuFooterAction } from "./plugin/menu-footer.registry";
export * from "./shortcuts";
