export { HarnessShellComponent } from "./shell/harness-shell/harness-shell.component";
export { HarnessRailComponent } from "./shell/harness-rail/harness-rail.component";
export { HarnessBreadcrumbComponent } from "./shell/harness-breadcrumb/harness-breadcrumb.component";
export { HarnessCommandPaletteComponent } from "./command-palette/harness-command-palette.component";
export type {
  HarnessBreadcrumbItem,
  HarnessCommand,
  HarnessCommandCategory,
  HarnessRailItem,
  HarnessRailItemId,
} from "./types";

export {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  asWorkflowRunEvent,
} from "./api/harness-api.service";
export type { WorkflowRunStreamOptions } from "./api/harness-api.service";
export { harnessErrorMessage } from "./api/errors";
export { readSseStream } from "./api/sse";
export type { ReadSseOptions, SseFrame } from "./api/sse";
export type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyNodeInput,
  AgentHierarchyNodeView,
  AgentHierarchyValidationIssue,
  AgentHierarchyView,
  AgentProfileRequest,
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchResult,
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
  BlockClass,
  BlockKind,
  BlockMix,
  BlockMixBadge,
  BlockPaletteEntry,
  BoardColumnView,
  BoardIntakeResult,
  BoardSourceDescriptor,
  BoardView,
  BindingScopeSelector,
  BindingScopeType,
  CreateAgentHierarchyRequest,
  CreateCredentialBindingRequest,
  CreateIntegrationBindingRequest,
  CreateProjectRequest,
  CreateTaskRequest,
  CreateWorkflowRequest,
  CreateWorkspaceRequest,
  CredentialBindingView,
  CycleReport,
  DecomposeItem,
  DecomposeRequest,
  EffectiveCredentialBinding,
  EffectiveIntegrationBinding,
  IntegrationBindingView,
  ProjectView,
  ProjectVisibility,
  ReorderAgentHierarchyRequest,
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
  RunWorkflowRequest,
  TaskEdgeKind,
  TaskGraphEdge,
  TaskGraphNode,
  TaskGraphView,
  TaskPriority,
  TaskSource,
  TaskStatus,
  TaskView,
  SessionSummary,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
  UpdateCredentialBindingRequest,
  UpdateIntegrationBindingRequest,
  UpdateProjectRequest,
  UpdateTaskRequest,
  UpdateWorkflowRequest,
  WorkflowBlock,
  WorkflowBlockCost,
  WorkflowBlockResult,
  WorkflowDocument,
  WorkflowEdge,
  WorkflowRunCancelResult,
  WorkflowRunEvent,
  WorkflowRunEventType,
  WorkflowRunStatus,
  WorkflowRunView,
  WorkflowValidationIssue,
  WorkflowVersionView,
  WorkflowView,
  WorkspaceActivityView,
  WorkspaceActiveSessionView,
  WorkspaceArchiveValue,
  WorkspaceCreateValue,
  WorkspaceDirectoryEntry,
  WorkspaceDirectoryResult,
  WorkspaceFileEntryType,
  WorkspaceFileMeta,
  WorkspaceFileText,
  WorkspaceIndexStatus,
  WorkspacePickerEntry,
  WorkspacePickerListing,
  WorkspaceSessionActivity,
  WorkspaceSessionActivityState,
  WorkspaceView,
} from "./api/types";
export {
  BLOCK_KINDS,
  BLOCK_PALETTE,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "./api/types";

export { HarnessProvidersPage } from "./providers/harness-providers.page";
export { HarnessIntegrationsPage } from "./integrations/harness-integrations.page";
export { HarnessRunnersPage } from "./runners/harness-runners.page";
export { HarnessUsagePage } from "./usage/harness-usage.page";
export { HarnessCostAttributionPage } from "./usage/harness-cost-attribution.page";
export type {
  HarnessProviderLimit,
  HarnessBudgetGuardrails,
} from "./usage/harness-cost-attribution.page";
export {
  HarnessDecisionsComponent,
  type HarnessDecision,
} from "./chat/harness-decisions/harness-decisions.component";
export {
  HarnessAtFilePickerComponent,
  type HarnessAtFileCandidate,
} from "./chat/harness-at-file-picker/harness-at-file-picker.component";
export {
  HarnessProviderManagerComponent,
  HarnessProviderManager,
  PROVIDER_ID_PATTERN,
  RESERVED_PROVIDER_IDS,
  slugifyProviderId,
  parseProviderModels,
  normalizeCredentialReference,
  isValidCredentialReference,
  validateProviderDraft,
  type ProviderDraftValidationOptions,
} from "./providers/harness-provider-manager/harness-provider-manager.component";
export {
  HarnessMemorySkillsComponent,
  HarnessMemorySkills,
} from "./memory/harness-memory-skills/harness-memory-skills.component";
export {
  HARNESS_MEMORY_PLUGIN_ID,
  HARNESS_MEMORY_ROUTE,
  HARNESS_MEMORY_SKILLS_PATH,
  HARNESS_MEMORY_LINKS_PATH,
  HARNESS_MEMORY_DISCOVER_PATH,
  HARNESS_MEMORY_SETTINGS_PATH,
  HARNESS_MEMORY_RENAME_PREVIEW_PATH,
  HARNESS_MEMORY_RENAME_APPLY_PATH,
  HARNESS_MEMORY_MERGE_PREVIEW_PATH,
  HARNESS_MEMORY_MERGE_APPLY_PATH,
  HARNESS_MEMORY_HISTORY_PATH,
  HARNESS_MEMORY_HISTORY_UNDO_PATH,
  MEMORY_SKILL_NAME_PATTERN,
  MEMORY_SKILL_NAME_MAX,
  MEMORY_SKILL_ROOT_MAX,
  normalizeMemorySkillName,
  isValidMemorySkillName,
  isValidMemorySkillRoot,
  rewriteMemorySkillLink,
  computeMemoryLinkRewrites,
  diffMemoryLinkRewrites,
  buildMemoryRenamePreview,
  buildMemoryMergePreview,
  isCustomMemorySkillRoot,
  memoryPreviewBlockers,
  canApplyMemoryPreview,
  toMemoryApplyRequest,
  emptyMemoryConfirmation,
  type HarnessMemorySkillLayer,
  type HarnessMemorySkillSource,
  type HarnessMemorySkillRoot,
  type HarnessMemorySkillView,
  type HarnessMemoryDiscoveryLink,
  type HarnessMemoryRewriteOp,
  type HarnessMemoryRenameDraft,
  type HarnessMemoryMergeDraft,
  type HarnessMemoryLinkRewrite,
  type HarnessMemoryLinkDiff,
  type HarnessMemoryScopeSummary,
  type HarnessMemoryPreview,
  type HarnessMemoryConfirmation,
  type HarnessMemoryHistoryEntry,
  type HarnessMemorySkillSettings,
  type HarnessMemorySkillSettingsUpdate,
  type HarnessMemoryApplyRequest,
} from "./memory/harness-memory.types";
export {
  HarnessPlanTableComponent,
  type HarnessPlanStep,
  type HarnessPlanStepStatus,
} from "./chat/harness-plan-table/harness-plan-table.component";
export { HarnessEvalsPage } from "./evals/harness-evals.page";
export { HarnessEvalRunPage } from "./evals/harness-eval-run.page";
export { HarnessEvalResultsPage } from "./evals/harness-eval-results.page";
export { HarnessPromptEvalPage } from "./evals/harness-prompt-eval.page";
export { HarnessRewindConfirmComponent } from "./chat/harness-rewind-confirm/harness-rewind-confirm.component";
export { HarnessSessionActivitiesComponent } from "./chat/session-activities/harness-session-activities.component";
export {
  SESSION_ACTIVITY_DEFAULT_ORDER,
  SessionActivityRegistry,
  isSessionActivityStatus,
  normalizeSessionActivityItem,
  orderSessionActivitySections,
  projectSessionActivitySections,
  sessionActivityViews,
} from "./chat/session-activities/session-activities-model";
export type {
  HarnessSessionActivitySection,
  HarnessSessionActivityView,
} from "./chat/session-activities/session-activities-model";
export {
  HARNESS_RECOVERY_DECIDE_PATH,
  HARNESS_RECOVERY_DESCRIPTOR,
  HARNESS_RECOVERY_EVENT_CHANNEL,
  HARNESS_RECOVERY_PLUGIN_ID,
  HARNESS_RECOVERY_ROUTE,
  HARNESS_RECOVERY_STREAM_PATH,
  HARNESS_RECOVERY_VIEW_PATH,
  recoveryEffectivePolicy,
  recoveryHasWork,
  recoveryStatusLabel,
  recoveryUndecidedItems,
} from "./recovery/harness-recovery.types";
export type {
  HarnessRecoveryDefaults,
  HarnessRecoveryDescriptor,
  SessionAutoResumeDecision,
  SessionAutoResumeEarlierRun,
  SessionAutoResumeItem,
  SessionAutoResumePolicy,
  SessionAutoResumePreviousRun,
  SessionAutoResumeReportItem,
  SessionAutoResumeStatus,
  SessionAutoResumeView,
} from "./recovery/harness-recovery.types";
export { HarnessRecoveryCardComponent } from "./recovery/harness-recovery-card/harness-recovery-card.component";
export { HarnessRecoverableGroupComponent } from "./recovery/harness-recoverable-group/harness-recoverable-group.component";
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
} from "./evals/types";
export * from "./ai/types";
export * from "./ai/cost-client";

