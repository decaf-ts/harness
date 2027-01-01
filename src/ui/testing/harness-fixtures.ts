/**
 * Framework-agnostic harness fixtures: pure data builders and the
 * `HarnessUiApi` fake factory, shared by specs (through the test adapter in
 * `harness-ui-testing.ts`, which wraps every method with `vi.fn`) and by
 * Storybook stories (which use the identity spy and plain synchronous
 * functions).
 *
 * This file MUST NOT import `vitest`, `@angular/core/testing` or any other
 * test-only module, so browser bundles can consume it. The guard spec
 * `harness-fixtures.spec.ts` asserts that.
 */
import { combineLatest, map, of, take } from 'rxjs';
import type { Observable } from 'rxjs';

import { DELEGATED_SESSION_ORIGINS } from '@decaf-ts/harness/shared';
import type {
  AgentConversationRow,
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchResult,
} from '@decaf-ts/harness/shared';
import type {
  AgentHierarchyNodeView,
  AgentHierarchyView,
  AgenticRunView,
  AgenticSessionEvent,
  BoardColumn,
  BoardColumnView,
  BoardIntakeResult,
  BoardSourceConfig,
  BoardSourceDescriptor,
  BoardSourceLogRow,
  BoardSourceSettingsView,
  BoardView,
  BudgetView,
  BudgetsView,
  ChangeRecordView,
  ChecksView,
  CredentialBindingView,
  CycleReport,
  EffectiveCredentialBinding,
  EffectiveIntegrationBinding,
  IntegrationBindingView,
  ProjectDetail,
  ProjectLine,
  ProjectView,
  ProjectsOverview,
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
  SessionDeleteValue,
  SessionForkValue,
  SessionRenameValue,
  SessionSummary,
  TaskGraphView,
  TaskPriority,
  TaskPullRequestView,
  TaskRouteCurrentView,
  TaskRouteView,
  TaskStatus,
  TaskView,
  WorkflowBlock,
  WorkflowDocument,
  WorkflowRunEvent,
  WorkflowRunView,
  WorkflowTriggerEventRow,
  WorkflowTriggerView,
  WorkflowValidationIssue,
  WorkflowVersionView,
  WorkflowView,
  WorkspaceActivityView,
  WorkspaceArchiveValue,
  WorkspaceBaselineView,
  WorkspaceDirectoryResult,
  WorkspaceFileText,
  WorkspaceIndexStatus,
  WorkspacePinValue,
  WorkspaceUnreadValue,
  WorkspaceView,
} from '@decaf-ts/harness-core/ui/common';

const NOW = 1700000000000;

/**
 * @description Names of every method of the harness API the fake must implement.
 * @summary Adding a method to `HarnessUiApi` requires adding it here too, so
 * a missing fake implementation fails the type check instead of the test.
 * @typedef {('board'|'boardSources'|'boardIntake'|'tasks'|'createTask'|'updateTask'|'transitionTask'|'moveTaskToColumn'|'removeTaskFolder'|'decomposeTask'|'taskDependencies'|'setTaskDependencies'|'graph'|'validateGraph'|'projects'|'project'|'createProject'|'updateProject'|'workspaces'|'workspaceFiles'|'workspaceFile'|'agents'|'agent'|'createAgent'|'updateAgent'|'publishAgent'|'agentVersions'|'testAgent'|'workflows'|'workflow'|'createWorkflow'|'updateWorkflow'|'deleteWorkflow'|'validateWorkflowDocument'|'publishWorkflow'|'workflowVersions'|'runWorkflow'|'workflowRuns'|'workflowRun'|'resumeWorkflowRun')} HarnessApiMethod
 */
export type HarnessApiMethod =
  | 'board'
  | 'boardColumnTasks'
  | 'boardArchive'
  | 'task'
  | 'boardUsage'
  | 'orchestrations'
  | 'boardSources'
  | 'boardSourceSettings'
  | 'saveBoardSource'
  | 'forgetBoardSource'
  | 'testBoardSource'
  | 'boardSourceLog'
  | 'boardLinks'
  | 'boardColumns'
  | 'createBoardColumn'
  | 'changeBoardColumn'
  | 'orderBoardColumns'
  | 'removeBoardColumn'
  | 'boardIntake'
  | 'tasks'
  | 'createTask'
  | 'updateTask'
  | 'transitionTask'
  | 'moveTaskToColumn'
  | 'startTask'
  | 'cancelTask'
  | 'retryTask'
  | 'stopTask'
  | 'approveTask'
  | 'taskChecks'
  | 'approveTaskChecks'
  | 'workspaceChecks'
  | 'saveWorkspaceChecks'
  | 'approveWorkspaceChecks'
  | 'suggestWorkspaceChecks'
  | 'writeWorkspaceChecks'
  | 'runWorkspaceChecks'
  | 'stopWorkspaceChecks'
  | 'lastWorkspaceChecks'
  | 'workspaceCheckRuns'
  | 'workspaceCheckLog'
  | 'removeTaskFolder'
  | 'taskRoute'
  | 'routeTask'
  | 'approvalAccess'
  | 'unrouteTask'
  | 'decomposeTask'
  | 'taskDependencies'
  | 'taskThread'
  | 'taskEvidence'
  | 'taskPullRequest'
  | 'checkTaskPullRequest'
  | 'sendTaskPullRequest'
  | 'finishTaskPullRequest'
  | 'taskCostLeft'
  | 'requestTaskChanges'
  | 'messageTask'
  | 'answerTaskQuestion'
  | 'reviewTask'
  | 'setTaskDependencies'
  | 'graph'
  | 'validateGraph'
  | 'previewTaskPlan'
  | 'applyTaskPlan'
  | 'taskParents'
  | 'moveTaskUnder'
  | 'projects'
  | 'project'
  | 'createProject'
  | 'updateProject'
  | 'pauseProject'
  | 'resumeProject'
  | 'archiveProject'
  | 'restoreProject'
  | 'projectsOverview'
  | 'projectTasks'
  | 'projectDetail'
  | 'assignProjectWorkspace'
  | 'clearProjectWorkspace'
  | 'workspaceProjects'
  | 'assignWorkspaceProject'
  | 'unassignWorkspaceProject'
  | 'addProjectWorkspace'
  | 'removeProjectWorkspace'
  | 'changes'
  | 'budgets'
  | 'updateBudget'
  | 'workspaces'
  | 'workspaceBaseline'
  | 'createWorkspace'
  | 'renameWorkspace'
  | 'workspaceBranch'
  | 'workspacePickerList'
  | 'workspacePickerCreate'
  | 'hostDirectoryList'
  | 'hostDirectoryCreate'
  | 'hostDirectoryPickAvailable'
  | 'hostDirectoryPick'
  | 'projectSuggestion'
  | 'workspaceFileMeta'
  | 'workspaceFileBlob'
  | 'workspaceFiles'
  | 'workspaceFile'
  | 'archiveWorkspaceSession'
  | 'unarchiveWorkspaceSession'
  | 'pinSession'
  | 'unpinSession'
  | 'markSessionUnread'
  | 'markSessionRead'
  | 'renameSession'
  | 'forkSession'
  | 'deleteSession'
  | 'credentials'
  | 'createCredential'
  | 'updateCredential'
  | 'deleteCredential'
  | 'effectiveCredential'
  | 'integrations'
  | 'createIntegration'
  | 'updateIntegration'
  | 'deleteIntegration'
  | 'effectiveIntegration'
  | 'agents'
  | 'agentsSettings'
  | 'agentConversations'
  | 'openAgentConversation'
  | 'createRoom'
  | 'updateRoom'
  | 'createOrchestration'
  | 'workflows'
  | 'workflow'
  | 'createWorkflow'
  | 'updateWorkflow'
  | 'deleteWorkflow'
  | 'validateWorkflowDocument'
  | 'publishWorkflow'
  | 'workflowVersions'
  | 'restoreWorkflowVersion'
  | 'workflowTriggers'
  | 'workflowTrigger'
  | 'setWorkflowTrigger'
  | 'workflowTriggerEvents'
  | 'runWorkflow'
  | 'workflowRuns'
  | 'workflowRunsPage'
  | 'workflowAverages'
  | 'workflowRun'
  | 'resumeWorkflowRun'
  | 'pauseWorkflowRun'
  | 'cancelWorkflowRun'
  | 'workflowRunEvents'
  | 'startAgenticRun'
  | 'agenticRun'
  | 'cancelAgenticRun'
  | 'sessions'
  | 'sessionsPage'
  | 'archivedSessions'
  | 'archivedGroups'
  | 'archivedSessionIds'
  | 'session'
  | 'sessionEvents'
  | 'aiCostRows'
  | 'hierarchies'
  | 'hierarchy'
  | 'createHierarchy'
  | 'copyHierarchy'
  | 'updateHierarchy'
  | 'deleteHierarchy'
  | 'addHierarchyNode'
  | 'updateHierarchyNode'
  | 'removeHierarchyNode'
  | 'reorderHierarchyNodes'
  | 'resolveHierarchy';