export { HarnessBoardPage } from "./board/harness-board-page/harness-board-page.component";
export { HarnessProjectsPage } from "./projects/harness-projects-page/harness-projects-page.component";
export { HarnessProjectSettings } from "./projects/harness-project-settings/harness-project-settings.component";
export { HarnessWorkspacePickerComponent } from "./projects/harness-workspace-picker/harness-workspace-picker.component";
export { HarnessScopedCredentialsComponent } from "./projects/harness-scoped-credentials/harness-scoped-credentials.component";
export { HarnessScopedIntegrationsComponent } from "./projects/harness-scoped-integrations/harness-scoped-integrations.component";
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
} from "./projects/scoping-validation";
export { DcfHarnessSettingsCardComponent } from "./settings/harness-settings-card/harness-settings-card.component";
export type { IHarnessSettingsCardTheme } from "./settings/harness-settings-card/theme";
export { DcfHarnessSettingsFormComponent } from "./settings/harness-settings-form/harness-settings-form.component";
export { DcfHarnessSettingsSectionComponent } from "./settings/harness-settings-section/harness-settings-section.component";
export type { IHarnessSettingsSectionTheme } from "./settings/harness-settings-section/theme";
export { DcfHarnessSettingsTabsComponent } from "./settings/harness-settings-tabs/harness-settings-tabs.component";
export type { IHarnessSettingsTab } from "./settings/harness-settings-tabs/harness-settings-tabs.component";
export type { IHarnessSettingsTabsTheme } from "./settings/harness-settings-tabs/theme";
export { DcfHarnessSettingsItemComponent } from "./settings/harness-settings-item/harness-settings-item.component";
export type { IHarnessSettingsItemTheme } from "./settings/harness-settings-item/theme";
export { DcfHarnessSkillsSettingsComponent } from "./settings/harness-skills-settings/harness-skills-settings.component";
export { SKILL_LIBRARY_TRANSPORT } from "./settings/harness-skills-settings/skill-library.transport";
export { DcfHarnessCommandsSettingsComponent } from "./settings/harness-commands-settings/harness-commands-settings.component";
export {
  CustomCommandsClient,
  CustomCommandsRequestError,
} from "./settings/harness-commands-settings/custom-commands.client";
export { DcfHarnessModalComponent } from "./modal/harness-modal/harness-modal.component";
export { DcfHarnessModalSectionComponent } from "./modal/harness-modal-section/harness-modal-section.component";
export { DcfHarnessPathInputComponent } from "./path-input/harness-path-input/harness-path-input.component";
export type { IPathInputEntry, IPathInputListing, PathInputPickMode, PathInputTarget } from "./path-input/harness-path-input/theme";
export { DcfHarnessNewWorkspaceDialogComponent } from "./workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component";
export { HarnessWorkspacesPage } from "./workspaces/harness-workspaces-page/harness-workspaces-page.component";
export { HarnessWorkspacesList } from "./workspaces/harness-workspaces-list/harness-workspaces-list.component";
export { HarnessWorkspaceSessionsList } from "./workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component";
export type {
  IHarnessSessionGroup,
  IHarnessSessionListSession,
  IHarnessSessionRow,
  RelativeTimeBucket,
} from "./workspaces/harness-workspace-sessions-list/harness-session-list.model";
export { HarnessWorkspaceSessionPage } from "./workspaces/harness-workspace-session.page";
export { HarnessWorkspaceChatComponent } from "./workspaces/harness-workspace-chat/harness-workspace-chat.component";
export { DcfHarnessComposerInsertService } from "./workspaces/composer-insert.service";
export type { ComposerInsertRequest, ComposerReference } from "./workspaces/composer-insert.service";
export { DcfHarnessComposerReferenceChipComponent } from "./workspaces/harness-composer-reference-chip/harness-composer-reference-chip.component";
export { HarnessWorkspaceSidebarComponent } from "./workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component";
export { HarnessWorkspaceTopbarComponent } from "./workspaces/harness-workspace-topbar/harness-workspace-topbar.component";
export { HarnessWorkspaceApprovalSelectorComponent } from "./workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component";
export { HarnessWorkspaceInspectorComponent } from "./workspaces/harness-workspace-inspector/harness-workspace-inspector.component";
export {
  WORKSPACE_APPROVAL_MODES,
  WorkspaceService,
} from "./workspaces/workspace.service";
export {
  registerWorkspaceBranchEntry,
  workspaceBranchEntry,
} from "./workspaces/workspace-branch.registry";
export type { WorkspaceBranchEntry } from "./workspaces/workspace-branch.registry";
export {
  currentNewSessionTarget,
  registerNewSessionTarget,
} from "./workspaces/workspace-new-session.registry";
export type { NewSessionTarget } from "./workspaces/workspace-new-session.registry";
export type { WorkspaceApprovalMode, WorkspaceTab } from "./workspaces/workspace.service";
export { sessionTranscript } from "./workspaces/harness-session-transcript";
export { HARNESS_WORKSPACE_API } from "./workspaces/workspace-api";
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
  WorkspaceSummary,
  WorkspaceApprovalRequest,
  WorkspaceSessionPermission,
} from "./workspaces/workspace-api";
export {
  HarnessFilePreviewComponent,
  filePreviewKind,
} from "./workspaces/harness-file-preview/harness-file-preview.component";
export type {
  HarnessFilePreviewKind,
  IHarnessFilePreviewTheme,
} from "./workspaces/harness-file-preview/theme";
export {
  parsePatchFiles,
  projectWorkspaceSession,
} from "./workspaces/workspace-session-model";
export type {
  WorkspaceChangedFile,
  WorkspaceCheckResult,
  WorkspaceDiffRow,
  WorkspaceSessionProjection,
  WorkspaceTranscriptBlock,
  WorkspaceTranscriptMessage,
} from "./workspaces/workspace-session-model";
export { GraphCanvas } from "./graph/graph-canvas/graph-canvas.component";
export { RunGraphMini } from "./graph/run-graph-mini/run-graph-mini.component";
export {
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  computeLayers,
  layoutGraph,
} from "./graph/graph-layout";
export type {
  GraphLayout,
  GraphLayoutEdge,
  GraphLayoutNode,
} from "./graph/graph-layout";
export {
  buildWorkspaceSessionRows,
  isActiveArchiveConflict,
  mergeArchivedSessionIds,
  normalizeActivityState,
  summarizeWorkspaceIndex,
  withoutArchivedSessionId,
} from "./workspaces/workspace-activity-model";
export type {
  WorkspaceIndexSummary,
  WorkspaceSessionRow,
} from "./workspaces/workspace-activity-model";

export { HarnessAgentLibrary } from "./studio/harness-agent-library/harness-agent-library.component";
export { HarnessAgentEditor } from "./studio/harness-agent-editor/harness-agent-editor.component";
export { HarnessAgentTestBench } from "./studio/harness-agent-test-bench/harness-agent-test-bench.component";
export { HarnessAgenticRunPage } from "./studio/harness-agentic-run.page";
export { HarnessAgentHierarchyPage } from "./studio/harness-agent-hierarchy.page";
export {
  buildDelegationTree,
  contentText,
  entryForEvent,
  entryFromFrame,
  entryFromSessionEvent,
  flattenDelegations,
} from "./studio/harness-agentic-model";
export type {
  AgenticDelegationNode,
  AgenticFlatDelegation,
  AgenticTranscriptEntry,
  AgenticTranscriptKind,
} from "./studio/harness-agentic-model";
export {
  parseAgenticSseChunk,
  readAgenticSseStream,
} from "./studio/harness-agentic-sse";
export type {
  AgenticSseFrame,
  ReadAgenticSseOptions,
} from "./studio/harness-agentic-sse";

export { HarnessWorkflowCanvas } from "./workflow/harness-workflow-canvas/harness-workflow-canvas.component";
export { HarnessBlockPalette } from "./workflow/harness-block-palette/harness-block-palette.component";
export { HarnessBlockInspector } from "./workflow/harness-block-inspector/harness-block-inspector.component";
export {
  blockClassOf,
  defaultDocument,
  deriveBlockMix,
  isLlmKind,
  newBlock,
} from "./workflow/block-mix";
export {
  applyWorkflowRunEvent,
  isWorkflowRunTerminal,
  liveRunFromView,
  mergeWorkflowRunView,
  replayWorkflowRunEvents,
} from "./workflow/workflow-live-run";
export type {
  WorkflowLiveBlock,
  WorkflowLiveLogEntry,
  WorkflowLiveRun,
} from "./workflow/workflow-live-run";