/**
 * @description Shape of a default fake API method implementation.
 * @summary Any function qualifies; the spy factory decides what to wrap it in
 * (identity for stories, `vi.fn` for specs).
 * @typedef {Function} HarnessApiStubMethod
 */
export type HarnessApiStubMethod = (...args: never[]) => unknown;

/**
 * @description Shape of a plain (unspied) fake API method.
 * @summary Used when the core is consumed without a spy factory (stories).
 * @typedef {Function} HarnessApiStub
 */
export type HarnessApiStub = (...args: unknown[]) => unknown;

/**
 * @description Wraps a default fake implementation in the caller's spy type.
 * @summary The default is an identity cast, so the core returns plain
 * functions.
 * @param {HarnessApiStubMethod} implementation The default method body.
 * @return {S} The wrapped method.
 * @function defaultHarnessSpy
 */
function defaultHarnessSpy<S>(implementation: HarnessApiStubMethod): S {
  return implementation as unknown as S;
}

/**
 * @description a fake {@link TaskView} for tests and stories.
 * @summary Merges `overrides` onto a minimal local task; `id`, `title` and
 * `status` are required, the rest default to blank audit metadata.
 * @param {Partial<TaskView>} overrides Field overrides; `id`, `title` and `status` are required.
 * @return {TaskView} The assembled task view.
 * @function taskView
 */
export function taskView(overrides: Partial<TaskView> & { id: string; title: string; status: TaskStatus }): TaskView {
  return {
    description: undefined,
    priority: 'medium' as TaskPriority,
    projectId: undefined,
    parentId: undefined,
    assignee: undefined,
    source: 'local',
    externalId: undefined,
    externalUrl: undefined,
    branch: undefined,
    order: 0,
    labels: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link BoardColumn} for the settings of the columns.
 * @summary Returns a base `backlog` column; any field may be overridden.
 * @param {Partial<BoardColumn>} [overrides] The fields to replace.
 * @return {BoardColumn} The assembled column row.
 * @function boardColumnRow
 */
export function boardColumnRow(overrides: Partial<BoardColumn> = {}): BoardColumn {
  return { id: 'backlog', title: 'Backlog', status: 'backlog', order: 10, origin: 'core', ...overrides };
}

/**
 * @description a fake {@link BoardColumnView} for tests and stories.
 * @summary Returns `{ id, title: id, status, statuses, origin, total, tasks }`;
 * the column title defaults to the id, the status to the first of `statuses`
 * and the origin to `core`.
 * @param {string} id The column id, also the default title.
 * @param {Array<TaskStatus>} statuses The statuses grouped by the column; the first is its `status`.
 * @param {Array<TaskView>} [tasks] The tasks shown in the column.
 * @return {BoardColumnView} The assembled column view.
 * @function boardColumn
 */
export function boardColumn(id: string, statuses: TaskStatus[], tasks: TaskView[] = []): BoardColumnView {
  return { id, title: id, status: statuses[0] ?? 'backlog', statuses, origin: 'core', total: tasks.length, tasks };
}

/**
 * @description a fake {@link BoardView} for tests and stories.
 * @summary Assembles columns with their source descriptors; both default to
 * empty so a bare board renders its empty state.
 * @param {Array<BoardColumnView>} [columns] The board columns.
 * @param {Array<BoardSourceDescriptor>} [sources] The configured board sources.
 * @return {BoardView} The assembled board view.
 * @function boardView
 */
export function boardView(columns: BoardColumnView[] = [], sources: BoardSourceDescriptor[] = []): BoardView {
  return { columns, sources, labels: [], costToday: { amounts: [], priceKnown: true } };
}

/**
 * @description a fake {@link BoardSourceConfig} for tests and stories.
 * @summary Returns the defaults the server fills for a source.
 * @param {Partial<BoardSourceConfig>} [overrides] The fields to replace.
 * @return {BoardSourceConfig} The assembled config.
 * @function boardSourceConfig
 */
export function boardSourceConfig(overrides: Partial<BoardSourceConfig> = {}): BoardSourceConfig {
  return {
    everyMinutes: 0,
    direction: 'pull',
    createTasks: true,
    statusMap: [],
    fieldMap: {},
    network: false,
    writeStatus: false,
    statusBack: [],
    writeEvidence: false,
    writeChange: false,
    ...overrides,
  };
}

/**
 * @description a fake {@link BoardSourceSettingsView} for the board sources settings screen.
 * @summary Returns a source with no binding; any field may be overridden.
 * @param {Partial<BoardSourceSettingsView>} [overrides] The fields to replace.
 * @return {BoardSourceSettingsView} The assembled line.
 * @function boardSourceSettingsView
 */
export function boardSourceSettingsView(
  overrides: Partial<BoardSourceSettingsView> = {}
): BoardSourceSettingsView {
  return {
    sourceId: 'jira',
    title: 'Jira',
    group: 'tickets',
    on: true,
    statuses: [],
    ...overrides,
  };
}

/**
 * @description a fake {@link BoardSourceLogRow} for the log of a board source.
 * @param {Partial<BoardSourceLogRow>} [overrides] The fields to replace.
 * @return {BoardSourceLogRow} The assembled row.
 * @function boardSourceLogRow
 */
export function boardSourceLogRow(overrides: Partial<BoardSourceLogRow> = {}): BoardSourceLogRow {
  return {
    id: 'row-1',
    sourceId: 'jira',
    direction: 'pull',
    outcome: 'created',
    text: 'SAA-1 imported',
    createdAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link TaskRouteView} for tests and stories.
 * @summary The `route` task is derived from the target unless overridden, so a
 * routing spec can assert both the route result and the drawer's refreshed
 * assignee label without composing the task twice.
 */
export function taskRouteView(
  overrides: Partial<TaskRouteView> & {
    taskId: string;
    target: TaskRouteView['target'];
    route?: TaskView;
  }
): TaskRouteView {
  const route =
    overrides.route ??
    taskView({
      id: overrides.taskId,
      title: 'Routed task',
      status: 'todo',
      ...(overrides.target === 'agent' && overrides.agentProfileId ? { agentProfileId: overrides.agentProfileId } : {}),
      ...(overrides.target === 'workflow' && overrides.workflowId ? { workflowId: overrides.workflowId } : {}),
      ...(overrides.target === 'chat' && overrides.sessionId ? { sessionId: overrides.sessionId } : {}),
    });
  const base: TaskRouteView = {
    taskId: overrides.taskId,
    target: overrides.target,
    status: overrides.status ?? 'routed',
    agentProfileId: overrides.agentProfileId,
    workflowId: overrides.workflowId,
    runId: overrides.runId,
    sessionId: overrides.sessionId,
    runStatus: overrides.runStatus,
    route,
  };
  return { ...base, ...overrides, route };
}

/**
 * @description a fake {@link TaskGraphView} for tests and stories.
 * @summary Merges `overrides` onto an empty graph (`nodes`, `edges` and
 * `order` all empty).
 * @param {Partial<TaskGraphView>} [overrides] Field overrides.
 * @return {TaskGraphView} The assembled graph view.
 * @function graphView
 */
export function graphView(overrides: Partial<TaskGraphView> = {}): TaskGraphView {
  return {
    nodes: [],
    edges: [],
    order: [],
    ...overrides,
  };
}

/**
 * @description a fake {@link ProjectView} for tests and stories.
 * @summary Merges `overrides` onto a team-visibility project; `id`, `name`
 * and `key` are required.
 * @param {Partial<ProjectView>} overrides Field overrides; `id`, `name` and `key` are required.
 * @return {ProjectView} The assembled project view.
 * @function projectView
 */
export function projectView(overrides: Partial<ProjectView> & { id: string; name: string; key: string }): ProjectView {
  return {
    description: undefined,
    workspaceId: undefined,
    workspaceIds: overrides.workspaceId ? [overrides.workspaceId] : [],
    defaultBranch: undefined,
    visibility: 'team',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link BudgetView} for tests and stories.
 * @summary Merges `overrides` onto an unset company layer.
 * @param {Partial<BudgetView>} [overrides] Field overrides.
 * @return {BudgetView} The assembled budget view.
 * @function budgetView
 */
export function budgetView(overrides: Partial<BudgetView> = {}): BudgetView {
  return {
    scope: 'company',
    projectId: null,
    limit: 0,
    daily: null,
    currency: 'USD',
    warningThreshold: 0.8,
    hardStopThreshold: 1,
    providerCaps: {},
    agentCaps: {},
    perRun: null,
    perTask: null,
    onCap: 'stop',
    askAbove: null,
    cheaperAtAlert: false,
    spent: 0,
    spentToday: 0,
    spentCurrency: 'USD',
    warningAt: 0,
    hardStopAt: 0,
    usageRatio: 0,
    state: 'unset',
    dailyState: 'unset',
    month: '2026-12',
    callsWithoutPrice: 0,
    uncounted: [],
    providerUsage: [],
    agentUsage: [],
    updatedAt: null,
    ...overrides,
  };
}

/**
 * @description a fake {@link ProjectLine} for tests and stories.
 * @summary Merges `overrides` onto a healthy project with no folder and no number;
 * `id`, `name` and `key` default to a placeholder project.
 * @param {Partial<ProjectLine>} [overrides] Field overrides.
 * @return {ProjectLine} The assembled project line.
 * @function projectLine
 */
export function projectLine(overrides: Partial<ProjectLine> = {}): ProjectLine {
  return {
    id: 'p1',
    name: 'Project',
    key: 'PRJ',
    pinned: false,
    folders: 0,
    openTasks: 0,
    running: 0,
    blocked: 0,
    waiting: 0,
    failedChecks: 0,
    agents: [],
    spend: [],
    priceUnknown: false,
    health: 'healthy',
    reasons: [],
    ...overrides,
  };
}

/**
 * @description a fake {@link ProjectDetail} for tests and stories.
 * @summary Merges `overrides` onto {@link projectLine} with empty folders, tasks,
 * conversations and integrations.
 * @param {Partial<ProjectDetail>} [overrides] Field overrides.
 * @return {ProjectDetail} The assembled project detail.
 * @function projectDetail
 */
export function projectDetail(overrides: Partial<ProjectDetail> = {}): ProjectDetail {
  return {
    ...projectLine(overrides),
    folderList: [],
    tasks: [],
    conversations: [],
    integrations: [],
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkspaceView} for tests and stories.
 * @summary Merges `overrides` onto a workspace whose `path` and `title`
 * derive from the required `workspaceId`; timestamps are fixed at `NOW`.
 * @param {Partial<WorkspaceView>} overrides Field overrides; `workspaceId` is required.
 * @return {WorkspaceView} The assembled workspace view.
 * @function workspaceView
 */
export function workspaceView(overrides: Partial<WorkspaceView> & { workspaceId: string }): WorkspaceView {
  return {
    path: `/workspaces/${overrides.workspaceId}`,
    title: overrides.workspaceId,
    sessionIds: [],
    createdAt: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    ...overrides,
  };
}

/**
 * @description a fake {@link SessionSummary} for tests and stories.
 * @summary Merges `overrides` onto a minimal durable session row; `sessionId`
 * is required and seeds the default title.
 * @param {Partial<SessionSummary> & { sessionId: string }} overrides Field overrides.
 * @return {SessionSummary} The assembled session row.
 * @function sessionSummary
 */
export function sessionSummary(overrides: Partial<SessionSummary> & { sessionId: string }): SessionSummary {
  return {
    title: overrides.sessionId,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkspaceActivityView} for tests and stories.
 * @summary Returns `overrides` as the activity payload; no fields are
 * defaulted because every activity field is optional.
 * @param {Partial<WorkspaceActivityView>} [overrides] Field overrides.
 * @return {WorkspaceActivityView} The assembled activity payload.
 * @function workspaceActivity
 */
export function workspaceActivity(overrides: Partial<WorkspaceActivityView> = {}): WorkspaceActivityView {
  return { ...overrides };
}

/**
 * @description a fake {@link AgentConversationRow} for tests and stories.
 * @summary Defaults the call name and name to the agent id and the state to `rests`.
 * @param {Partial<AgentConversationRow> & { agentId: string }} overrides Field overrides; `agentId` is required.
 * @return {AgentConversationRow} The assembled agent row.
 * @function agentConversationRow
 */
export function agentConversationRow(
  overrides: Partial<AgentConversationRow> & { agentId: string }
): AgentConversationRow {
  return {
    callName: overrides.agentId,
    name: overrides.agentId,
    state: 'rests',
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkspaceIndexStatus} for tests and stories.
 * @summary Merges `overrides` onto a two-slot indexer with zero indexed and
 * pending entries.
 * @param {Partial<WorkspaceIndexStatus>} [overrides] Field overrides.
 * @return {WorkspaceIndexStatus} The assembled indexer status.
 * @function workspaceIndexStatus
 */
export function workspaceIndexStatus(overrides: Partial<WorkspaceIndexStatus> = {}): WorkspaceIndexStatus {
  return {
    indexConcurrency: 2,
    indexLimit: 10,
    indexed: 0,
    pending: 0,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkspaceDirectoryResult} for tests and stories.
 * @summary Merges `overrides` onto a one-level, untruncated listing of the
 * workspace root.
 * @param {Partial<WorkspaceDirectoryResult>} [overrides] Field overrides.
 * @return {WorkspaceDirectoryResult} The assembled directory listing.
 * @function directoryResult
 */
export function directoryResult(overrides: Partial<WorkspaceDirectoryResult> = {}): WorkspaceDirectoryResult {
  return {
    path: '.',
    depth: 1,
    entries: [],
    truncated: false,
    ...overrides,
  };
}

/**
 * @description a fake {@link CredentialBindingView} for tests and stories.
 * @summary Merges `overrides` onto an organization binding whose `secretRef`
 * derives from the required `key`.
 */
export function credentialBindingView(
  overrides: Partial<CredentialBindingView> & {
    id: string;
    key: string;
    scopeType: CredentialBindingView['scopeType'];
    scopeId: string;
  }
): CredentialBindingView {
  return {
    organizationId: 'organization',
    secretRef: `secretRef:${overrides.key}`,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link IntegrationBindingView} for tests and stories.
 * @summary Merges `overrides` onto an enabled organization binding with an
 * empty config.
 */
export function integrationBindingView(
  overrides: Partial<IntegrationBindingView> & {
    id: string;
    provider: string;
    scopeType: IntegrationBindingView['scopeType'];
    scopeId: string;
  }
): IntegrationBindingView {
  return {
    organizationId: 'organization',
    config: {},
    enabled: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link EffectiveCredentialBinding} for tests and stories.
 * @summary Derives the effective scope and source id from the supplied
 * `binding` unless overridden.
 */
export function effectiveCredentialBinding(
  overrides: Partial<EffectiveCredentialBinding> & {
    binding: CredentialBindingView;
  }
): EffectiveCredentialBinding {
  return {
    effectiveScope: overrides.binding.scopeType,
    sourceId: overrides.binding.scopeId,
    ...overrides,
  };
}

/**
 * @description a fake {@link EffectiveIntegrationBinding} for tests and stories.
 * @summary Derives the effective scope and source id from the supplied
 * `binding` unless overridden.
 */
export function effectiveIntegrationBinding(
  overrides: Partial<EffectiveIntegrationBinding> & {
    binding: IntegrationBindingView;
  }
): EffectiveIntegrationBinding {
  return {
    effectiveScope: overrides.binding.scopeType,
    sourceId: overrides.binding.scopeId,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkspaceFileText} for tests and stories.
 * @summary Merges `overrides` onto a complete first window of a small file
 * (`hello`, one line, eof reached).
 * @param {Partial<WorkspaceFileText>} [overrides] Field overrides.
 * @return {WorkspaceFileText} The assembled file-text window.
 * @function fileText
 */
export function fileText(overrides: Partial<WorkspaceFileText> = {}): WorkspaceFileText {
  return {
    path: 'README.md',
    offset: 0,
    limit: 4000,
    lines: 1,
    text: 'hello',
    eof: true,
    truncated: false,
    totalLines: 1,
    totalBytes: 5,
    ...overrides,
  };
}

/**
 * @description a fake {@link AgentProfileView} for tests and stories.
 * @summary Merges `overrides` onto a minimal profile; `id` and `name` are required.
 * @returns {AgentProfileView}
 * @function agentProfileView
 */
export function agentProfileView(
  overrides: Partial<AgentProfileView> & { id: string; name: string }
): AgentProfileView {
  return {
    description: undefined,
    persona: '',
    provider: undefined,
    model: 'mock-model',
    cheapModel: undefined,
    fallbackModel: undefined,
    tools: [],
    memory: undefined,
    handoff: undefined,
    settings: undefined,
    revision: 0,
    publishedRevision: undefined,
    createdAt: NOW,
    updatedAt: NOW,
    publishedAt: undefined,
    ...overrides,
  };
}

/**
 * @description a fake {@link AgentProfileVersionView} for tests and stories.
 * @summary Merges `overrides` onto a snapshot with a fixed content hash.
 * @returns {AgentProfileVersionView}
 * @function agentProfileVersion
 */
export function agentProfileVersion(
  overrides: Partial<AgentProfileVersionView> & {
    id: string;
    agentProfileId: string;
    revision: number;
  }
): AgentProfileVersionView {
  return {
    contentHash: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    snapshot: {
      name: 'Agent',
      persona: '',
      model: 'mock-model',
      tools: [],
    },
    createdAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link AgentTestBenchResult} for tests and stories.
 * @summary Merges `overrides` onto a minimal test-bench result.
 * @returns {AgentTestBenchResult}
 * @function agentTestBenchResult
 */
export function agentTestBenchResult(overrides: Partial<AgentTestBenchResult> = {}): AgentTestBenchResult {
  return {
    agentProfileId: 'agent-1',
    provider: 'mock',
    model: 'mock-model',
    output: 'bench output',
    inputTokens: 10,
    outputTokens: 5,
    totalCost: 0.001,
    currency: 'USD',
    ...overrides,
  };
}

/**
 * @description a fake {@link AgenticRunView} for tests and stories.
 * @summary Merges `overrides` onto a running run with a single orchestrator
 * session; callers add child sessions to exercise the delegation tree.
 * @returns {AgenticRunView}
 * @function agenticRunView
 */
export function agenticRunView(overrides: Partial<AgenticRunView> = {}): AgenticRunView {
  const rootSessionId = overrides.rootSessionId ?? 'session-root';
  const rootAgentId = overrides.rootAgentId ?? 'agent-1';
  return {
    runId: 'run-1',
    rootSessionId,
    rootAgentId,
    status: 'running',
    usage: { inputTokens: 12, outputTokens: 8, totalTokens: 20 },
    budget: {
      maxDepth: 3,
      maxChildren: 5,
      maxSteps: 20,
      maxTokens: 100000,
      maxOutputTokensPerCall: 4096,
    },
    sessions: [
      {
        sessionId: rootSessionId,
        parentSessionId: null,
        agentId: rootAgentId,
        label: 'Orchestrator',
        depth: 0,
      },
    ],
    budgetExceeded: false,
    createdAt: NOW,
    updatedAt: NOW,
    error: undefined,
    ...overrides,
  };
}

/**
 * @description a fake {@link AgenticSessionEvent} for tests and stories.
 * @summary Merges `overrides` onto a `user/message` event; `id` and
 * `sessionId` are required.
 * @returns {AgenticSessionEvent}
 * @function agenticSessionEvent
 */
export function agenticSessionEvent(
  overrides: Partial<AgenticSessionEvent> & { id: string; sessionId: string }
): AgenticSessionEvent {
  return {
    seq: 0,
    type: 'user/message',
    payload: { message: { content: 'hello' } },
    ts: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link AgentHierarchyNodeView} for tests and stories.
 * @summary Merges `overrides` onto a depth-0, order-0 node; `id`,
 * `hierarchyId`, and `agentProfileId` are required.
 * @returns {AgentHierarchyNodeView}
 * @function agentHierarchyNodeView
 */
export function agentHierarchyNodeView(
  overrides: Partial<AgentHierarchyNodeView> & {
    id: string;
    hierarchyId: string;
    agentProfileId: string;
  }
): AgentHierarchyNodeView {
  return {
    parentNodeId: undefined,
    parentAgentProfileId: undefined,
    depth: 0,
    order: 0,
    instructions: undefined,
    label: undefined,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link AgentHierarchyView} for tests and stories.
 * @summary Merges `overrides` onto a hierarchy whose default single node is the
 * root; `id`, `name`, and `rootAgentId` are required. `nodeCount` always tracks
 * the supplied `nodes` unless explicitly overridden.
 * @returns {AgentHierarchyView}
 * @function agentHierarchyView
 */
export function agentHierarchyView(
  overrides: Partial<AgentHierarchyView> & {
    id: string;
    name: string;
    rootAgentId: string;
  }
): AgentHierarchyView {
  const nodes = overrides.nodes ?? [
    agentHierarchyNodeView({
      id: `${overrides.id}-root`,
      hierarchyId: overrides.id,
      agentProfileId: overrides.rootAgentId,
    }),
  ];
  return {
    description: undefined,
    maxDepth: 3,
    maxNodes: 32,
    namespace: undefined,
    ownerId: undefined,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
    nodeCount: overrides.nodeCount ?? nodes.length,
    nodes,
  };
}

/**
 * @description a fake {@link ResolvedAgentHierarchyNode} for tests and stories.
 * @summary Merges `overrides` onto an empty leaf; `nodeId`, `agentProfileId`,
 * and `name` are required. Callers attach `children` to build a tree.
 * @returns {ResolvedAgentHierarchyNode}
 * @function resolvedHierarchyNode
 */
export function resolvedHierarchyNode(
  overrides: Partial<ResolvedAgentHierarchyNode> & {
    nodeId: string;
    agentProfileId: string;
    name: string;
  }
): ResolvedAgentHierarchyNode {
  return {
    description: undefined,
    persona: '',
    provider: undefined,
    model: 'mock-model',
    cheapModel: undefined,
    fallbackModel: undefined,
    tools: [],
    memory: undefined,
    handoff: undefined,
    settings: undefined,
    instructions: undefined,
    label: undefined,
    depth: 0,
    order: 0,
    children: [],
    ...overrides,
  };
}

/**
 * @description a fake {@link ResolvedAgentHierarchy} for tests and stories.
 * @summary Merges `overrides` onto a one-root tree; `hierarchyId` and
 * `rootAgentId` are required.
 * @returns {ResolvedAgentHierarchy}
 * @function resolvedAgentHierarchy
 */
export function resolvedAgentHierarchy(
  overrides: Partial<ResolvedAgentHierarchy> & {
    hierarchyId: string;
    rootAgentId: string;
  }
): ResolvedAgentHierarchy {
  const root =
    overrides.root ??
    resolvedHierarchyNode({
      nodeId: `${overrides.hierarchyId}-root`,
      agentProfileId: overrides.rootAgentId,
      name: 'Orchestrator',
    });
  return {
    name: 'Hierarchy',
    maxDepth: 3,
    maxNodes: 32,
    namespace: undefined,
    ownerId: undefined,
    ...overrides,
    root,
  };
}

/**
 * @description a fake {@link WorkflowView.mix} block composition for tests and stories.
 * @summary Merges `overrides` onto a zeroed per-kind count map.
 * @returns {BlockMix}
 * @function blockMix
 */
export function blockMix(overrides: Partial<WorkflowView['mix']> = {}): WorkflowView['mix'] {
  return {
    badge: 'deterministic',
    deterministic: 0,
    llm: 0,
    control: 0,
    total: 0,
    counts: {
      trigger: 0,
      llm: 0,
      agent: 0,
      human: 0,
      command: 0,
      branch: 0,
      parallel: 0,
      merge: 0,
      notify: 0,
    },
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkflowBlock} for tests and stories.
 * @summary Returns `{ id, kind, label: id }` merged with `overrides`.
 * @returns {WorkflowBlock}
 * @function workflowBlock
 */
export function workflowBlock(
  id: string,
  kind: WorkflowBlock['kind'],
  overrides: Partial<WorkflowBlock> = {}
): WorkflowBlock {
  return { id, kind, label: id, ...overrides };
}

/**
 * @description a fake {@link WorkflowView} for tests and stories.
 * @summary Merges `overrides` onto a view with a single-trigger document; `id` and `name` are required.
 * @returns {WorkflowView}
 * @function workflowView
 */
export function workflowView(overrides: Partial<WorkflowView> & { id: string; name: string }): WorkflowView {
  const document: WorkflowDocument = overrides.document ?? {
    nodes: [workflowBlock('trigger-1', 'trigger')],
    edges: [],
    entry: 'trigger-1',
  };
  return {
    description: undefined,
    projectId: undefined,
    revision: 0,
    publishedRevision: undefined,
    document,
    mix: blockMix({ total: document.nodes.length }),
    badge: 'deterministic',
    valid: true,
    issues: [],
    warnings: [],
    createdAt: NOW,
    updatedAt: NOW,
    publishedAt: undefined,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkflowVersionView} for tests and stories.
 * @summary Merges `overrides` onto a published snapshot with a fixed content hash.
 * @returns {WorkflowVersionView}
 * @function workflowVersion
 */
export function workflowVersion(
  overrides: Partial<WorkflowVersionView> & {
    id: string;
    workflowId: string;
    revision: number;
  }
): WorkflowVersionView {
  return {
    contentHash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
    document: {
      nodes: [workflowBlock('trigger-1', 'trigger')],
      edges: [],
      entry: 'trigger-1',
    },
    mix: blockMix(),
    badge: 'deterministic',
    createdAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkflowTriggerView} for tests and stories.
 * @summary Merges `overrides` onto a by-hand trigger that is off; any field may be overridden.
 * @param {Partial<WorkflowTriggerView>} [overrides] The fields to replace.
 * @return {WorkflowTriggerView} The assembled trigger view.
 * @function workflowTriggerView
 */
export function workflowTriggerView(
  overrides: Partial<WorkflowTriggerView> = {}
): WorkflowTriggerView {
  return {
    workflowId: 'wf-1',
    name: 'Workflow',
    trigger: { kind: 'manual' },
    on: false,
    atOnce: 3,
    perHour: 20,
    waiting: 0,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkflowTriggerEventRow} for tests and stories.
 * @summary Merges `overrides` onto a started event with a run; any field may be overridden.
 * @param {Partial<WorkflowTriggerEventRow>} [overrides] The fields to replace.
 * @return {WorkflowTriggerEventRow} The assembled event row.
 * @function workflowTriggerEventRow
 */
export function workflowTriggerEventRow(
  overrides: Partial<WorkflowTriggerEventRow> = {}
): WorkflowTriggerEventRow {
  return {
    id: 'trg-1',
    workflowId: 'wf-1',
    kind: 'task',
    eventId: 'event-1',
    text: 'A card was created',
    data: {},
    outcome: 'started',
    runId: 'run-1',
    createdAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkflowRunView} for tests and stories.
 * @summary Merges `overrides` onto a succeeded run; `id` and `workflowId` are required.
 * @returns {WorkflowRunView}
 * @function workflowRunView
 */
export function workflowRunView(
  overrides: Partial<WorkflowRunView> & { id: string; workflowId: string }
): WorkflowRunView {
  return {
    workflowRevision: 0,
    status: 'succeeded',
    input: '',
    results: [],
    costByBlock: {},
    totalCost: 0,
    totalTokens: 0,
    currency: 'USD',
    cause: { kind: 'person' },
    startedAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * @description a fake {@link WorkflowRunEvent} for tests and stories.
 * @summary Defaults to a `workflow/run-start` frame and merges `overrides`;
 * `seq`, `type`, and `payload` are the fields a test usually drives.
 * @returns {WorkflowRunEvent}
 * @function workflowRunEvent
 */
export function workflowRunEvent(overrides: Partial<WorkflowRunEvent> = {}): WorkflowRunEvent {
  return {
    runId: 'run-1',
    workflowId: 'wf-1',
    seq: 1,
    type: 'workflow/run-start',
    payload: { status: 'running' },
    ts: NOW,
    ...overrides,
  };
}

/**
 * @description a fake workflow validation response for tests and stories.
 * @summary Defaults to `{ valid: true, issues: [] }` and accepts overrides.
 * @returns {object}
 * @function workflowValidation
 */
export function workflowValidation(
  overrides: {
    valid?: boolean;
    issues?: WorkflowValidationIssue[];
    warnings?: WorkflowValidationIssue[];
  } = {}
): { valid: boolean; issues: WorkflowValidationIssue[]; warnings: WorkflowValidationIssue[] } {
  return {
    valid: overrides.valid ?? true,
    issues: overrides.issues ?? [],
    warnings: overrides.warnings ?? [],
  };
}

/** What a list asks of `sessionsPage`. */
interface SessionsPageQuery {
  page: number;
  limit: number;
  workspace?: string;
  search?: string;
}

/**
 * One page as the server gives it, from what the fake answers to `sessions` and to its baseline, so a spec states only its
 * conversations: no archived and no delegated one, the pinned, orchestration and agent ones apart, the search over every title.
 */
function pageOfSessions(api: Record<HarnessApiMethod, unknown>, query: SessionsPageQuery): Observable<unknown> {
  const call = (method: HarnessApiMethod): Observable<any> => {
    const stub = api[method] as { getMockImplementation?: () => (() => Observable<any>) | undefined } & (() => Observable<any>);
    return (method === 'sessions' ? stub : (stub.getMockImplementation?.() ?? stub))();
  };
  return combineLatest([call('sessions'), call('workspaceBaseline')]).pipe(
    take(1),
    map(([sessions, baseline]) => {
      const { items, archivedSessionIds, pinnedSessionIds } = baseline as WorkspaceBaselineView;
      const owned = new Set(items.find(({ workspaceId }) => workspaceId === query.workspace)?.sessionIds ?? []);
      const archived = new Set([...(archivedSessionIds ?? []), ...items.flatMap((item) => item.activity?.archivedSessionIds ?? [])]);
      const search = query.search?.toLowerCase() ?? '';
      const listed = (sessions as SessionSummary[])
        .filter(
          (session) =>
            !archived.has(session.sessionId) &&
            session.status !== 'archived' &&
            !DELEGATED_SESSION_ORIGINS.has(session.origin ?? '') &&
            (!query.workspace || (session.workspaceId ?? 'none') === query.workspace || owned.has(session.sessionId)) &&
            session.title.toLowerCase().includes(search)
        )
        .sort((left, right) => +new Date(right.updatedAt) - +new Date(left.updatedAt) || left.sessionId.localeCompare(right.sessionId));
      const pinned = search ? [] : (pinnedSessionIds ?? []);
      const orchestrationIds = search
        ? []
        : listed
            .filter((session) => !!session.orchestration && !pinned.includes(session.sessionId))
            .map(({ sessionId }) => sessionId);
      const agentIds = search
        ? []
        : listed
            .filter(
              (session) =>
                session.agentMain === true &&
                !pinned.includes(session.sessionId) &&
                !orchestrationIds.includes(session.sessionId)
            )
            .map(({ sessionId }) => sessionId);
      const rows = listed.filter(
        ({ sessionId }) =>
          !pinned.includes(sessionId) && !orchestrationIds.includes(sessionId) && !agentIds.includes(sessionId)
      );
      return {
        rows: rows.slice((query.page - 1) * query.limit, query.page * query.limit),
        total: rows.length,
        pinned: query.page === 1 ? listed.filter(({ sessionId }) => pinned.includes(sessionId)) : [],
        orchestrations:
          query.page === 1 ? listed.filter(({ sessionId }) => orchestrationIds.includes(sessionId)) : [],
        agents: query.page === 1 ? listed.filter(({ sessionId }) => agentIds.includes(sessionId)) : [],
      };
    })
  );
}

/**
 * Builds a fully stubbed `HarnessUiApi` without any test-framework dependency.
 * @description Create a synchronous fake of the whole harness API.
 * @summary Every method returns a synchronous `of(...)` value (empty for
 * collections, a representative view for single reads). Each default
 * implementation is wrapped by `spy` (identity by default, so stories get
 * plain functions; the test adapter passes `vi.fn`). Overrides replace the
 * wrapped methods after creation.
 * @template S The spy type each method is wrapped into.
 * @param {(implementation: HarnessApiStubMethod) => S} [spy] Wrapper applied to every default implementation.
 * @return {Record<HarnessApiMethod, S>} The fake API.
 * @function createHarnessApi
 */
export function createHarnessApi<S = HarnessApiStub>(
  spy: (implementation: HarnessApiStubMethod) => S = defaultHarnessSpy
): Record<HarnessApiMethod, S> {
  const intake: BoardIntakeResult = { sourceId: 'src', imported: [], skipped: 0 };
  const cycle: CycleReport = { hasCycle: false, cycle: [] };

  // A baseline built from this fake's own workspaces: a spec that overrides `workspaces` keeps
  // feeding the list, and one that overrides `workspaceBaseline` supplies pins and marks itself.
  // The closure reads the built fake when called.
  const apiRef: { base?: Record<HarnessApiMethod, S> } = {};
  const base: Record<HarnessApiMethod, S> = {
    board: spy(() => of(boardView())),
    boardColumnTasks: spy(() => of({ tasks: [], total: 0 })),
    boardArchive: spy(() => of({ count: 0 })),
    task: spy(() => of(taskView({ id: 'task-1', title: 'Task', status: 'todo' }))),
    boardUsage: spy(() => of({ rows: [], tasks: [], finished: 0 })),
    orchestrations: spy(() => of({ rows: [], total: 0 })),
    boardSources: spy(() => of([])),
    boardSourceSettings: spy(() => of([])),
    saveBoardSource: spy(() => of(boardSourceSettingsView())),
    forgetBoardSource: spy(() => of({ removed: true })),
    testBoardSource: spy(() => of({ ok: true })),
    boardSourceLog: spy(() => of({ rows: [], total: 0 })),
    boardLinks: spy(() => of({ imported: [], refused: [] })),
    boardColumns: spy(() => of([])),
    createBoardColumn: spy(() =>
      of(boardColumnRow({ id: 'own:new', title: 'New column', status: 'backlog', order: 70, origin: 'person', revision: 1 }))
    ),
    changeBoardColumn: spy(() =>
      of(boardColumnRow({ id: 'todo', title: 'To Do', status: 'todo', order: 20, origin: 'core', revision: 1 }))
    ),
    orderBoardColumns: spy(() => of([])),
    removeBoardColumn: spy(() => of({ id: 'own:new', reset: false })),
    boardIntake: spy(() => of(intake)),
    tasks: spy(() => of([])),
    createTask: spy(() => of(taskView({ id: 'created', title: 'Created', status: 'todo' }))),
    updateTask: spy(() => of(taskView({ id: 'updated', title: 'Updated', status: 'todo' }))),
    transitionTask: spy(() => of(taskView({ id: 'transitioned', title: 'Transitioned', status: 'todo' }))),
    moveTaskToColumn: spy(() => of(taskView({ id: 'moved', title: 'Moved', status: 'todo' }))),
    startTask: spy(() => of(taskView({ id: 'started', title: 'Started', status: 'in_progress' }))),
    cancelTask: spy(() => of(taskView({ id: 'cancelled', title: 'Cancelled', status: 'cancelled' }))),
    retryTask: spy(() => of(taskView({ id: 'retried', title: 'Retried', status: 'in_progress' }))),
    stopTask: spy(() => of(taskView({ id: 'stopped', title: 'Stopped', status: 'blocked' }))),
    approveTask: spy(() => of(taskView({ id: 'approved', title: 'Approved', status: 'done' }))),
    taskChecks: spy(() =>
      of({
        workspaceId: '',
        source: 'none',
        setupMinutes: 30,
        checks: [],
      } satisfies ChecksView)
    ),
    approveTaskChecks: spy(() =>
      of(taskView({ id: 'checks-approved', title: 'Checks approved', status: 'in_progress' }))
    ),
    workspaceChecks: spy(() =>
      of({
        workspaceId: '',
        source: 'none',
        setupMinutes: 30,
        checks: [],
      } satisfies ChecksView)
    ),
    saveWorkspaceChecks: spy(() =>
      of({
        workspaceId: '',
        source: 'stored',
        setupMinutes: 30,
        checks: [],
      } satisfies ChecksView)
    ),
    approveWorkspaceChecks: spy(() =>
      of({
        workspaceId: '',
        source: 'file',
        setupMinutes: 30,
        checks: [],
      } satisfies ChecksView)
    ),
    suggestWorkspaceChecks: spy(() => of({ setupMinutes: 30, checks: [] })),
    writeWorkspaceChecks: spy(() =>
      of({
        workspaceId: '',
        source: 'file',
        setupMinutes: 30,
        checks: [],
      } satisfies ChecksView)
    ),
    runWorkspaceChecks: spy(() => of({ names: [] })),
    stopWorkspaceChecks: spy(() => of({ stopped: 0 })),
    lastWorkspaceChecks: spy(() => of([])),
    workspaceCheckRuns: spy(() => of({ rows: [], total: 0 })),
    workspaceCheckLog: spy(() => of({ log: '', cut: false })),
    removeTaskFolder: spy(() =>
      of(taskView({ id: 'folder-removed', title: 'Folder removed', status: 'done' }))
    ),
    taskRoute: spy(() =>
      of({
        task: taskView({ id: 'task-1', title: 'Task', status: 'todo' }),
        target: null,
      } satisfies TaskRouteCurrentView)
    ),
    approvalAccess: spy(() => of({ secret: null })),
    routeTask: spy(() =>
      of({
        taskId: 'task-1',
        target: 'agent',
        status: 'routed',
        route: taskView({ id: 'task-1', title: 'Task', status: 'todo' }),
      } satisfies TaskRouteView)
    ),
    unrouteTask: spy(() => of(taskView({ id: 'task-1', title: 'Task', status: 'todo' }))),
    decomposeTask: spy(() => of([])),
    taskDependencies: spy(() => of([])),
    taskThread: spy(() => of({ rows: [], more: false })),
    taskEvidence: spy(() => of({ checks: [], verdicts: [] })),
    taskPullRequest: spy(() =>
      of({
        host: 'github.com',
        repository: 'o/r',
        number: 42,
        url: 'https://github.com/o/r/pull/42',
        checks: 'none',
        conflict: false,
        failed: [],
        unsentTotal: 0,
        unsent: [],
      } satisfies TaskPullRequestView)
    ),
    checkTaskPullRequest: spy(() =>
      of({
        host: 'github.com',
        repository: 'o/r',
        number: 42,
        url: 'https://github.com/o/r/pull/42',
        checks: 'none',
        conflict: false,
        failed: [],
        unsentTotal: 0,
        unsent: [],
      } satisfies TaskPullRequestView)
    ),
    sendTaskPullRequest: spy(() => of(taskView({ id: 'task-1', title: 'Task', status: 'in_review' }))),
    finishTaskPullRequest: spy(() => of(taskView({ id: 'task-1', title: 'Task', status: 'done' }))),
    taskCostLeft: spy(() => of({ known: false, spent: 0, counted: 0, uncounted: 0 })),
    requestTaskChanges: spy(() => of(taskView({ id: 'changes', title: 'Changes asked', status: 'in_progress' }))),
    answerTaskQuestion: spy(() => of({ answered: true })),
    messageTask: spy(() =>
      of({
        id: 'message-1',
        taskId: 'task-1',
        kind: 'message',
        author: 'person',
        text: 'hello',
        createdAt: NOW,
      })
    ),
    reviewTask: spy(() => of(taskView({ id: 'reviewed', title: 'Review again', status: 'in_review' }))),
    setTaskDependencies: spy(() => of([])),
    graph: spy(() => of(graphView())),
    validateGraph: spy(() => of(cycle)),
    previewTaskPlan: spy(() =>
      of({ add: [], change: [], cancel: [], keep: [], token: 'plan-token' })
    ),
    applyTaskPlan: spy(() => of([])),
    taskParents: spy(() => of([])),
    moveTaskUnder: spy(() => of(taskView({ id: 'moved', title: 'Moved', status: 'todo' }))),
    projects: spy(() => of([])),
    project: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    createProject: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    updateProject: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    pauseProject: spy(() =>
      of({
        project: projectView({ id: 'p1', name: 'Project', key: 'PRJ', pausedAt: NOW }),
        stopped: { tasks: [], workflows: [], conversations: [] },
      })
    ),
    resumeProject: spy(() =>
      of({
        project: projectView({ id: 'p1', name: 'Project', key: 'PRJ' }),
        started: [],
        failed: [],
      })
    ),
    archiveProject: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ', archivedAt: NOW }))),
    restoreProject: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    projectsOverview: spy(() =>
      of({
        totals: {
          active: 0,
          paused: 0,
          archived: 0,
          openTasks: 0,
          running: 0,
          blocked: 0,
          attention: 0,
          spend: [],
          priceUnknown: false,
          budgetLeft: [],
          budgeted: 0,
        },
        projects: [],
      } satisfies ProjectsOverview)
    ),
    projectTasks: spy(() => of({ rows: [], total: 0 })),
    projectDetail: spy((id: string) => of(projectDetail({ id }))),
    budgets: spy(() =>
      of({
        company: budgetView(),
        projects: [],
        alerts: [],
      } satisfies BudgetsView)
    ),
    updateBudget: spy(() => of(budgetView())),
    workspaces: spy(() => of([])),
    workspaceBaseline: spy(() =>
      (apiRef.base!.workspaces as unknown as () => Observable<WorkspaceView[]>)().pipe(
        map((items) => ({
          items,
          workspaceIds: items.map((item) => item.workspaceId),
          archivedSessionIds: items.flatMap((item) => item.activity?.archivedSessionIds ?? []),
          pinnedSessionIds: [],
          unreadSessionIds: [],
        } satisfies WorkspaceBaselineView))
      )
    ),
    createWorkspace: spy(() => of({ workspace: workspaceView({ workspaceId: 'w1' }), created: true })),
    renameWorkspace: spy((workspaceId: string, title: string) => of({ workspace: workspaceView({ workspaceId, title }) })),
    workspaceBranch: spy(() => of({ branch: null })),
    workspacePickerList: spy(() => of({ path: '/tmp', entries: [], truncated: false })),
    workspacePickerCreate: spy(() => of('/tmp/created')),
    hostDirectoryList: spy(() => of({ path: '/tmp', entries: [], truncated: false })),
    hostDirectoryCreate: spy(() => of('/tmp/created')),
    hostDirectoryPickAvailable: spy(() => of({ available: false })),
    hostDirectoryPick: spy(() => of({ path: null })),
    projectSuggestion: spy(() => of(null)),
    workspaceFileMeta: spy(() => of({ path: 'README.md', type: 'file', size: 0, mtimeMs: 0 })),
    workspaceFileBlob: spy(() => of(new Blob([]))),
    workspaceFiles: spy(() => of(directoryResult())),
    workspaceFile: spy(() => of(fileText())),
    archiveWorkspaceSession: spy(() => of({ archivedSessionIds: [] } satisfies WorkspaceArchiveValue)),
    unarchiveWorkspaceSession: spy(() => of({ archivedSessionIds: [] } satisfies WorkspaceArchiveValue)),
    pinSession: spy((sessionId: string) =>
      of({ pinnedSessionIds: [sessionId] } satisfies WorkspacePinValue)
    ),
    unpinSession: spy(() => of({ pinnedSessionIds: [] } satisfies WorkspacePinValue)),
    markSessionUnread: spy((sessionId: string) =>
      of({ unreadSessionIds: [sessionId] } satisfies WorkspaceUnreadValue)
    ),
    markSessionRead: spy(() => of({ unreadSessionIds: [] } satisfies WorkspaceUnreadValue)),
    renameSession: spy((sessionId: string, title: string) =>
      of({ sessionId, title } satisfies SessionRenameValue)
    ),
    forkSession: spy((sessionId: string) =>
      of({ sessionId: `${sessionId}-fork`, sourceSessionId: sessionId, boundarySeq: 0 } satisfies SessionForkValue)
    ),
    deleteSession: spy((sessionId: string) =>
      of({ sessionId, removed: [sessionId] } satisfies SessionDeleteValue)
    ),
    assignProjectWorkspace: spy(() =>
      of(projectView({ id: 'p1', name: 'Project', key: 'PRJ', workspaceId: 'ws-1' }))
    ),
    clearProjectWorkspace: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    workspaceProjects: spy(() => of([])),
    assignWorkspaceProject: spy(() =>
      of(projectView({ id: 'p1', name: 'Project', key: 'PRJ', workspaceId: 'ws-1' }))
    ),
    unassignWorkspaceProject: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    addProjectWorkspace: spy(() =>
      of(projectView({ id: 'p1', name: 'Project', key: 'PRJ', workspaceId: 'ws-1' }))
    ),
    removeProjectWorkspace: spy(() => of(projectView({ id: 'p1', name: 'Project', key: 'PRJ' }))),
    changes: spy(() => of({ rows: [] as ChangeRecordView[], total: 0 })),
    credentials: spy(() => of([])),
    createCredential: spy(() =>
      of(credentialBindingView({ id: 'cred-1', key: 'KEY', scopeType: 'project', scopeId: 'p1' }))
    ),
    updateCredential: spy(() =>
      of(credentialBindingView({ id: 'cred-1', key: 'KEY', scopeType: 'project', scopeId: 'p1' }))
    ),
    deleteCredential: spy(() => of({ deleted: true as const })),
    effectiveCredential: spy(() =>
      of(
        effectiveCredentialBinding({
          binding: credentialBindingView({
            id: 'cred-1',
            key: 'KEY',
            scopeType: 'organization',
            scopeId: 'organization',
          }),
        })
      )
    ),
    integrations: spy(() => of([])),
    createIntegration: spy(() =>
      of(integrationBindingView({ id: 'int-1', provider: 'jira', scopeType: 'project', scopeId: 'p1' }))
    ),
    updateIntegration: spy(() =>
      of(integrationBindingView({ id: 'int-1', provider: 'jira', scopeType: 'project', scopeId: 'p1' }))
    ),
    deleteIntegration: spy(() => of({ deleted: true as const })),
    effectiveIntegration: spy(() =>
      of(
        effectiveIntegrationBinding({
          binding: integrationBindingView({
            id: 'int-1',
            provider: 'jira',
            scopeType: 'organization',
            scopeId: 'organization',
          }),
        })
      )
    ),
    agents: spy(() => of([])),
    agentsSettings: spy(() => of({ worktrees: true })),
    agentConversations: spy(() => of([])),
    openAgentConversation: spy((body: { agentId?: string; workspaceId?: string }) =>
      of(
        sessionSummary({
          sessionId: body?.agentId ? `agent-main-${body.agentId}` : 'agent-main-1',
          ...(body?.workspaceId ? { workspaceId: body.workspaceId } : {}),
          agentMain: true,
          ...(body?.agentId ? { agentProfileId: body.agentId } : {}),
        })
      )
    ),
    createRoom: spy((body: { workspaceId?: string; title?: string }) =>
      of(
        sessionSummary({
          sessionId: 'room-1',
          title: body?.title ?? 'New room',
          ...(body?.workspaceId ? { workspaceId: body.workspaceId } : {}),
          room: { members: [] },
        })
      )
    ),
    updateRoom: spy((id: string, patch: { add?: string[]; remove?: string[]; lead?: string | null }) =>
      of(
        sessionSummary({
          sessionId: id,
          title: 'New room',
          room: {
            members: [...(patch?.add ?? [])].filter((member) => !(patch?.remove ?? []).includes(member)),
            ...(typeof patch?.lead === 'string' ? { lead: patch.lead } : {}),
          },
        })
      )
    ),
    createOrchestration: spy((body: { sessionId?: string; workspaceId?: string; teamId?: string; worktrees?: boolean }) =>
      of(
        sessionSummary({
          sessionId: body?.sessionId ?? 'orchestration-1',
          ...(body?.workspaceId ? { workspaceId: body.workspaceId } : {}),
          ...(body?.teamId ? { orchestration: { teamId: body.teamId, worktrees: body.worktrees === true } } : {}),
        })
      )
    ),
    workflows: spy(() => of([])),
    workflow: spy(() => of(workflowView({ id: 'wf-1', name: 'Workflow' }))),
    createWorkflow: spy(() => of(workflowView({ id: 'wf-1', name: 'Workflow' }))),
    updateWorkflow: spy(() => of(workflowView({ id: 'wf-1', name: 'Workflow' }))),
    deleteWorkflow: spy(() => of({ removed: true })),
    validateWorkflowDocument: spy(() => of(workflowValidation())),
    publishWorkflow: spy(() => of(workflowVersion({ id: 'wf-1:v1', workflowId: 'wf-1', revision: 1 }))),
    workflowVersions: spy(() => of([])),
    restoreWorkflowVersion: spy(() => of(workflowView({ id: 'wf-1', name: 'Workflow' }))),
    runWorkflow: spy(() => of(workflowRunView({ id: 'run-1', workflowId: 'wf-1' }))),
    workflowRuns: spy(() => of([])),
    workflowRunsPage: spy(() => of({ runs: [], total: 0 })),
    workflowAverages: spy(() => of({})),
    workflowRun: spy(() => of(workflowRunView({ id: 'run-1', workflowId: 'wf-1' }))),
    resumeWorkflowRun: spy(() => of(workflowRunView({ id: 'run-1', workflowId: 'wf-1' }))),
    pauseWorkflowRun: spy(() => of(workflowRunView({ id: 'run-1', workflowId: 'wf-1', status: 'running', pausing: true }))),
    cancelWorkflowRun: spy(() => of({ runId: 'run-1', cancelled: true, status: 'cancelled' as const })),
    workflowRunEvents: spy(() => of([])),
    workflowTriggers: spy(() => of({ triggers: [], waitingRuns: [] })),
    workflowTrigger: spy(() =>
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Workflow' }))
    ),
    setWorkflowTrigger: spy(() =>
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Workflow' }))
    ),
    workflowTriggerEvents: spy(() => of({ rows: [], total: 0 })),
    startAgenticRun: spy(() => of(agenticRunView())),
    agenticRun: spy(() => of(agenticRunView())),
    cancelAgenticRun: spy(() => of({ runId: 'run-1', cancelled: true })),
    sessions: spy(() => of([])),
    sessionsPage: spy((query) => pageOfSessions(apiRef.base!, query as SessionsPageQuery)),
    archivedSessions: spy(() => of({ rows: [], total: 0 })),
    archivedGroups: spy(() => of([])),
    archivedSessionIds: spy(() => of({ ids: [] })),
    session: spy(() => of(sessionSummary({ sessionId: 'session' }))),
    sessionEvents: spy(() => of([])),
    aiCostRows: spy(() => of([])),
    hierarchies: spy(() => of([])),
    hierarchy: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    createHierarchy: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    copyHierarchy: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy (copy)',
          rootAgentId: 'agent-1',
        })
      )
    ),
    updateHierarchy: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    deleteHierarchy: spy(() => of({ id: 'hierarchy-1', removed: true as const })),
    addHierarchyNode: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    updateHierarchyNode: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    removeHierarchyNode: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    reorderHierarchyNodes: spy(() =>
      of(
        agentHierarchyView({
          id: 'hierarchy-1',
          name: 'Hierarchy',
          rootAgentId: 'agent-1',
        })
      )
    ),
    resolveHierarchy: spy(() =>
      of(
        resolvedAgentHierarchy({
          hierarchyId: 'hierarchy-1',
          rootAgentId: 'agent-1',
        })
      )
    ),
  };

  apiRef.base = base;
  return base;
}