export {
  HARNESS_DESTINATIONS,
  activeDestinationId,
  buildHarnessRailItems,
  isHarnessDestinationEnabled,
} from "./shell/harness-destinations";
export type { HarnessDestination } from "./shell/harness-destinations";
export { groupSessionsByRecency } from "./shell/session-grouping";
export type {
  HarnessSessionGroup,
  HarnessSessionTimestamps,
} from "./shell/session-grouping";

export {
  HARNESS_PREFERENCES_API,
} from "./settings/harness-preferences-api";
export type {
  HarnessBrandingUpload,
  HarnessPreferencesApi,
  HarnessPreferencesDocument,
} from "./settings/harness-preferences-api";
export {
  DEFAULT_DOCUMENT_TITLE,
  HarnessPreferencesService,
} from "./settings/harness-preferences.service";
export { HarnessBrandingAssetRowComponent } from "./settings/harness-branding-asset-row/harness-branding-asset-row.component";
export { ThemeModeService } from "./theme/theme-mode.service";
export type { ThemeMode } from "./theme/theme-mode.service";
export { DcfHarnessThemeModeComponent } from "./theme/harness-theme-mode/harness-theme-mode.component";
export { ThemePaletteService } from "./theme/theme-palette.service";
export { HarnessThemeSettingsComponent } from "./theme/theme-settings/theme-settings.component";
export { OpenWithButtonComponent } from "./open-with/open-with-button.component";
export { openWithButtonTheme } from "./open-with/theme";
export { HarnessWorkspaceTopbarHostComponent } from "./workspaces/harness-workspace-topbar-host/harness-workspace-topbar-host.component";
export {
  registerWorkspaceTopbarEntry,
  workspaceTopbarEntries,
} from "./workspaces/harness-workspace-topbar-host/workspace-topbar.registry";
export type { WorkspaceTopbarEntry } from "./workspaces/harness-workspace-topbar-host/workspace-topbar.registry";
export { HarnessRightPanelComponent } from "./right-panel/harness-right-panel/harness-right-panel.component";
export {
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  registerRightPanelEntry,
  requestRightPanelEntry,
  setRightPanelGuests,
  updateRightPanelTabs,
  rightPanelEntries,
  rightPanelRequest,
} from "./right-panel/harness-right-panel/right-panel.registry";
export type { ComponentLoader } from './right-panel/harness-right-panel/lazy-component';
export type {
  RightPanelEntry,
  RightPanelRequest,
  RightPanelInstance,
  RightPanelGuest,
  RightPanelRestoredTab,
  RightPanelTabAction,
  RightPanelTabContext,
} from "./right-panel/harness-right-panel/right-panel.registry";
export {
  isPluginActive,
  setActivePlugins,
} from "./right-panel/harness-right-panel/plugin-activity";
export { DcfHarnessRightPanelStateService } from "./right-panel/right-panel-state.service";
export type { SessionPanelState } from "./right-panel/right-panel-state.service";
export { mayLeaveRightPanelWorkspace } from "./right-panel/harness-right-panel/right-panel.registry";
export { leaveWorkspaceGuard } from "./right-panel/leave-workspace.guard";
export { HarnessRightPanelStubComponent } from "./right-panel/harness-right-panel-stub/harness-right-panel-stub.component";
export { ShellResizeHandleComponent } from "./shell/harness-resize-handle/resize-handle.component";
export {
  shellResizeBorder,
  shellResizeHandleTheme,
} from "./shell/harness-resize-handle/theme";
export type {
  IShellResizeHandleTheme,
  ShellResizeEdge,
} from "./shell/harness-resize-handle/theme";
