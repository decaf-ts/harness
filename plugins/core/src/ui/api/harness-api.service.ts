import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { AgentConversationRow, AgentProfileView, ArchivedGroup, SessionListPage, SessionPage, SessionPageFilter } from '@decaf-ts/harness/shared';
import type { HarnessApprovalAccess, HarnessApprovalHeaders } from '../approval/approval.types';
import type { AddAgentHierarchyNodeRequest, AgentHierarchyView, CreateAgentHierarchyRequest, ReorderAgentHierarchyRequest, ResolvedAgentHierarchy, UpdateAgentHierarchyNodeRequest, UpdateAgentHierarchyRequest } from "./types/hierarchy";
import type { AgenticCancelResult, AgenticRunRequest, AgenticRunView, AgenticSessionEvent, SessionSummary } from "./types/agentic";
import type { BindingScopeSelector, CreateCredentialBindingRequest, CreateIntegrationBindingRequest, CredentialBindingView, EffectiveCredentialBinding, EffectiveIntegrationBinding, IntegrationBindingView, UpdateCredentialBindingRequest, UpdateIntegrationBindingRequest } from "./types/bindings";
import type { BoardArchiveRequest, BoardArchiveResult, BoardColumn, BoardColumnList, BoardColumnRemoval, BoardColumnTasks, BoardColumnTasksQuery, BoardIntakeResult, BoardQuery, BoardSourceDescriptor, BoardSourceLogPage, BoardSourceSaveRequest, BoardSourceSettingsView, BoardSourceTestResult, BoardLinksRequest, BoardLinksResult, BoardView, ChangeBoardColumnRequest, CreateBoardColumnRequest, OrderBoardColumnsRequest } from "./types/board";
import type { BudgetUpdateRequest, BudgetView, BudgetsView } from "./types/budgets";
import type { CommandDescriptor, CommandDispatchRequest, CommandDispatchResult } from "./types/commands";
import type { CostProjection, CreateTaskRequest, CycleReport, PlanDiff, PlanTask, RouteTaskRequest, TaskGraphEdge, TaskEvidence, TaskGraphView, TaskMessageView, TaskPullRequestView, TaskThreadPage, TaskRouteCurrentView, TaskRouteView, TaskStatus, TaskView, UpdateTaskRequest } from "./types/tasks";
import type { CreateProjectRequest, ChangeRecordView, ProjectDetail, ProjectSuggestion, ProjectTaskRow, ProjectView, ProjectsOverview, UpdateProjectRequest } from "./types/projects";
import type { CreateWorkflowRequest, RunWorkflowRequest, UpdateWorkflowRequest, WorkflowAverages, WorkflowDocument, WorkflowRunCancelResult, WorkflowRunEvent, WorkflowRunPage, WorkflowRunView, SetWorkflowTriggerRequest, WorkflowTriggerEventRow, WorkflowTriggerOverview, WorkflowTriggerView, WorkflowValidationIssue, WorkflowVersionView, WorkflowView } from "./types/workflows";
import type { CreateWorkspaceRequest, SessionDeleteValue, SessionForkValue, SessionRenameValue, WorkspaceArchiveValue, WorkspaceBaselineView, WorkspaceCreateValue, WorkspaceDirectoryResult, WorkspaceFileMeta, WorkspaceFileText, WorkspacePickerListing, WorkspacePinValue, WorkspaceUnreadValue, WorkspaceView } from "./types/workspaces";
import type { OrchestrationPage, OrchestrationUsage } from "./types/orchestration";
import type { ChecksView, CheckRunLog, CheckRunView, CheckRunsPage, ChecksRunAnswer, ChecksStopAnswer, ChecksSuggestion, WorkspaceChecksSaveRequest } from "./types/checks";
import type { HarnessCostRow } from './cost-types';
import type { HarnessSession } from '../workspace/workspace-api';
import type {
  HarnessMemoryApplyRequest,
  HarnessMemoryDiscoveryLink,
  HarnessMemoryHistoryEntry,
  HarnessMemoryPreview,
  HarnessMemoryRenameDraft,
  HarnessMemoryMergeDraft,
  HarnessMemorySkillSettings,
  HarnessMemorySkillSettingsUpdate,
  HarnessMemorySkillView,
} from './harness-memory.types';
import type { EvalCaseResultView, EvalCaseView, EvalPromptCompareRequest, EvalRunRequest, EvalRunView, EvalSuiteView, EvalVariantResult } from './eval-types';

/**
 * @description Result of validating an unsaved workflow document.
 * @summary `valid` is `true` only when `issues` is empty; `order` is the
 * topological execution order, `badge` summarises the block mix, and `warnings`
 * are things worth a look that do not make the document invalid.
 * @interface WorkflowValidationResponse
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowValidationResponse {
  valid: boolean;
  issues: WorkflowValidationIssue[];
  warnings: WorkflowValidationIssue[];
  order: string[];
  badge: 'deterministic' | 'llm' | 'mixed';
}

/**
 * @description Injection token for the harness API base URL.
 * @summary Resolves to the `globalThis.HARNESS_API_BASE_URL` override (trailing
 * slashes trimmed) or an empty string, so a host can prepend its own origin when
 * the UI is served from a different host than the backend.
 * @const HARNESS_UI_API_BASE
 * @memberOf module:harness-core/ui/api
 */
export const HARNESS_UI_API_BASE = new InjectionToken<string>('HARNESS_UI_API_BASE', {
  providedIn: 'root',
  factory: () => {
    const configured = (globalThis as Record<string, unknown>)['HARNESS_API_BASE_URL'];
    return typeof configured === 'string' ? configured.replace(/\/+$/, '') : '';
  },
});

/**
 * @description Injection token for the harness bearer token reader.
 * @summary A function, so the token is read on each use; unprovided means no token.
 * @const HARNESS_UI_API_TOKEN
 */
export const HARNESS_UI_API_TOKEN = new InjectionToken<() => string | undefined>('HARNESS_UI_API_TOKEN');

function withParam(params: HttpParams, key: string, value?: string | null): HttpParams {
  return value === undefined || value === null || value === '' ? params : params.set(key, value);
}

/**
 * @description Typed HTTP client for the harness REST surface.
 * @summary Wraps the board, task, graph, project, workspace, agent Studio, and
 * workflow endpoints exposed by the harness server, returning typed RxJS
 * observables. Grouped accessors: `board*` for the kanban and source intake, `tasks*`/`transitionTask`
 * / `decomposeTask` / `*TaskDependencies` for the task engine, `graph` /
 * `validateGraph` for the DAG projection, `projects*` for project CRUD,
 * `workspaces`/`workspaceFiles`/`workspaceFile` for read-only workspace
 * browsing, `agents*`/`testAgent` for the Agent Studio, and `workflows*`/
 * `runWorkflow`/`resumeWorkflowRun` for the workflow editor and engine. The
 * base URL comes from {@link HARNESS_UI_API_BASE}.
 * @class HarnessUiApi
 * @category Harness UI
 */
@Injectable({ providedIn: 'root' })
export class HarnessUiApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(HARNESS_UI_API_BASE);

  private url(path: string): string {
    const root = this.base.replace(/\/+$/, '');
    return `${root}${path}`;
  }

  private approvalOptions(access?: HarnessApprovalHeaders): { headers: HttpHeaders } | undefined {
    if (!access) return undefined;
    let headers = new HttpHeaders();
    if (access.pin) headers = headers.set('x-harness-approval-pin', access.pin);
    if (access.token) headers = headers.set('x-harness-approval-token', access.token);
    return headers.keys().length ? { headers } : undefined;
  }

  private boardParams(query: BoardColumnTasksQuery = {}): HttpParams {
    let params = withParam(new HttpParams(), 'projectId', query.projectId);
    params = withParam(params, 'workspaceId', query.workspaceId);
    params = withParam(params, 'sessionId', query.sessionId);
    params = withParam(params, 'agentId', query.agentId);
    params = withParam(params, 'source', query.source);
    params = withParam(params, 'label', query.label);
    params = withParam(params, 'text', query.text);
    if (query.archived === true) params = params.set('archived', 'true');
    if (query.page !== undefined && query.page !== null) {
      params = params.set('page', String(query.page));
    }
    if (query.limit !== undefined && query.limit !== null) {
      params = params.set('limit', String(query.limit));
    }
    return params;
  }

  /**
   * @description Read the aggregate board with its scope and filters.
   * @param {BoardQuery} [query] - project, workspace or conversation scope, the filters of agent, source, label and text, the archived view and the limit of cards of each column.
   * @return {Observable<BoardView>} the board columns, sources, labels and the cost of today.
   * @method
   */
  board(query: BoardQuery = {}): Observable<BoardView> {
    return this.http.get<BoardView>(this.url('/board'), { params: this.boardParams(query) });
  }

  /**
   * @description Read one page of the cards of a column, with the scope and filters of the board.
   * @param {string} id - the column id.
   * @param {BoardColumnTasksQuery} [query] - the scope, filters, page and limit.
   * @return {Observable<BoardColumnTasks>} the cards of the page and the total before the cut.
   * @method
   */
  boardColumnTasks(id: string, query: BoardColumnTasksQuery = {}): Observable<BoardColumnTasks> {
    return this.http.get<BoardColumnTasks>(this.url(`/board/columns/${encodeURIComponent(id)}/tasks`), {
      params: this.boardParams(query),
    });
  }

  /**
   * @description Put finished cards away from the board, or bring them back.
   * @param {BoardArchiveRequest} body - the new state and the cards or the column with its scope.
   * @return {Observable<BoardArchiveResult>} how many cards changed.
   * @method
   */
  boardArchive(body: BoardArchiveRequest): Observable<BoardArchiveResult> {
    return this.http.post<BoardArchiveResult>(this.url('/board/archive'), body);
  }

  boardSources(): Observable<BoardSourceDescriptor[]> {
    return this.http.get<BoardSourceDescriptor[]>(this.url('/board/sources'));
  }

  /**
   * @description Read the settings of every board source in a scope, never its key.
   * @param {string} [projectId] - project scope; omitted or empty asks the organization.
   * @return {Observable<BoardSourceSettingsView[]>} one line for each source.
   * @method
   * @memberOf HarnessUiApi
   */
  boardSourceSettings(projectId?: string | null): Observable<BoardSourceSettingsView[]> {
    return this.http.get<BoardSourceSettingsView[]>(this.url('/board/sources/settings'), {
      params: withParam(new HttpParams(), 'projectId', projectId),
    });
  }

  /**
   * @description Save the settings of one board source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {BoardSourceSaveRequest} body - enabled, config, optional key and project.
   * @return {Observable<BoardSourceSettingsView>} the saved line.
   * @method
   * @memberOf HarnessUiApi
   */
  saveBoardSource(sourceId: string, body: BoardSourceSaveRequest): Observable<BoardSourceSettingsView> {
    return this.http.put<BoardSourceSettingsView>(
      this.url(`/board/sources/${encodeURIComponent(sourceId)}/settings`),
      body
    );
  }

  /**
   * @description Forget the connection of one board source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {string} [projectId] - project whose connection is forgotten; omitted is the organization.
   * @return {Observable<{ removed: boolean }>} whether a binding existed.
   * @method
   * @memberOf HarnessUiApi
   */
  forgetBoardSource(sourceId: string, projectId?: string | null): Observable<{ removed: boolean }> {
    return this.http.delete<{ removed: boolean }>(
      this.url(`/board/sources/${encodeURIComponent(sourceId)}/settings`),
      { params: withParam(new HttpParams(), 'projectId', projectId) }
    );
  }

  /**
   * @description Test the connection of one board source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {string} [projectId] - project whose connection is tested; omitted is the organization.
   * @return {Observable<BoardSourceTestResult>} whether the source answered, or why not.
   * @method
   * @memberOf HarnessUiApi
   */
  testBoardSource(sourceId: string, projectId?: string | null): Observable<BoardSourceTestResult> {
    return this.http.post<BoardSourceTestResult>(
      this.url(`/board/sources/${encodeURIComponent(sourceId)}/test`),
      {},
      { params: withParam(new HttpParams(), 'projectId', projectId) }
    );
  }

  /**
   * @description Read one page of the log of a board source.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {{ projectId?: string | null; page?: number; limit?: number }} [query] - scope, page from 1 and rows of the page.
   * @return {Observable<BoardSourceLogPage>} the rows of the page and the total before the cut.
   * @method
   * @memberOf HarnessUiApi
   */
  boardSourceLog(
    sourceId: string,
    query: { projectId?: string | null; page?: number; limit?: number } = {}
  ): Observable<BoardSourceLogPage> {
    let params = withParam(new HttpParams(), 'projectId', query.projectId);
    if (query.page !== undefined && query.page !== null) params = params.set('page', String(query.page));
    if (query.limit !== undefined && query.limit !== null) params = params.set('limit', String(query.limit));
    return this.http.get<BoardSourceLogPage>(this.url(`/board/sources/${encodeURIComponent(sourceId)}/log`), {
      params,
    });
  }

  /**
   * @description Bring tickets named by their addresses as cards.
   * @param {BoardLinksRequest} body - the addresses and the scope.
   * @return {Observable<BoardLinksResult>} the cards brought and each address refused with its reason.
   * @method
   * @memberOf HarnessUiApi
   */
  boardLinks(body: BoardLinksRequest): Observable<BoardLinksResult> {
    return this.http.post<BoardLinksResult>(this.url('/board/intake/links'), body);
  }

  /**
   * @description Trigger a board source intake, optionally scoped to a project.
   * @summary POSTs to `/board/intake/{sourceId}` with an empty body and, when a
   * non-empty `projectId` is supplied, appends it as the `projectId` query
   * parameter via `withParam`. Omitting the scope (or passing `null`/`""`)
   * leaves the request unscoped, so the server imports the source items without
   * a project binding.
   * @param {string} sourceId - identifier of the board source to import from.
   * @param {string} [projectId] - optional project scope; when set, the imported
   * tasks are bound to this project.
   * @return {Observable<BoardIntakeResult>} the imported tasks and skipped count.
   * @method
   * @memberOf HarnessUiApi
   */
  boardIntake(sourceId: string, projectId?: string | null): Observable<BoardIntakeResult> {
    return this.http.post<BoardIntakeResult>(
      this.url(`/board/intake/${encodeURIComponent(sourceId)}`),
      {},
      { params: withParam(new HttpParams(), 'projectId', projectId) }
    );
  }

  /**
   * @description Read the columns of a project or of all projects, hidden ones included.
   * @param {string} [projectId] - project scope; omitted or empty keeps the columns of all projects.
   * @return {Observable<BoardColumn[]>} the columns of the scope with their revision.
   * @method
   * @memberOf HarnessUiApi
   */
  boardColumns(projectId?: string | null): Observable<BoardColumn[]> {
    return this.http
      .get<BoardColumnList>(this.url('/board/columns'), {
        params: withParam(new HttpParams(), 'projectId', projectId),
      })
      .pipe(map((answer) => answer?.columns ?? []));
  }

  /**
   * @description Create a column of a person in a project or for all projects.
   * @param {CreateBoardColumnRequest} body - the column to create.
   * @return {Observable<BoardColumn>} the created column.
   * @method
   * @memberOf HarnessUiApi
   */
  createBoardColumn(body: CreateBoardColumnRequest): Observable<BoardColumn> {
    return this.http.post<BoardColumn>(this.url('/board/columns'), body);
  }

  /**
   * @description Change a column of a scope: rename it, hide it, give it a source or reset it.
   * @param {string} id - the column id.
   * @param {ChangeBoardColumnRequest} body - the fields to change, the scope and the revision it was read with.
   * @return {Observable<BoardColumn>} the column as it is now in the scope.
   * @method
   * @memberOf HarnessUiApi
   */
  changeBoardColumn(id: string, body: ChangeBoardColumnRequest): Observable<BoardColumn> {
    return this.http.patch<BoardColumn>(this.url(`/board/columns/${encodeURIComponent(id)}`), body);
  }

  /**
   * @description Store the order of the visible columns of a scope.
   * @param {OrderBoardColumnsRequest} body - the scope and the visible column ids in their new order.
   * @return {Observable<BoardColumn[]>} the visible columns in their new order.
   * @method
   * @memberOf HarnessUiApi
   */
  orderBoardColumns(body: OrderBoardColumnsRequest): Observable<BoardColumn[]> {
    return this.http.put<BoardColumn[]>(this.url('/board/columns/order'), body);
  }

  /**
   * @description Remove a column of a person or reset a base or plugin column in a scope.
   * @param {string} id - the column id.
   * @param {string} [projectId] - scope of the removal; omitted or empty is all projects.
   * @return {Observable<BoardColumnRemoval>} the column id and whether it was reset instead of removed.
   * @method
   * @memberOf HarnessUiApi
   */
  removeBoardColumn(id: string, projectId?: string | null): Observable<BoardColumnRemoval> {
    return this.http.delete<BoardColumnRemoval>(this.url(`/board/columns/${encodeURIComponent(id)}`), {
      params: withParam(new HttpParams(), 'projectId', projectId),
    });
  }

  /**
   * @description Read one task.
   * @param {string} id - the task id.
   * @return {Observable<TaskView>} the task.
   * @method
   */
  task(id: string): Observable<TaskView> {
    return this.http.get<TaskView>(this.url(`/tasks/${encodeURIComponent(id)}`));
  }

  /**
   * @description Read the tasks, filtered server-side by the fields given.
   * @param {{ status?: string; projectId?: string; workspaceId?: string; parentId?: string; source?: string }} [query] - filters; `workspaceId` keeps only the tasks of that workspace.
   * @return {Observable<TaskView[]>} the tasks that match the filters.
   * @method
   * @memberOf HarnessUiApi
   */
  tasks(
    query: { status?: string; projectId?: string; workspaceId?: string; parentId?: string; source?: string } = {}
  ): Observable<TaskView[]> {
    let params = new HttpParams();
    params = withParam(params, 'status', query.status);
    params = withParam(params, 'projectId', query.projectId);
    params = withParam(params, 'workspaceId', query.workspaceId);
    params = withParam(params, 'parentId', query.parentId);
    params = withParam(params, 'source', query.source);
    return this.http.get<TaskView[]>(this.url('/tasks'), { params });
  }

  createTask(body: CreateTaskRequest): Observable<TaskView> {
    return this.http.post<TaskView>(this.url('/tasks'), body);
  }

  updateTask(id: string, body: UpdateTaskRequest): Observable<TaskView> {
    return this.http.patch<TaskView>(this.url(`/tasks/${encodeURIComponent(id)}`), body);
  }

  transitionTask(id: string, status: TaskStatus): Observable<TaskView> {
    return this.http.post<TaskView>(this.url(`/tasks/${encodeURIComponent(id)}/transition`), { status });
  }

  /**
   * @description Move a task to a board column, naming the column and never the status.
   * @param {string} id - the task id.
   * @param {string} columnId - id of the column the card goes to.
   * @param {HarnessApprovalHeaders} [headers] - human approval headers for a wide route.
   * @return {Observable<TaskView>} the moved task.
   * @method
   * @memberOf HarnessUiApi
   */
  moveTaskToColumn(id: string, columnId: string, headers?: HarnessApprovalHeaders): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/column`),
      { columnId },
      this.approvalOptions(headers)
    );
  }

  /**
   * @description Start the agent of a task, or continue the conversation of its run.
   * @param {string} id - the task id.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide agent.
   * @return {Observable<TaskView>} the started task.
   * @method
   * @memberOf HarnessUiApi
   */
  startTask(id: string, approval?: HarnessApprovalHeaders): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/start`),
      {},
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Cancel a task, its run and the open tasks below it.
   * @param {string} id - the task id.
   * @param {string} [reason] - why it was cancelled.
   * @return {Observable<TaskView>} the cancelled task.
   * @method
   * @memberOf HarnessUiApi
   */
  cancelTask(id: string, reason?: string): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/cancel`),
      reason ? { reason } : {}
    );
  }

  /**
   * @description Stop the agent of a task and keep the task waiting for the person.
   * @param {string} id - the task id.
   * @param {string} [reason] - why it was stopped.
   * @return {Observable<TaskView>} the stopped task.
   * @method
   * @memberOf HarnessUiApi
   */
  stopTask(id: string, reason?: string): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/stop`),
      reason ? { reason } : {}
    );
  }

  /**
   * @description Remove the folder and the branch a merged task kept.
   * @param {string} id - the task id.
   * @return {Observable<TaskView>} the task after the removal.
   * @method
   * @memberOf HarnessUiApi
   */
  removeTaskFolder(id: string): Observable<TaskView> {
    return this.http.delete<TaskView>(this.url(`/tasks/${encodeURIComponent(id)}/folder`));
  }

  /**
   * @description Try a blocked or reviewed task again.
   * @summary A blocked card whose agent is wider than the default asks for the human
   * check like a start.
   * @param {string} id - the task id.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide agent.
   * @return {Observable<TaskView>} the retried task.
   * @method
   * @memberOf HarnessUiApi
   */
  retryTask(id: string, approval?: HarnessApprovalHeaders): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/retry`),
      {},
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Approve a task in review.
   * @param {string} id - the task id.
   * @param {string} [note] - optional note of the person.
   * @return {Observable<TaskView>} the approved task.
   * @method
   * @memberOf HarnessUiApi
   */
  approveTask(id: string, note?: string): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/approve`),
      note ? { note } : {}
    );
  }

  /**
   * @description Read the current route of a task.
   * @param {string} id - the task id.
   * @return {Observable<TaskRouteCurrentView>} the task and its route target.
   * @method
   * @memberOf HarnessUiApi
   */
  taskRoute(id: string): Observable<TaskRouteCurrentView> {
    return this.http.get<TaskRouteCurrentView>(this.url(`/tasks/${encodeURIComponent(id)}/route`));
  }

  /**
   * @description Route a task to an agent, workflow, or chat.
   * @param {string} id - the task id.
   * @param {RouteTaskRequest} body - the route target and options.
   * @return {Observable<TaskRouteView>} the persisted link and started run or session.
   * @method
   * @memberOf HarnessUiApi
   */
  routeTask(
    id: string,
    body: RouteTaskRequest,
    approval?: HarnessApprovalHeaders
  ): Observable<TaskRouteView> {
    return this.http.post<TaskRouteView>(
      this.url(`/tasks/${encodeURIComponent(id)}/route`),
      body,
      this.approvalOptions(approval)
    );
  }

  /** Read what a refused wide action asks the person to type. */
  approvalAccess(): Observable<HarnessApprovalAccess> {
    return this.http.get<HarnessApprovalAccess>(this.url('/approvals/access'));
  }

  /**
   * @description Clear every routing link on a task.
   * @param {string} id - the task id.
   * @return {Observable<TaskView>} the updated task with routing refs cleared.
   * @method
   * @memberOf HarnessUiApi
   */
  unrouteTask(id: string): Observable<TaskView> {
    return this.http.delete<TaskView>(this.url(`/tasks/${encodeURIComponent(id)}/route`));
  }

  /**
   * @description List every runnable plugin slash command.
   * @return {Observable<CommandDescriptor[]>} the command descriptors.
   * @method
   * @memberOf HarnessUiApi
   */
  commands(): Observable<CommandDescriptor[]> {
    return this.http.get<CommandDescriptor[]>(this.url('/commands'));
  }

  /**
   * @description Dispatch one plugin slash command.
   * @param {string} id - the command id.
   * @param {CommandDispatchRequest} body - optional session/task context and args.
   * @return {Observable<CommandDispatchResult>} the redacted result.
   * @method
   * @memberOf HarnessUiApi
   */
  dispatchCommand(id: string, body: CommandDispatchRequest = {}): Observable<CommandDispatchResult> {
    return this.http.post<CommandDispatchResult>(this.url(`/commands/${encodeURIComponent(id)}/dispatch`), body);
  }

  decomposeTask(
    id: string,
    items: { title: string; description?: string; priority?: CreateTaskRequest['priority']; assignee?: string }[]
  ): Observable<TaskView[]> {
    return this.http.post<TaskView[]>(this.url(`/tasks/${encodeURIComponent(id)}/decompose`), { items });
  }

  taskDependencies(id: string): Observable<TaskView[]> {
    return this.http.get<TaskView[]>(this.url(`/tasks/${encodeURIComponent(id)}/dependencies`));
  }

  /**
   * @description Read the checks of the folder of a task.
   * @param {string} id - the task id.
   * @return {Observable<ChecksView>} what runs in its folder and its file state.
   * @method
   * @memberOf HarnessUiApi
   */
  taskChecks(id: string): Observable<ChecksView> {
    return this.http.get<ChecksView>(this.url(`/tasks/${encodeURIComponent(id)}/checks`));
  }

  /**
   * @description Approve the checks file of a task by its hash and run the checks again.
   * @param {string} id - the task id.
   * @param {string} hash - SHA-256 of the approved file.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<TaskView>} the task after the retry.
   * @method
   * @memberOf HarnessUiApi
   */
  approveTaskChecks(id: string, hash: string, approval?: HarnessApprovalHeaders): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/checks/approve`),
      { hash },
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Read the checks of a workspace and the state of its checks file.
   * @param {string} id - the workspace id.
   * @return {Observable<ChecksView>} what runs in its folder and its file state.
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceChecks(id: string): Observable<ChecksView> {
    return this.http.get<ChecksView>(this.url(`/workspaces/${encodeURIComponent(id)}/checks`));
  }

  /**
   * @description Save the stored checks of a workspace.
   * @param {string} id - the workspace id.
   * @param {WorkspaceChecksSaveRequest} body - the checks, setup and the row time it was read at.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<ChecksView>} the new view of the workspace.
   * @method
   * @memberOf HarnessUiApi
   */
  saveWorkspaceChecks(
    id: string,
    body: WorkspaceChecksSaveRequest,
    approval?: HarnessApprovalHeaders
  ): Observable<ChecksView> {
    return this.http.put<ChecksView>(
      this.url(`/workspaces/${encodeURIComponent(id)}/checks`),
      body,
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Approve the checks file of a workspace by its SHA-256.
   * @param {string} id - the workspace id.
   * @param {string} hash - SHA-256 of the file the screen showed.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<ChecksView>} the new view of the workspace.
   * @method
   * @memberOf HarnessUiApi
   */
  approveWorkspaceChecks(id: string, hash: string, approval?: HarnessApprovalHeaders): Observable<ChecksView> {
    return this.http.post<ChecksView>(
      this.url(`/workspaces/${encodeURIComponent(id)}/checks/approve-file`),
      { hash },
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Suggest the checks of the folder of a workspace without storing anything.
   * @param {string} id - the workspace id.
   * @return {Observable<ChecksSuggestion>} the setup, its minutes and the suggested checks.
   * @method
   * @memberOf HarnessUiApi
   */
  suggestWorkspaceChecks(id: string): Observable<ChecksSuggestion> {
    return this.http.get<ChecksSuggestion>(this.url(`/workspaces/${encodeURIComponent(id)}/checks/suggest`));
  }

  /**
   * @description Write `.harness/checks.json` from the stored checks and approve it.
   * @param {string} id - the workspace id.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<ChecksView>} the new view of the workspace.
   * @method
   * @memberOf HarnessUiApi
   */
  writeWorkspaceChecks(id: string, approval?: HarnessApprovalHeaders): Observable<ChecksView> {
    return this.http.post<ChecksView>(
      this.url(`/workspaces/${encodeURIComponent(id)}/checks/file`),
      {},
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Run the checks of a workspace for a person, all or the named ones.
   * @param {string} id - the workspace id.
   * @param {readonly string[]} [names] - the checks to run; absent runs all of them.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<ChecksRunAnswer>} the names that will run.
   * @method
   * @memberOf HarnessUiApi
   */
  runWorkspaceChecks(
    id: string,
    names?: readonly string[],
    approval?: HarnessApprovalHeaders
  ): Observable<ChecksRunAnswer> {
    return this.http.post<ChecksRunAnswer>(
      this.url(`/workspaces/${encodeURIComponent(id)}/checks/run`),
      names ? { names: [...names] } : {},
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Stop the checks a person is running in a workspace.
   * @param {string} id - the workspace id.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<ChecksStopAnswer>} how many were stopped.
   * @method
   * @memberOf HarnessUiApi
   */
  stopWorkspaceChecks(id: string, approval?: HarnessApprovalHeaders): Observable<ChecksStopAnswer> {
    return this.http.post<ChecksStopAnswer>(
      this.url(`/workspaces/${encodeURIComponent(id)}/checks/stop`),
      {},
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Read the newest run of each check of a workspace, without its log.
   * @param {string} id - the workspace id.
   * @return {Observable<CheckRunView[]>} the runs in the order of the checks.
   * @method
   * @memberOf HarnessUiApi
   */
  lastWorkspaceChecks(id: string): Observable<CheckRunView[]> {
    return this.http.get<CheckRunView[]>(this.url(`/workspaces/${encodeURIComponent(id)}/checks/last`));
  }

  /**
   * @description Read one page of the runs of a workspace, newest first, without the log.
   * @param {string} id - the workspace id.
   * @param {{ page?: number; limit?: number; taskId?: string }} [query] - the page, rows of a page and optional task filter.
   * @return {Observable<CheckRunsPage>} the rows of the page and the total.
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceCheckRuns(
    id: string,
    query: { page?: number; limit?: number; taskId?: string } = {}
  ): Observable<CheckRunsPage> {
    let params = new HttpParams();
    params = withParam(params, 'page', query.page === undefined ? undefined : String(query.page));
    params = withParam(params, 'limit', query.limit === undefined ? undefined : String(query.limit));
    params = withParam(params, 'taskId', query.taskId);
    return this.http.get<CheckRunsPage>(this.url(`/workspaces/${encodeURIComponent(id)}/checks/runs`), { params });
  }

  /**
   * @description Read what one run of a workspace printed, as it was kept.
   * @param {string} id - the workspace id.
   * @param {string} runId - the run id.
   * @return {Observable<CheckRunLog>} the log and whether its beginning was cut.
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceCheckLog(id: string, runId: string): Observable<CheckRunLog> {
    return this.http.get<CheckRunLog>(
      this.url(`/workspaces/${encodeURIComponent(id)}/checks/runs/${encodeURIComponent(runId)}/log`)
    );
  }

  /**
   * @description Read one page of the thread of a task, oldest first
   * @param {string} id - the task id.
   * @param {{ before?: string; limit?: number }} [page] - the row to read before and how many rows.
   * @return {Observable<TaskThreadPage>} the rows of the page and whether older rows exist.
   * @method
   */
  taskThread(id: string, page: { before?: string; limit?: number } = {}): Observable<TaskThreadPage> {
    let params = new HttpParams();
    params = withParam(params, 'before', page.before);
    params = withParam(params, 'limit', page.limit === undefined ? undefined : String(page.limit));
    return this.http.get<TaskThreadPage>(this.url(`/tasks/${encodeURIComponent(id)}/thread`), { params });
  }

  /**
   * @description Read the evidence of a task: checks, verdicts, the change and the summary.
   * @param {string} id - the task id.
   * @return {Observable<TaskEvidence>} the evidence of the task.
   * @method
   */
  taskEvidence(id: string): Observable<TaskEvidence> {
    return this.http.get<TaskEvidence>(this.url(`/tasks/${encodeURIComponent(id)}/evidence`));
  }

  /**
   * @description Read the pull request of a task as the drawer shows it
   * @param {string} id - the task id.
   * @return {Observable<TaskPullRequestView>} the last reading and what is kept for the person.
   * @method
   */
  taskPullRequest(id: string): Observable<TaskPullRequestView> {
    return this.http.get<TaskPullRequestView>(this.url(`/tasks/${encodeURIComponent(id)}/pull-request`));
  }

  /**
   * @description Read the pull request of a task now
   * @param {string} id - the task id.
   * @return {Observable<TaskPullRequestView>} the view after the reading.
   * @method
   */
  checkTaskPullRequest(id: string): Observable<TaskPullRequestView> {
    return this.http.post<TaskPullRequestView>(
      this.url(`/tasks/${encodeURIComponent(id)}/pull-request/check`),
      {}
    );
  }

  /**
   * @description Send the rows kept for the person to who works on the task
   * @param {string} id - the task id.
   * @param {readonly string[]} ids - ids of the rows kept for the person.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<TaskView>} the task after the sending.
   * @method
   */
  sendTaskPullRequest(
    id: string,
    ids: readonly string[],
    approval?: HarnessApprovalHeaders
  ): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/pull-request/send`),
      { ids },
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Finish a task in review without waiting for its pull request
   * @param {string} id - the task id.
   * @return {Observable<TaskView>} the done task.
   * @method
   */
  finishTaskPullRequest(id: string): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/pull-request/finish`),
      {}
    );
  }

  /**
   * @description About how much is left to spend in a branch of a task
   * @param {string} id - the task id.
   * @return {Observable<CostProjection>} the projection of the branch, the same number the graph gives its node.
   * @method
   */
  taskCostLeft(id: string): Observable<CostProjection> {
    let params = new HttpParams();
    params = withParam(params, 'taskId', id);
    return this.http.get<CostProjection>(this.url('/ai/cost/estimate'), { params });
  }

  /**
   * @description Ask for changes on a task; the text reaches its agent in the same conversation.
   * @param {string} id - the task id.
   * @param {string} text - what has to change.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<TaskView>} the task after the request.
   * @method
   */
  requestTaskChanges(id: string, text: string, approval?: HarnessApprovalHeaders): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/request-changes`),
      { text },
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Answer the open question of a task as the person, with an option label and/or text.
   * @param {string} id - the task id.
   * @param {string} messageId - the row of the question.
   * @param {{ option?: string; text?: string }} body - the option label and/or the free answer.
   * @return {Observable<{ answered: true }>} always true when accepted.
   * @method
   */
  answerTaskQuestion(
    id: string,
    messageId: string,
    body: { option?: string; text?: string }
  ): Observable<{ answered: true }> {
    return this.http.post<{ answered: true }>(
      this.url(`/tasks/${encodeURIComponent(id)}/questions/${encodeURIComponent(messageId)}/answer`),
      body
    );
  }

  /**
   * @description Add one message of the person to the thread of a task.
   * @param {string} id - the task id.
   * @param {string} text - the message.
   * @return {Observable<TaskMessageView>} the stored row.
   * @method
   */
  messageTask(id: string, text: string): Observable<TaskMessageView> {
    return this.http.post<TaskMessageView>(this.url(`/tasks/${encodeURIComponent(id)}/message`), { text });
  }

  /**
   * @description Ask the reviewer of a task to review its present change again.
   * @param {string} id - the task id.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers.
   * @return {Observable<TaskView>} the task in review under the new review.
   * @method
   */
  reviewTask(id: string, approval?: HarnessApprovalHeaders): Observable<TaskView> {
    return this.http.post<TaskView>(
      this.url(`/tasks/${encodeURIComponent(id)}/review`),
      {},
      this.approvalOptions(approval)
    );
  }

  setTaskDependencies(id: string, dependsOnTaskIds: string[]): Observable<TaskView[]> {
    return this.http.post<TaskView[]>(this.url(`/tasks/${encodeURIComponent(id)}/dependencies`), { dependsOnTaskIds });
  }

  /**
   * @description Read the task graph for the optional project, workspace, conversation or subtree
   * @param {string | null} [projectId] - project scope.
   * @param {string | null} [workspaceId] - workspace scope.
   * @param {string | null} [sessionId] - conversation scope: its main tasks and everything below them.
   * @param {string | null} [rootId] - subtree root; wins over the other scopes.
   * @return {Observable<TaskGraphView>} the graph.
   * @method
   * @memberOf HarnessUiApi
   */
  graph(
    projectId?: string | null,
    workspaceId?: string | null,
    sessionId?: string | null,
    rootId?: string | null
  ): Observable<TaskGraphView> {
    const params = withParam(
      withParam(
        withParam(withParam(new HttpParams(), 'projectId', projectId), 'workspaceId', workspaceId),
        'sessionId',
        sessionId
      ),
      'rootId',
      rootId
    );
    return this.http.get<TaskGraphView>(this.url('/graph'), { params });
  }

  /**
   * @description Show what planning a task again would add, change and cancel, storing nothing.
   * @param {string} id - the task id.
   * @param {PlanTask[]} tasks - the whole proposed plan.
   * @return {Observable<PlanDiff>} the difference and its token.
   * @method
   * @memberOf HarnessUiApi
   */
  previewTaskPlan(id: string, tasks: PlanTask[]): Observable<PlanDiff> {
    return this.http.post<PlanDiff>(this.url(`/tasks/${encodeURIComponent(id)}/plan/preview`), { tasks });
  }

  /**
   * @description Apply a plan again to the subtasks of a task, when the token is still the present one.
   * @param {string} id - the task id.
   * @param {PlanTask[]} tasks - the whole new plan.
   * @param {string} token - the token of the difference seen.
   * @return {Observable<TaskView[]>} the direct subtasks after the change.
   * @method
   * @memberOf HarnessUiApi
   */
  applyTaskPlan(id: string, tasks: PlanTask[], token: string): Observable<TaskView[]> {
    return this.http.post<TaskView[]>(this.url(`/tasks/${encodeURIComponent(id)}/plan/apply`), { tasks, token });
  }

  /**
   * @description The tasks a task may move under, the top first when it has a task above
   * @param {string} id - the task to move.
   * @return {Observable<Array<{ id: string; title: string }>>} the allowed parents; the empty id is the top.
   * @method
   * @memberOf HarnessUiApi
   */
  taskParents(id: string): Observable<{ id: string; title: string }[]> {
    return this.http.get<{ id: string; title: string }[]>(
      this.url(`/tasks/${encodeURIComponent(id)}/parents`)
    );
  }

  /**
   * @description Move a task that did not begin under another task, or to the top
   * @param {string} id - the task to move.
   * @param {string | null} parentId - the new task above, or `null` for the top.
   * @param {number} revision - the revision the page read; an old one is `409`.
   * @return {Observable<TaskView>} the task after the move.
   * @method
   * @memberOf HarnessUiApi
   */
  moveTaskUnder(id: string, parentId: string | null, revision: number): Observable<TaskView> {
    return this.http.post<TaskView>(this.url(`/tasks/${encodeURIComponent(id)}/parent`), {
      parentId,
      revision,
    });
  }

  validateGraph(edges: Pick<TaskGraphEdge, 'from' | 'to'>[]): Observable<CycleReport> {
    return this.http.post<CycleReport>(this.url('/graph/validate'), {
      edges: edges.map((edge) => ({ from: edge.from, to: edge.to })),
    });
  }

  projects(): Observable<ProjectView[]> {
    return this.http.get<ProjectView[]>(this.url('/projects'));
  }

  project(id: string): Observable<ProjectView> {
    return this.http.get<ProjectView>(this.url(`/projects/${encodeURIComponent(id)}`));
  }

  /**
   * @description Read the projects overview
   * @summary Calls `GET /projects/overview`. `days` and `agentId` change only the table period of each line.
   * @param {{ days?: number; agentId?: string }} [filter] - table period (`7`, `30`, absent for the month) and agent profile.
   * @return {Observable<ProjectsOverview>} the totals and one line for each project.
   * @method
   * @memberOf HarnessUiApi
   */
  projectsOverview(filter: { days?: number; agentId?: string } = {}): Observable<ProjectsOverview> {
    let params = withParam(new HttpParams(), 'days', filter.days === undefined ? undefined : String(filter.days));
    params = withParam(params, 'agentId', filter.agentId);
    return this.http.get<ProjectsOverview>(this.url('/projects/overview'), { params });
  }

  /**
   * @description Read one page of the tasks of all projects
   * @summary Calls `GET /projects/tasks` with the view, optional project, page and limit.
   * @param {{ view: string; projectId?: string; page?: number; limit?: number }} query - `view` is `open` or `attention`.
   * @return {Observable<{ rows: ProjectTaskRow[]; total: number }>} the rows of the page and the total of the filter.
   * @method
   * @memberOf HarnessUiApi
   */
  projectTasks(query: {
    view: string;
    projectId?: string;
    page?: number;
    limit?: number;
  }): Observable<{ rows: ProjectTaskRow[]; total: number }> {
    let params = withParam(new HttpParams(), 'view', query.view);
    params = withParam(params, 'projectId', query.projectId);
    params = withParam(params, 'page', query.page === undefined ? undefined : String(query.page));
    params = withParam(params, 'limit', query.limit === undefined ? undefined : String(query.limit));
    return this.http.get<{ rows: ProjectTaskRow[]; total: number }>(this.url('/projects/tasks'), { params });
  }

  /**
   * @description Read one project with its folders, last tasks, last conversations and integrations
   * @summary Calls `GET /projects/:id/overview`.
   * @param {string} id - the project id.
   * @return {Observable<ProjectDetail>} the project detail.
   * @method
   * @memberOf HarnessUiApi
   */
  projectDetail(id: string): Observable<ProjectDetail> {
    return this.http.get<ProjectDetail>(this.url(`/projects/${encodeURIComponent(id)}/overview`));
  }

  createProject(body: CreateProjectRequest): Observable<ProjectView> {
    return this.http.post<ProjectView>(this.url('/projects'), body);
  }

  updateProject(id: string, body: UpdateProjectRequest): Observable<ProjectView> {
    return this.http.patch<ProjectView>(this.url(`/projects/${encodeURIComponent(id)}`), body);
  }

  /**
   * @description Pause a project
   * @summary Calls `POST /projects/:id/pause`; with `stop` true the tasks and runs at work stop.
   * @param {string} id - the project id.
   * @param {boolean} [stop] - when true, stop what is at work.
   * @return {Observable<{ project: ProjectView; stopped: { tasks: string[]; workflows: string[]; conversations: string[] } }>} the project and what was stopped.
   * @method
   * @memberOf HarnessUiApi
   */
  pauseProject(
    id: string,
    stop?: boolean
  ): Observable<{ project: ProjectView; stopped: { tasks: string[]; workflows: string[]; conversations: string[] } }> {
    return this.http.post<{ project: ProjectView; stopped: { tasks: string[]; workflows: string[]; conversations: string[] } }>(
      this.url(`/projects/${encodeURIComponent(id)}/pause`),
      stop === undefined ? {} : { stop }
    );
  }

  /**
   * @description Resume a paused project
   * @summary Calls `POST /projects/:id/resume`; a wide agent asks the human check once.
   * @param {string} id - the project id.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide agent.
   * @return {Observable<{ project: ProjectView; started: string[]; failed: Array<{ taskId: string; why: string }> }>} the project, what started and the failures.
   * @method
   * @memberOf HarnessUiApi
   */
  resumeProject(
    id: string,
    approval?: HarnessApprovalHeaders
  ): Observable<{ project: ProjectView; started: string[]; failed: Array<{ taskId: string; why: string }> }> {
    return this.http.post<{ project: ProjectView; started: string[]; failed: Array<{ taskId: string; why: string }> }>(
      this.url(`/projects/${encodeURIComponent(id)}/resume`),
      {},
      this.approvalOptions(approval)
    );
  }

  /**
   * @description Archive a project
   * @summary Calls `POST /projects/:id/archive`.
   * @param {string} id - the project id.
   * @return {Observable<ProjectView>} the archived project.
   * @method
   * @memberOf HarnessUiApi
   */
  archiveProject(id: string): Observable<ProjectView> {
    return this.http.post<ProjectView>(this.url(`/projects/${encodeURIComponent(id)}/archive`), {});
  }

  /**
   * @description Restore an archived project
   * @summary Calls `POST /projects/:id/restore`.
   * @param {string} id - the project id.
   * @return {Observable<ProjectView>} the restored project.
   * @method
   * @memberOf HarnessUiApi
   */
  restoreProject(id: string): Observable<ProjectView> {
    return this.http.post<ProjectView>(this.url(`/projects/${encodeURIComponent(id)}/restore`), {});
  }

  /**
   * @description Read one page of the changes of a subject
   * @summary Calls `GET /changes` with `subject`, optional `subjectId`, `page` and `limit`.
   * @param {string} subject - `project` or `budget`.
   * @param {string} [subjectId] - only the changes of this subject id.
   * @param {number} [page] - page number from 1.
   * @param {number} [limit] - rows per page from 1 to 100.
   * @return {Observable<{ rows: ChangeRecordView[]; total: number }>} the rows of the page and the total.
   * @method
   * @memberOf HarnessUiApi
   */
  changes(
    subject: string,
    subjectId?: string,
    page?: number,
    limit?: number
  ): Observable<{ rows: ChangeRecordView[]; total: number }> {
    let params = withParam(new HttpParams(), 'subject', subject);
    params = withParam(params, 'subjectId', subjectId);
    params = withParam(params, 'page', page === undefined ? undefined : String(page));
    params = withParam(params, 'limit', limit === undefined ? undefined : String(limit));
    return this.http.get<{ rows: ChangeRecordView[]; total: number }>(this.url('/changes'), { params });
  }

  /**
   * @description Read the installation budget, every project with a limit and the alerts
   * @summary Calls `GET /ai/budgets`.
   * @return {Observable<BudgetsView>} the layers and the alerts, `hard-stop` first.
   * @method
   * @memberOf HarnessUiApi
   */
  budgets(): Observable<BudgetsView> {
    return this.http.get<BudgetsView>(this.url('/ai/budgets'));
  }

  /**
   * @description Store a budget layer
   * @summary Calls `PUT /ai/budget` with the fields to change.
   * @param {BudgetUpdateRequest} body - the fields of the layer to store.
   * @return {Observable<BudgetView>} the recomputed view of the layer.
   * @method
   * @memberOf HarnessUiApi
   */
  updateBudget(body: BudgetUpdateRequest): Observable<BudgetView> {
    return this.http.put<BudgetView>(this.url('/ai/budget'), body ?? {});
  }

  /**
   * @description Add a folder to a project
   * @summary Calls `POST /projects/:id/workspaces`; a folder held by another project moves here.
   * @param {string} id - project id.
   * @param {string} workspaceId - workspace id to add.
   * @return {Observable<ProjectView>} the updated project.
   * @method
   * @memberOf HarnessUiApi
   */
  addProjectWorkspace(id: string, workspaceId: string): Observable<ProjectView> {
    return this.http.post<ProjectView>(
      this.url(`/projects/${encodeURIComponent(id)}/workspaces`),
      { workspaceId }
    );
  }

  /**
   * @description Take a folder out of a project
   * @summary Calls `DELETE /projects/:id/workspaces/:workspaceId`.
   * @param {string} id - project id.
   * @param {string} workspaceId - workspace id to remove.
   * @return {Observable<ProjectView>} the updated project.
   * @method
   * @memberOf HarnessUiApi
   */
  removeProjectWorkspace(id: string, workspaceId: string): Observable<ProjectView> {
    return this.http.delete<ProjectView>(
      this.url(`/projects/${encodeURIComponent(id)}/workspaces/${encodeURIComponent(workspaceId)}`)
    );
  }

  workspaces(): Observable<WorkspaceView[]> {
    return this.http.get<WorkspaceView[]>(this.url('/workspaces'));
  }

  /**
   * @description Read the workspace registry baseline
   * @summary Calls `GET /workspaces/baseline`: the registered workspaces with their activity and
   * the session marks (archived, pinned, unread) in one read.
   * @return {Observable<WorkspaceBaselineView>}
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceBaseline(): Observable<WorkspaceBaselineView> {
    return this.http.get<WorkspaceBaselineView>(this.url('/workspaces/baseline'));
  }

  /**
   * @description Delete one registered workspace.
   * @summary Calls `DELETE /workspaces/:workspaceId`; the server unregisters the
   * workspace and returns `{ deleted: true }`.
   * @param {string} workspaceId - the workspace id.
   * @return {Observable<{ deleted: true }>}
   * @method
   * @memberOf HarnessUiApi
   */
  deleteWorkspace(workspaceId: string): Observable<{ deleted: true }> {
    return this.http.delete<{ deleted: true }>(this.url(`/workspaces/${encodeURIComponent(workspaceId)}`));
  }

  /**
   * @description Rename one registered workspace
   * @summary Calls `PATCH /workspaces/:workspaceId` with the new title.
   * @param {string} workspaceId - the workspace id.
   * @param {string} title - the new title.
   * @return {Observable<{ workspace: WorkspaceView }>} the renamed workspace.
   * @method
   * @memberOf HarnessUiApi
   */
  renameWorkspace(workspaceId: string, title: string): Observable<{ workspace: WorkspaceView }> {
    return this.http.patch<{ workspace: WorkspaceView }>(
      this.url(`/workspaces/${encodeURIComponent(workspaceId)}`),
      { title }
    );
  }

  /**
   * @description Read the current git branch of one workspace
   * @summary Calls `GET /workspaces/:workspaceId/branch`; `branch` is `null` when the folder is not a git repository.
   * @param {string} workspaceId - the workspace id.
   * @return {Observable<{ branch: string | null }>} the checked-out branch or `null`.
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceBranch(workspaceId: string): Observable<{ branch: string | null }> {
    return this.http.get<{ branch: string | null }>(
      this.url(`/workspaces/${encodeURIComponent(workspaceId)}/branch`)
    );
  }

  /**
   * @description Register a workspace pointing at a folder on disk.
   * @summary POSTs `{ path, title?, projectId? }` to `/workspaces`; the server validates
   * the folder and returns the persisted workspace together with a `created`
   * flag that is `false` when the path was already registered. `projectId` adds
   * the folder to that project, `null` says no project was chosen, and omitted
   * lets the server suggest a project for a newly created workspace.
   * @param {CreateWorkspaceRequest} body - the folder path, optional title and project choice.
   * @return {Observable<WorkspaceCreateValue>} the workspace and creation flag.
   * @method
   * @memberOf HarnessUiApi
   */
  createWorkspace(body: CreateWorkspaceRequest): Observable<WorkspaceCreateValue> {
    return this.http.post<WorkspaceCreateValue>(this.url('/workspaces'), body);
  }

  /**
   * @description The project the server suggests for a folder path.
   * @summary Calls `GET /host/directory/project-suggest` with the folder `path`;
   * answers `{ projectId, reason }` (`reason` `folder`, `repository` or
   * `default`), or `null` when Default is archived or missing.
   * @param {string} path - folder path on disk.
   * @return {Observable<ProjectSuggestion | null>} the suggested project, or `null`.
   * @method
   * @memberOf HarnessUiApi
   */
  projectSuggestion(path: string): Observable<ProjectSuggestion | null> {
    const params = withParam(new HttpParams(), 'path', path);
    return this.http.get<ProjectSuggestion | null>(this.url('/host/directory/project-suggest'), { params });
  }

  /**
   * @description List directories through the server-side folder picker.
   * @summary Calls `GET /workspaces/picker/list` with an optional absolute
   * `path`; omitting it lets the server choose its configured root.
   * @param {string} [path] - absolute directory to list.
   * @return {Observable<WorkspacePickerListing>} the directory entries and caps.
   * @method
   * @memberOf HarnessUiApi
   */
  workspacePickerList(path?: string): Observable<WorkspacePickerListing> {
    const params = withParam(new HttpParams(), 'path', path);
    return this.http.get<WorkspacePickerListing>(this.url('/workspaces/picker/list'), { params });
  }

  /**
   * @description Create a folder inside an allowed picker directory.
   * @summary POSTs `{ path, name }` to `/workspaces/picker/create` and reads
   * the created absolute path as plain text.
   * @param {string} path - parent directory chosen in the picker.
   * @param {string} name - new folder name within `path`.
   * @return {Observable<string>} the absolute path of the created folder.
   * @method
   * @memberOf HarnessUiApi
   */
  workspacePickerCreate(path: string, name: string): Observable<string> {
    return this.http.post(
      this.url('/workspaces/picker/create'),
      { path, name },
      {
        responseType: 'text',
      }
    );
  }

  /**
   * @description List one folder through the host directory routes.
   * @summary Calls `GET /host/directory/list` with an optional absolute `path`;
   * omitting it lets the server choose its configured root.
   * @param {string} [path] - absolute directory to list.
   * @return {Observable<WorkspacePickerListing>} the directory entries and caps.
   * @method
   * @memberOf HarnessUiApi
   */
  hostDirectoryList(path?: string): Observable<WorkspacePickerListing> {
    const params = withParam(new HttpParams(), 'path', path);
    return this.http.get<WorkspacePickerListing>(this.url('/host/directory/list'), { params });
  }

  /**
   * @description Create a folder inside an allowed host directory.
   * @summary POSTs `{ path, name }` to `/host/directory/create` and reads
   * the created absolute path as plain text.
   * @param {string} path - parent directory chosen in the folder field.
   * @param {string} name - new folder name within `path`.
   * @return {Observable<string>} the absolute path of the created folder.
   * @method
   * @memberOf HarnessUiApi
   */
  hostDirectoryCreate(path: string, name: string): Observable<string> {
    return this.http.post(this.url('/host/directory/create'), { path, name }, { responseType: 'text' });
  }

  /**
   * @description Whether the computer can open its own folder or file chooser.
   * @summary Calls `GET /host/directory/pick` with an optional `kind`
   * (`folder`, the default, or `file`); a remote device or a caller that is
   * not at the computer receives `{ available: false }`.
   * @param {"folder" | "file"} [kind] - what the chooser selects.
   * @return {Observable<{ available: boolean }>} availability of the chooser.
   * @method
   * @memberOf HarnessUiApi
   */
  hostDirectoryPickAvailable(kind?: 'folder' | 'file'): Observable<{ available: boolean }> {
    const params = withParam(new HttpParams(), 'kind', kind);
    return this.http.get<{ available: boolean }>(this.url('/host/directory/pick'), { params });
  }

  /**
   * @description Open the folder or file chooser of the computer and wait for its answer.
   * @summary POSTs `{ path, kind }` (optional existing absolute start path,
   * `folder` when absent or `file`) to `/host/directory/pick`; `path` answers
   * `null` when the person cancels.
   * @param {string} [path] - existing absolute folder (or file for the `file` kind) to open at.
   * @param {"folder" | "file"} [kind] - what the chooser selects; `folder` when absent.
   * @return {Observable<{ path: string | null }>} chosen path, or `null`.
   * @method
   * @memberOf HarnessUiApi
   */
  hostDirectoryPick(path?: string, kind?: 'folder' | 'file'): Observable<{ path: string | null }> {
    return this.http.post<{ path: string | null }>(
      this.url('/host/directory/pick'),
      {
        ...(path === undefined ? {} : { path }),
        ...(kind === undefined ? {} : { kind }),
      }
    );
  }

  /**
   * @description Read metadata for one workspace path.
   * @summary Calls `GET /workspaces/:workspaceId/files/meta` with the
   * workspace-relative `path`.
   * @param {string} workspaceId - the workspace id.
   * @param {Object} [query={}] - optional `path` query.
   * @param {string} [query.path] - workspace-relative path to inspect.
   * @return {Observable<WorkspaceFileMeta>} the file type, size, and mtime.
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceFileMeta(workspaceId: string, query: { path?: string } = {}): Observable<WorkspaceFileMeta> {
    const params = withParam(new HttpParams(), 'path', query.path);
    return this.http.get<WorkspaceFileMeta>(this.url(`/workspaces/${encodeURIComponent(workspaceId)}/files/meta`), {
      params,
    });
  }

  /**
   * @description Read raw file bytes for an in-harness image preview.
   * @summary Calls `GET /workspaces/:workspaceId/files/raw` with the
   * workspace-relative `path` and a `blob` response type; callers wrap the
   * result in an object URL and revoke it when the preview closes.
   * @param {string} workspaceId - the workspace id.
   * @param {string} path - workspace-relative path of the file.
   * @return {Observable<Blob>} the raw response body.
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceFileBlob(workspaceId: string, path: string): Observable<Blob> {
    const params = withParam(new HttpParams(), 'path', path);
    return this.http.get(this.url(`/workspaces/${encodeURIComponent(workspaceId)}/files/raw`), {
      params,
      responseType: 'blob',
    });
  }

  workspaceFiles(
    workspaceId: string,
    query: { path?: string; depth?: number } = {}
  ): Observable<WorkspaceDirectoryResult> {
    let params = new HttpParams();
    params = withParam(params, 'path', query.path);
    if (query.depth !== undefined) {
      params = params.set('depth', String(query.depth));
    }
    return this.http.get<WorkspaceDirectoryResult>(
      this.url(`/workspaces/${encodeURIComponent(workspaceId)}/files/list`),
      { params }
    );
  }

  workspaceFile(
    workspaceId: string,
    query: { path?: string; offset?: number; limit?: number } = {}
  ): Observable<WorkspaceFileText> {
    let params = new HttpParams();
    params = withParam(params, 'path', query.path);
    if (query.offset !== undefined) {
      params = params.set('offset', String(query.offset));
    }
    if (query.limit !== undefined) {
      params = params.set('limit', String(query.limit));
    }
    return this.http.get<WorkspaceFileText>(this.url(`/workspaces/${encodeURIComponent(workspaceId)}/files/read`), {
      params,
    });
  }

  /**
   * @description Archive one session in the workspace registry.
   * @summary Posts to the existing `/workspaces/sessions/:sessionId/archive`
   * route. The response carries the registry-global `archivedSessionIds` set so
   * the workspace page can render the archive follow-up state without a second
   * read. When the B9 activity seam reports the session as active, `stopActivity`
   * asks the composed providers to stop its running work before archival.
   * @param {string} sessionId - the session to archive.
   * @param {object} [options] - archive options.
   * @param {boolean} [options.stopActivity] - stop running activity first.
   * @return {Observable<WorkspaceArchiveValue>}
   * @method
   * @memberOf HarnessUiApi
   */
  archiveWorkspaceSession(
    sessionId: string,
    options: { stopActivity?: boolean } = {}
  ): Observable<WorkspaceArchiveValue> {
    return this.http.post<WorkspaceArchiveValue>(
      this.url(`/workspaces/sessions/${encodeURIComponent(sessionId)}/archive`),
      { stopActivity: options.stopActivity === true }
    );
  }

  /**
   * @description Restore one archived session in the workspace registry.
   * @summary Posts to `/workspaces/sessions/:sessionId/unarchive`.
   * @param {string} sessionId - the session to restore.
   * @return {Observable<WorkspaceArchiveValue>}
   * @method
   * @memberOf HarnessUiApi
   */
  unarchiveWorkspaceSession(sessionId: string): Observable<WorkspaceArchiveValue> {
    return this.http.post<WorkspaceArchiveValue>(
      this.url(`/workspaces/sessions/${encodeURIComponent(sessionId)}/unarchive`),
      {}
    );
  }

  /**
   * @description Pin one session to the top of its list.
   * @summary Calls `POST /workspaces/sessions/:sessionId/pin`; the server refuses an archived
   * session with `409`.
   * @param {string} sessionId - the session to pin.
   * @return {Observable<WorkspacePinValue>} the registry pinned set.
   * @method
   * @memberOf HarnessUiApi
   */
  pinSession(sessionId: string): Observable<WorkspacePinValue> {
    return this.http.post<WorkspacePinValue>(
      this.url(`/workspaces/sessions/${encodeURIComponent(sessionId)}/pin`),
      {}
    );
  }

  /**
   * @description Unpin one session.
   * @param {string} sessionId - the session to unpin.
   * @return {Observable<WorkspacePinValue>} the registry pinned set.
   * @method
   * @memberOf HarnessUiApi
   */
  unpinSession(sessionId: string): Observable<WorkspacePinValue> {
    return this.http.post<WorkspacePinValue>(
      this.url(`/workspaces/sessions/${encodeURIComponent(sessionId)}/unpin`),
      {}
    );
  }

  /**
   * @description Mark one session as unread.
   * @param {string} sessionId - the session to mark.
   * @return {Observable<WorkspaceUnreadValue>} the registry unread set.
   * @method
   * @memberOf HarnessUiApi
   */
  markSessionUnread(sessionId: string): Observable<WorkspaceUnreadValue> {
    return this.http.post<WorkspaceUnreadValue>(
      this.url(`/workspaces/sessions/${encodeURIComponent(sessionId)}/unread`),
      {}
    );
  }

  /**
   * @description Mark one session as read.
   * @param {string} sessionId - the session to mark.
   * @return {Observable<WorkspaceUnreadValue>} the registry unread set.
   * @method
   * @memberOf HarnessUiApi
   */
  markSessionRead(sessionId: string): Observable<WorkspaceUnreadValue> {
    return this.http.post<WorkspaceUnreadValue>(
      this.url(`/workspaces/sessions/${encodeURIComponent(sessionId)}/read`),
      {}
    );
  }

  /**
   * @description Rename one session.
   * @summary Calls `PATCH /sessions/:id`; the server cleans the title and cuts it at 120 bytes.
   * @param {string} sessionId - the session to rename.
   * @param {string} title - the new title.
   * @return {Observable<SessionRenameValue>} the title as kept.
   * @method
   * @memberOf HarnessUiApi
   */
  renameSession(sessionId: string, title: string): Observable<SessionRenameValue> {
    return this.http.patch<SessionRenameValue>(
      this.url(`/sessions/${encodeURIComponent(sessionId)}`),
      { title }
    );
  }

  /**
   * @description Fork one session at a message or after its last finished turn.
   * @summary Calls `POST /sessions/:id/fork`; with no `messageId` the server forks after the
   * last `turn/end` and answers `409` when nothing ended.
   * @param {string} sessionId - the source session.
   * @param {object} [request] - optional message id and child title.
   * @return {Observable<SessionForkValue>} the child id, source id and boundary seq.
   * @method
   * @memberOf HarnessUiApi
   */
  forkSession(
    sessionId: string,
    request: { messageId?: string; title?: string } = {}
  ): Observable<SessionForkValue> {
    return this.http.post<SessionForkValue>(
      this.url(`/sessions/${encodeURIComponent(sessionId)}/fork`),
      request
    );
  }

  /**
   * @description Delete a conversation for good.
   * @summary Calls `DELETE /sessions/:id`; `stopActivity=true` stops what runs instead of
   * refusing `409` with the activity. Refused `403` while the workspace setting is off or from a
   * remote device.
   * @param {string} sessionId - the conversation to delete.
   * @param {object} [options] - delete options.
   * @param {boolean} [options.stopActivity] - stop running work first.
   * @param {boolean} [options.archivedOnly] - refuse `409` when it is no longer archived.
   * @return {Observable<SessionDeleteValue>} the requested id and every removed conversation.
   * @method
   * @memberOf HarnessUiApi
   */
  deleteSession(
    sessionId: string,
    options: { stopActivity?: boolean; archivedOnly?: boolean } = {}
  ): Observable<SessionDeleteValue> {
    let params = withParam(new HttpParams(), 'stopActivity', options.stopActivity ? 'true' : null);
    params = withParam(params, 'archivedOnly', options.archivedOnly ? 'true' : null);
    return this.http.delete<SessionDeleteValue>(
      this.url(`/sessions/${encodeURIComponent(sessionId)}`),
      { params }
    );
  }

  /**
   * @description Assign or reassign a project's workspace through the P9-N
   * scoping API.
   * @summary The backend validates that the workspace exists and rejects a
   * silent move of an already-assigned project with a 409 unless `reassign` is
   * true.
   * @param {string} projectId - project id.
   * @param {string} workspaceId - workspace to assign.
   * @param {boolean} [reassign] - allow moving an already-assigned project.
   * @return {Observable<ProjectView>}
   * @method
   * @memberOf HarnessUiApi
   */
  assignProjectWorkspace(projectId: string, workspaceId: string, reassign = false): Observable<ProjectView> {
    return this.http.put<ProjectView>(this.url(`/projects/${encodeURIComponent(projectId)}/workspaces`), {
      workspaceId,
      reassign,
    });
  }

  /**
   * @description Clear a project's workspace assignment.
   * @param {string} projectId - project id.
   * @return {Observable<ProjectView>}
   * @method
   * @memberOf HarnessUiApi
   */
  clearProjectWorkspace(projectId: string): Observable<ProjectView> {
    return this.http.delete<ProjectView>(this.url(`/projects/${encodeURIComponent(projectId)}/workspaces`));
  }

  /**
   * @description Reverse lookup: projects assigned to a workspace.
   * @param {string} workspaceId - workspace id.
   * @return {Observable<ProjectView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  workspaceProjects(workspaceId: string): Observable<ProjectView[]> {
    return this.http.get<ProjectView[]>(this.url(`/workspaces/${encodeURIComponent(workspaceId)}/projects`));
  }

  /**
   * @description Assign a project to a workspace from the workspace side.
   * @param {string} workspaceId - workspace id.
   * @param {string} projectId - project id.
   * @param {boolean} [reassign] - allow moving an already-assigned project.
   * @return {Observable<ProjectView>}
   * @method
   * @memberOf HarnessUiApi
   */
  assignWorkspaceProject(workspaceId: string, projectId: string, reassign = false): Observable<ProjectView> {
    return this.http.post<ProjectView>(this.url(`/workspaces/${encodeURIComponent(workspaceId)}/projects`), {
      projectId,
      reassign,
    });
  }

  /**
   * @description Remove a project from a workspace.
   * @param {string} workspaceId - workspace id.
   * @param {string} projectId - project id.
   * @return {Observable<ProjectView>}
   * @method
   * @memberOf HarnessUiApi
   */
  unassignWorkspaceProject(workspaceId: string, projectId: string): Observable<ProjectView> {
    return this.http.delete<ProjectView>(
      this.url(`/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}`)
    );
  }

  private bindingPath(resource: 'credentials' | 'integrations', scope: BindingScopeSelector): string {
    if (scope.projectId) {
      return `/projects/${encodeURIComponent(scope.projectId)}/${resource}`;
    }
    if (scope.workspaceId) {
      return `/workspaces/${encodeURIComponent(scope.workspaceId)}/${resource}`;
    }
    return `/${resource}`;
  }

  /**
   * @description List credential bindings at the requested scope.
   * @param {BindingScopeSelector} scope - project, workspace, or organization.
   * @return {Observable<CredentialBindingView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  credentials(scope: BindingScopeSelector = {}): Observable<CredentialBindingView[]> {
    return this.http.get<CredentialBindingView[]>(this.url(this.bindingPath('credentials', scope)), {
      params: withParam(new HttpParams(), 'organizationId', scope.organizationId),
    });
  }

  /**
   * @description Create a credential binding at the requested scope.
   * @param {BindingScopeSelector} scope - project, workspace, or organization.
   * @param {CreateCredentialBindingRequest} body - key and secret reference.
   * @return {Observable<CredentialBindingView>}
   * @method
   * @memberOf HarnessUiApi
   */
  createCredential(
    scope: BindingScopeSelector,
    body: CreateCredentialBindingRequest
  ): Observable<CredentialBindingView> {
    return this.http.post<CredentialBindingView>(
      this.url(this.bindingPath('credentials', scope)),
      scope.organizationId ? { ...body, organizationId: scope.organizationId } : body
    );
  }

  /**
   * @description Patch a credential binding by id.
   * @param {string} id - binding id.
   * @param {UpdateCredentialBindingRequest} body - fields to replace.
   * @param {string} [organizationId] - tenant id.
   * @return {Observable<CredentialBindingView>}
   * @method
   * @memberOf HarnessUiApi
   */
  updateCredential(
    id: string,
    body: UpdateCredentialBindingRequest,
    organizationId?: string
  ): Observable<CredentialBindingView> {
    return this.http.patch<CredentialBindingView>(this.url(`/credentials/${encodeURIComponent(id)}`), body, {
      params: withParam(new HttpParams(), 'organizationId', organizationId),
    });
  }

  /**
   * @description Delete a credential binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id.
   * @return {Observable<{ deleted: true }>}
   * @method
   * @memberOf HarnessUiApi
   */
  deleteCredential(id: string, organizationId?: string): Observable<{ deleted: true }> {
    return this.http.delete<{ deleted: true }>(this.url(`/credentials/${encodeURIComponent(id)}`), {
      params: withParam(new HttpParams(), 'organizationId', organizationId),
    });
  }

  /**
   * @description Resolve the effective credential binding for a key.
   * @param {BindingScopeSelector} scope - scope selector to walk.
   * @param {string} key - logical credential key.
   * @return {Observable<EffectiveCredentialBinding>}
   * @method
   * @memberOf HarnessUiApi
   */
  effectiveCredential(scope: BindingScopeSelector, key: string): Observable<EffectiveCredentialBinding> {
    return this.http.get<EffectiveCredentialBinding>(
      this.url(`/scoping/effective/credential/${encodeURIComponent(key)}`),
      {
        params: this.scopeParams(scope),
      }
    );
  }

  /**
   * @description List integration bindings at the requested scope.
   * @param {BindingScopeSelector} scope - project, workspace, or organization.
   * @return {Observable<IntegrationBindingView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  integrations(scope: BindingScopeSelector = {}): Observable<IntegrationBindingView[]> {
    return this.http.get<IntegrationBindingView[]>(this.url(this.bindingPath('integrations', scope)), {
      params: withParam(new HttpParams(), 'organizationId', scope.organizationId),
    });
  }

  /**
   * @description Create an integration binding at the requested scope.
   * @param {BindingScopeSelector} scope - project, workspace, or organization.
   * @param {CreateIntegrationBindingRequest} body - provider, config, credential.
   * @return {Observable<IntegrationBindingView>}
   * @method
   * @memberOf HarnessUiApi
   */
  createIntegration(
    scope: BindingScopeSelector,
    body: CreateIntegrationBindingRequest
  ): Observable<IntegrationBindingView> {
    return this.http.post<IntegrationBindingView>(
      this.url(this.bindingPath('integrations', scope)),
      scope.organizationId ? { ...body, organizationId: scope.organizationId } : body
    );
  }

  /**
   * @description Patch an integration binding by id.
   * @param {string} id - binding id.
   * @param {UpdateIntegrationBindingRequest} body - fields to replace.
   * @param {string} [organizationId] - tenant id.
   * @return {Observable<IntegrationBindingView>}
   * @method
   * @memberOf HarnessUiApi
   */
  updateIntegration(
    id: string,
    body: UpdateIntegrationBindingRequest,
    organizationId?: string
  ): Observable<IntegrationBindingView> {
    return this.http.patch<IntegrationBindingView>(this.url(`/integrations/${encodeURIComponent(id)}`), body, {
      params: withParam(new HttpParams(), 'organizationId', organizationId),
    });
  }

  /**
   * @description Delete an integration binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id.
   * @return {Observable<{ deleted: true }>}
   * @method
   * @memberOf HarnessUiApi
   */
  deleteIntegration(id: string, organizationId?: string): Observable<{ deleted: true }> {
    return this.http.delete<{ deleted: true }>(this.url(`/integrations/${encodeURIComponent(id)}`), {
      params: withParam(new HttpParams(), 'organizationId', organizationId),
    });
  }

  /**
   * @description Resolve the effective integration binding for a provider.
   * @param {BindingScopeSelector} scope - scope selector to walk.
   * @param {string} provider - provider identifier.
   * @return {Observable<EffectiveIntegrationBinding>}
   * @method
   * @memberOf HarnessUiApi
   */
  effectiveIntegration(scope: BindingScopeSelector, provider: string): Observable<EffectiveIntegrationBinding> {
    return this.http.get<EffectiveIntegrationBinding>(
      this.url(`/scoping/effective/integration/${encodeURIComponent(provider)}`),
      { params: this.scopeParams(scope) }
    );
  }

  private scopeParams(scope: BindingScopeSelector): HttpParams {
    let params = new HttpParams();
    params = withParam(params, 'organizationId', scope.organizationId);
    params = withParam(params, 'projectId', scope.projectId);
    params = withParam(params, 'workspaceId', scope.workspaceId);
    return params;
  }

  /**
   * @description List every agent profile.
   * @return {Observable<AgentProfileView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  agents(): Observable<AgentProfileView[]> {
    return this.http.get<AgentProfileView[]>(this.url('/agents'));
  }

  /**
   * @description Read the agents plugin settings.
   * @return {Observable<{ worktrees?: boolean; taskNotices?: boolean }>} the settings row; `worktrees` is the default of a team and `taskNotices` whether a task that waits for the person gives a notice of the system.
   * @method
   */
  agentsSettings(): Observable<{ worktrees?: boolean; taskNotices?: boolean }> {
    return this.http.get<{ worktrees?: boolean; taskNotices?: boolean }>(this.url('/agents/settings'));
  }

  /**
   * @description Read every agent of the library with what it does now in one workspace
   * @summary Calls `GET /agent-conversations`; each row carries the agent's state and its main conversation, when one exists.
   * @param {string} workspaceId - workspace asked about.
   * @return {Observable<AgentConversationRow[]>} one row for each agent, by name and then by id.
   * @method
   */
  agentConversations(workspaceId: string): Observable<AgentConversationRow[]> {
    const params = withParam(new HttpParams(), 'workspaceId', workspaceId);
    return this.http.get<AgentConversationRow[]>(this.url('/agent-conversations'), { params });
  }

  /**
   * @description Open the main conversation of an agent in a workspace, or answer the one that exists
   * @param {{ agentId: string; workspaceId: string }} body - the agent and the workspace.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide agent.
   * @return {Observable<HarnessSession>} the main conversation.
   * @method
   */
  openAgentConversation(
    body: { agentId: string; workspaceId: string },
    approval?: HarnessApprovalHeaders
  ): Observable<HarnessSession> {
    const options = this.approvalOptions(approval);
    return this.http.post<HarnessSession>(this.url('/agent-conversations'), body, options);
  }

  /**
   * @description Open an empty room in a workspace
   * @summary Calls `POST /rooms`; the room starts with no agent and answers nobody until one is named with `@`.
   * @param {{ workspaceId: string; title?: string }} body - the workspace and optional title.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide request.
   * @return {Observable<HarnessSession>} the room conversation.
   * @method
   */
  createRoom(
    body: { workspaceId: string; title?: string },
    approval?: HarnessApprovalHeaders
  ): Observable<HarnessSession> {
    const options = this.approvalOptions(approval);
    return this.http.post<HarnessSession>(this.url('/rooms'), body, options);
  }

  /**
   * @description Change the agents of a room and who answers when nobody is named
   * @summary Calls `PATCH /rooms/:id`; applied in the order `add`, `remove`, `lead`.
   * @param {string} id - the room conversation.
   * @param {{ add?: string[]; remove?: string[]; lead?: string | null }} patch - agents to add and take out, and the lead.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide request.
   * @return {Observable<HarnessSession>} the updated room.
   * @method
   */
  updateRoom(
    id: string,
    patch: { add?: string[]; remove?: string[]; lead?: string | null },
    approval?: HarnessApprovalHeaders
  ): Observable<HarnessSession> {
    const options = this.approvalOptions(approval);
    return this.http.patch<HarnessSession>(this.url(`/rooms/${encodeURIComponent(id)}`), patch, options);
  }

  /**
   * @description Open the conversation of the lead of a team, or answer the one in use.
   * @param {{ sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string }} body - session, workspace, team and choices.
   * @param {HarnessApprovalHeaders} [approval] - human approval headers for a wide lead.
   * @return {Observable<HarnessSession>} the orchestration conversation.
   * @method
   */
  createOrchestration(
    body: { sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string },
    approval?: HarnessApprovalHeaders
  ): Observable<HarnessSession> {
    const options = this.approvalOptions(approval);
    return this.http.post<HarnessSession>(this.url('/orchestrations'), body, options);
  }

  /**
   * @description Start a Studio agentic (team) run.
   * @summary Posts the orchestrator, request, and optional budget/children to
   * the P9-B `POST /agents/runs` contract and returns the async run view the
   * SSE channel then streams.
   * @param {AgenticRunRequest} body - root agent, prompt, and optional caps.
   * @return {Observable<AgenticRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  startAgenticRun(body: AgenticRunRequest): Observable<AgenticRunView> {
    return this.http.post<AgenticRunView>(this.url('/agents/runs'), body);
  }

  /**
   * @description Fetch the current view of an agentic run.
   * @summary Reads run status, usage, budget, and the persisted parent/child
   * session list; used to reconcile after a dropped stream.
   * @param {string} runId - the run id.
   * @return {Observable<AgenticRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  agenticRun(runId: string): Observable<AgenticRunView> {
    return this.http.get<AgenticRunView>(this.url(`/agents/runs/${encodeURIComponent(runId)}`));
  }

  /**
   * @description Cancel a running agentic run.
   * @param {string} runId - the run id.
   * @param {string} [reason] - optional human-readable cancel reason.
   * @return {Observable<AgenticCancelResult>}
   * @method
   * @memberOf HarnessUiApi
   */
  cancelAgenticRun(runId: string, reason?: string): Observable<AgenticCancelResult> {
    return this.http.post<AgenticCancelResult>(
      this.url(`/agents/runs/${encodeURIComponent(runId)}/cancel`),
      reason ? { reason } : {}
    );
  }

  /**
   * @description List persisted harness sessions.
   * @summary Reads `GET /sessions`; the workspace session surface filters the
   * result to the active workspace's `sessionIds`.
   * @return {Observable<SessionSummary[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  sessions(): Observable<SessionSummary[]> {
    return this.http.get<SessionSummary[]>(this.url('/sessions'));
  }

  /**
   * @description Read one page of the conversations of a workspace, the most recent first
   * @summary Calls `GET /sessions/page`; no archived one is ever in it.
   * @param {SessionPageFilter & { page: number, limit: number }} query - filter, page from 1 and rows of a page.
   * @return {Observable<SessionListPage<SessionSummary>>} the rows, their total and, with page 1, the pinned,
   * orchestration and agent ones apart.
   * @method
   * @memberOf HarnessUiApi
   */
  sessionsPage(
    query: SessionPageFilter & { page: number; limit: number }
  ): Observable<SessionListPage<SessionSummary>> {
    let params = new HttpParams().set('page', query.page).set('limit', query.limit);
    params = withParam(params, 'workspace', query.workspace);
    params = withParam(params, 'search', query.search);
    return this.http.get<SessionListPage<SessionSummary>>(this.url('/sessions/page'), { params });
  }

  /**
   * @description Read one page of the archived conversations, the most recent first
   * @summary Calls `GET /sessions/archived`; the server searches, filters, orders and counts.
   * @param {SessionPageFilter & { page: number, limit: number }} query - filter, page from 1 and rows of a page.
   * @return {Observable<SessionPage<SessionSummary>>} the rows and the total of the filter.
   * @method
   * @memberOf HarnessUiApi
   */
  archivedSessions(
    query: SessionPageFilter & { page: number; limit: number }
  ): Observable<SessionPage<SessionSummary>> {
    let params = new HttpParams().set('page', query.page).set('limit', query.limit);
    params = withParam(params, 'workspace', query.workspace);
    params = withParam(params, 'search', query.search);
    return this.http.get<SessionPage<SessionSummary>>(this.url('/sessions/archived'), { params });
  }

  /**
   * @description Read the workspaces that have an archived conversation, with how many match a search
   * @param {string} [search] - text the title contains.
   * @return {Observable<ArchivedGroup[]>} no conversation: a group asks its own by {@link archivedSessions}.
   * @method
   * @memberOf HarnessUiApi
   */
  archivedGroups(search?: string): Observable<ArchivedGroup[]> {
    return this.http.get<ArchivedGroup[]>(this.url('/sessions/archived/groups'), {
      params: withParam(new HttpParams(), 'search', search),
    });
  }

  /**
   * @description Read what an orchestration spent, by task, by agent and by model
   * @param {string | null} [sessionId] - conversation of the lead; the view answers empty with no orchestration.
   * @return {Observable<OrchestrationUsage>} the grouped calls, the tasks, the finished count and the cost of each finished task.
   * @method
   * @memberOf HarnessUiApi
   */
  boardUsage(sessionId?: string | null): Observable<OrchestrationUsage> {
    return this.http.get<OrchestrationUsage>(this.url('/board/usage'), {
      params: withParam(new HttpParams(), 'sessionId', sessionId),
    });
  }

  /**
   * @description Read the past orchestrations of a workspace, by page, the newest first
   * @param {string} workspaceId - workspace of the page.
   * @param {number} [page] - page from 1.
   * @param {number} [limit] - rows from 1 to 100; 10 when absent.
   * @return {Observable<OrchestrationPage>} the rows of the page and how many there are.
   * @method
   * @memberOf HarnessUiApi
   */
  orchestrations(workspaceId: string, page?: number, limit?: number): Observable<OrchestrationPage> {
    let params = withParam(new HttpParams(), 'workspaceId', workspaceId);
    params = params.set('page', String(page ?? 1));
    if (limit !== undefined) params = params.set('limit', String(limit));
    return this.http.get<OrchestrationPage>(this.url('/orchestrations'), { params });
  }

  /**
   * @description Read the ids of every archived conversation of a workspace, or of all of them
   * @param {string} [workspace] - only this workspace; `none` for the ones without a workspace.
   * @return {Observable<{ ids: string[] }>}
   * @method
   * @memberOf HarnessUiApi
   */
  archivedSessionIds(workspace?: string): Observable<{ ids: string[] }> {
    return this.http.get<{ ids: string[] }>(this.url('/sessions/archived/ids'), {
      params: withParam(new HttpParams(), 'workspace', workspace),
    });
  }

  /**
   * @description Read one durable session row
   * @summary Used by the session list to patch a single line from a notice
   * (a created session or a changed title) without reloading the whole list.
   * @param {string} sessionId - the session id.
   * @return {Observable<SessionSummary>}
   * @method
   * @memberOf HarnessUiApi
   */
  session(sessionId: string): Observable<SessionSummary> {
    return this.http.get<SessionSummary>(this.url(`/sessions/${encodeURIComponent(sessionId)}`));
  }

  /**
   * @description Read the durable event history of one session.
   * @summary Used to open a child conversation that is not present in the live
   * run frames (for example a run loaded after completion).
   * @param {string} sessionId - the session id.
   * @return {Observable<AgenticSessionEvent[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  sessionEvents(sessionId: string): Observable<AgenticSessionEvent[]> {
    return this.http.get<AgenticSessionEvent[]>(this.url(`/sessions/${encodeURIComponent(sessionId)}/events`));
  }

  /**
   * @description List persisted agent hierarchies, optionally filtered.
   * @param {object} [filter] - optional namespace/owner/root-agent filter.
   * @return {Observable<AgentHierarchyView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  hierarchies(filter?: {
    namespace?: string;
    ownerId?: string;
    rootAgentId?: string;
  }): Observable<AgentHierarchyView[]> {
    let params = new HttpParams();
    params = withParam(params, 'namespace', filter?.namespace);
    params = withParam(params, 'ownerId', filter?.ownerId);
    params = withParam(params, 'rootAgentId', filter?.rootAgentId);
    return this.http.get<AgentHierarchyView[]>(this.url('/hierarchies'), {
      params,
    });
  }

  /**
   * @description Fetch one persisted hierarchy with its node list.
   * @param {string} id - the hierarchy id.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  hierarchy(id: string): Observable<AgentHierarchyView> {
    return this.http.get<AgentHierarchyView>(this.url(`/hierarchies/${encodeURIComponent(id)}`));
  }

  /**
   * @description Create a hierarchy (implicit root plus optional descendants).
   * @param {CreateAgentHierarchyRequest} body - the create payload.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  createHierarchy(body: CreateAgentHierarchyRequest): Observable<AgentHierarchyView> {
    return this.http.post<AgentHierarchyView>(this.url('/hierarchies'), body);
  }

  /**
   * @description Copy a hierarchy with every rule, phase, place and limit of it.
   * @param {string} id - the hierarchy id.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  copyHierarchy(id: string): Observable<AgentHierarchyView> {
    return this.http.post<AgentHierarchyView>(this.url(`/hierarchies/${encodeURIComponent(id)}/copy`), {});
  }

  /**
   * @description Patch hierarchy metadata and/or re-point the root agent.
   * @param {string} id - the hierarchy id.
   * @param {UpdateAgentHierarchyRequest} body - the fields to change.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  updateHierarchy(id: string, body: UpdateAgentHierarchyRequest): Observable<AgentHierarchyView> {
    return this.http.patch<AgentHierarchyView>(this.url(`/hierarchies/${encodeURIComponent(id)}`), body);
  }

  /**
   * @description Delete a hierarchy and every node it owns.
   * @param {string} id - the hierarchy id.
   * @return {Observable<{ id: string, removed: boolean }>}
   * @method
   * @memberOf HarnessUiApi
   */
  deleteHierarchy(id: string): Observable<{ id: string; removed: boolean }> {
    return this.http.delete<{ id: string; removed: boolean }>(this.url(`/hierarchies/${encodeURIComponent(id)}`));
  }

  /**
   * @description Append one child node to a hierarchy.
   * @param {string} id - the hierarchy id.
   * @param {AddAgentHierarchyNodeRequest} body - the node to add.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  addHierarchyNode(id: string, body: AddAgentHierarchyNodeRequest): Observable<AgentHierarchyView> {
    return this.http.post<AgentHierarchyView>(this.url(`/hierarchies/${encodeURIComponent(id)}/nodes`), body);
  }

  /**
   * @description Patch one hierarchy node's instructions, label, parent, or
   * order.
   * @param {string} id - the hierarchy id.
   * @param {string} nodeId - the node to patch.
   * @param {UpdateAgentHierarchyNodeRequest} body - the fields to change.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  updateHierarchyNode(
    id: string,
    nodeId: string,
    body: UpdateAgentHierarchyNodeRequest
  ): Observable<AgentHierarchyView> {
    return this.http.patch<AgentHierarchyView>(
      this.url(`/hierarchies/${encodeURIComponent(id)}/nodes/${encodeURIComponent(nodeId)}`),
      body
    );
  }

  /**
   * @description Remove a hierarchy node and its entire subtree.
   * @param {string} id - the hierarchy id.
   * @param {string} nodeId - the node to remove.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  removeHierarchyNode(id: string, nodeId: string): Observable<AgentHierarchyView> {
    return this.http.delete<AgentHierarchyView>(
      this.url(`/hierarchies/${encodeURIComponent(id)}/nodes/${encodeURIComponent(nodeId)}`)
    );
  }

  /**
   * @description Apply a new sibling order under one parent.
   * @param {string} id - the hierarchy id.
   * @param {ReorderAgentHierarchyRequest} body - parent and ordered node ids.
   * @return {Observable<AgentHierarchyView>}
   * @method
   * @memberOf HarnessUiApi
   */
  reorderHierarchyNodes(id: string, body: ReorderAgentHierarchyRequest): Observable<AgentHierarchyView> {
    return this.http.post<AgentHierarchyView>(this.url(`/hierarchies/${encodeURIComponent(id)}/nodes/reorder`), body);
  }

  /**
   * @description Resolve a hierarchy into its runnable tree.
   * @param {string} id - the hierarchy id.
   * @return {Observable<ResolvedAgentHierarchy>}
   * @method
   * @memberOf HarnessUiApi
   */
  resolveHierarchy(id: string): Observable<ResolvedAgentHierarchy> {
    return this.http.get<ResolvedAgentHierarchy>(this.url(`/hierarchies/${encodeURIComponent(id)}/resolve`));
  }

  /**
   * @description List workflows, optionally scoped to a project.
   * @return {Observable<WorkflowView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  workflows(projectId?: string | null): Observable<WorkflowView[]> {
    return this.http.get<WorkflowView[]>(this.url('/workflows'), {
      params: withParam(new HttpParams(), 'projectId', projectId),
    });
  }

  /**
   * @description Fetch a workflow by id.
   * @return {Observable<WorkflowView>}
   * @method
   * @memberOf HarnessUiApi
   */
  workflow(id: string): Observable<WorkflowView> {
    return this.http.get<WorkflowView>(this.url(`/workflows/${encodeURIComponent(id)}`));
  }

  /**
   * @description Create a workflow.
   * @return {Observable<WorkflowView>}
   * @method
   * @memberOf HarnessUiApi
   */
  createWorkflow(body: CreateWorkflowRequest): Observable<WorkflowView> {
    return this.http.post<WorkflowView>(this.url('/workflows'), body);
  }

  /**
   * @description Patch a workflow.
   * @return {Observable<WorkflowView>}
   * @method
   * @memberOf HarnessUiApi
   */
  updateWorkflow(id: string, body: UpdateWorkflowRequest): Observable<WorkflowView> {
    return this.http.patch<WorkflowView>(this.url(`/workflows/${encodeURIComponent(id)}`), body);
  }

  /**
   * @description Delete a workflow.
   * @return {Observable<object>}
   * @method
   * @memberOf HarnessUiApi
   */
  deleteWorkflow(id: string): Observable<{ removed: boolean }> {
    return this.http.delete<{ removed: boolean }>(this.url(`/workflows/${encodeURIComponent(id)}`));
  }

  /**
   * @description Validate an unsaved workflow document.
   * @return {Observable<WorkflowValidationResponse>}
   * @method
   * @memberOf HarnessUiApi
   */
  validateWorkflowDocument(document: WorkflowDocument): Observable<WorkflowValidationResponse> {
    return this.http.post<WorkflowValidationResponse>(this.url('/workflows/validate'), { document });
  }

  /**
   * @description Publish the current workflow document as a new version.
   * @return {Observable<WorkflowVersionView>}
   * @method
   * @memberOf HarnessUiApi
   */
  publishWorkflow(id: string): Observable<WorkflowVersionView> {
    return this.http.post<WorkflowVersionView>(this.url(`/workflows/${encodeURIComponent(id)}/publish`), {});
  }

  /**
   * @description List published versions of a workflow.
   * @return {Observable<WorkflowVersionView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  workflowVersions(id: string): Observable<WorkflowVersionView[]> {
    return this.http.get<WorkflowVersionView[]>(this.url(`/workflows/${encodeURIComponent(id)}/versions`));
  }

  /**
   * @description Start a run of a workflow.
   * @return {Observable<WorkflowRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  runWorkflow(
    id: string,
    body: RunWorkflowRequest,
    approval?: HarnessApprovalHeaders
  ): Observable<WorkflowRunView> {
    return this.http.post<WorkflowRunView>(
      this.url(`/workflows/${encodeURIComponent(id)}/run`),
      body,
      this.approvalOptions(approval)
    );
  }

  /**
   * @description List runs of a workflow.
   * @return {Observable<WorkflowRunView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  workflowRuns(id: string): Observable<WorkflowRunView[]> {
    return this.http.get<WorkflowRunView[]>(this.url(`/workflows/${encodeURIComponent(id)}/runs`));
  }

  /**
   * @description List one page of a workflow's runs, newest first.
   * @param {string} id - the workflow id.
   * @param {number} page - the page number, from 1.
   * @return {Observable<WorkflowRunPage>} the runs of the page and the total.
   * @method
   * @memberOf HarnessUiApi
   */
  workflowRunsPage(id: string, page: number): Observable<WorkflowRunPage> {
    return this.http.get<WorkflowRunPage>(this.url(`/workflows/${encodeURIComponent(id)}/runs`), {
      params: new HttpParams().set('page', String(page)),
    });
  }

  /**
   * @description Make a published version the draft of a workflow.
   * @param {string} id - the workflow id.
   * @param {number} revision - the published revision to restore.
   * @return {Observable<WorkflowView>} the workflow with that version as its draft.
   * @method
   * @memberOf HarnessUiApi
   */
  restoreWorkflowVersion(id: string, revision: number): Observable<WorkflowView> {
    return this.http.post<WorkflowView>(
      this.url(`/workflows/${encodeURIComponent(id)}/versions/${revision}/restore`),
      {}
    );
  }

  /**
   * @description Fetch a workflow run by id.
   * @return {Observable<WorkflowRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  workflowRun(runId: string): Observable<WorkflowRunView> {
    return this.http.get<WorkflowRunView>(this.url(`/workflows/runs/${encodeURIComponent(runId)}`));
  }

  /**
   * @description Resume a run paused at a human gate, or a run a person paused
   * @summary A gate answer sends its `decision` and its `nodeId`; a paused run
   * goes on with no decision.
   * @param {string} runId - the run id.
   * @param {string} [decision] - the gate option to resume with.
   * @param {string} [nodeId] - the gate the answer is for; absent is the first gate that waits.
   * @return {Observable<WorkflowRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  resumeWorkflowRun(
    runId: string,
    decision?: string,
    nodeId?: string
  ): Observable<WorkflowRunView> {
    const body: Record<string, string> = {};
    if (decision) body['decision'] = decision;
    if (nodeId) body['nodeId'] = nodeId;
    return this.http.post<WorkflowRunView>(
      this.url(`/workflows/runs/${encodeURIComponent(runId)}/resume`),
      body
    );
  }

  /**
   * @description Ask a live run to stop before its next block.
   * @summary Answers the run as it is now, with `pausing: true`; the block at
   * work finishes first and the row becomes `paused`.
   * @param {string} runId - the run id.
   * @return {Observable<WorkflowRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  pauseWorkflowRun(runId: string): Observable<WorkflowRunView> {
    return this.http.post<WorkflowRunView>(
      this.url(`/workflows/runs/${encodeURIComponent(runId)}/pause`),
      {}
    );
  }

  /**
   * @description Cancel a workflow run and drive it to a terminal `cancelled`.
   * @summary An idempotent cancel of an already-terminal run reports its
   * existing status instead of failing.
   * @param {string} runId - the run id.
   * @param {string} [reason] - optional human-readable cancel reason.
   * @return {Observable<WorkflowRunCancelResult>}
   * @method
   * @memberOf HarnessUiApi
   */
  cancelWorkflowRun(runId: string, reason?: string): Observable<WorkflowRunCancelResult> {
    return this.http.post<WorkflowRunCancelResult>(
      this.url(`/workflows/runs/${encodeURIComponent(runId)}/cancel`),
      reason ? { reason } : {}
    );
  }

  /**
   * @description Read a run's persisted lifecycle events after a cursor.
   * @summary Backs history replay and the read at each update of a followed
   * run: opening a past run re-renders its block status, streamed text, and
   * logs from the durable event log.
   * @param {string} runId - the run id.
   * @param {number} [after] - exclusive lower-bound `seq` cursor.
   * @return {Observable<WorkflowRunEvent[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  workflowRunEvents(runId: string, after?: number): Observable<WorkflowRunEvent[]> {
    return this.http.get<WorkflowRunEvent[]>(this.url(`/workflows/runs/${encodeURIComponent(runId)}/events`), {
      params: typeof after === 'number' ? new HttpParams().set('after', String(after)) : new HttpParams(),
    });
  }

  /**
   * @description Read the usual cost, tokens and price of each block of a workflow
   * @param {string} id - the workflow id.
   * @return {Observable<WorkflowAverages>} the averages by block id.
   * @method
   * @memberOf HarnessUiApi
   */
  workflowAverages(id: string): Observable<WorkflowAverages> {
    return this.http.get<WorkflowAverages>(this.url(`/workflows/${encodeURIComponent(id)}/averages`));
  }

  /**
   * @description Read the trigger of one workflow, with its state and note
   * @param {string} id - the workflow id.
   * @return {Observable<WorkflowTriggerView>} the trigger view.
   * @method
   * @memberOf HarnessUiApi
   */
  workflowTrigger(id: string): Observable<WorkflowTriggerView> {
    return this.http.get<WorkflowTriggerView>(this.url(`/workflows/${encodeURIComponent(id)}/trigger`));
  }

  /**
   * @description Turn the trigger of one workflow on or off
   * @summary Sends the human credential headers when the workflow has a command or a wide agent.
   * @param {string} id - the workflow id.
   * @param {SetWorkflowTriggerRequest} body - `on`, and the two limits.
   * @param {HarnessApprovalHeaders} [headers] - the approval headers of the person.
   * @return {Observable<WorkflowTriggerView>} the trigger after the change.
   * @method
   * @memberOf HarnessUiApi
   */
  setWorkflowTrigger(
    id: string,
    body: SetWorkflowTriggerRequest,
    headers?: HarnessApprovalHeaders
  ): Observable<WorkflowTriggerView> {
    return this.http.put<WorkflowTriggerView>(
      this.url(`/workflows/${encodeURIComponent(id)}/trigger`),
      body,
      this.approvalOptions(headers)
    );
  }

  /**
   * @description One page of the events a trigger received, newest first
   * @param {string} id - the workflow id.
   * @param {number} page - page number from 1.
   * @param {number} [limit] - rows of a page, 1 to 100.
   * @return {Observable<{ rows: WorkflowTriggerEventRow[]; total: number }>} the rows and the total.
   * @method
   * @memberOf HarnessUiApi
   */
  workflowTriggerEvents(
    id: string,
    page: number,
    limit?: number
  ): Observable<{ rows: WorkflowTriggerEventRow[]; total: number }> {
    let params = new HttpParams().set('page', String(page));
    params = withParam(params, 'limit', limit === undefined ? undefined : String(limit));
    return this.http.get<{ rows: WorkflowTriggerEventRow[]; total: number }>(
      this.url(`/workflows/${encodeURIComponent(id)}/trigger/events`),
      { params }
    );
  }

  /**
   * @description List the triggers of the workflows and the runs that wait for the person
   * @return {Observable<WorkflowTriggerOverview>} the triggers and the waiting runs.
   * @method
   * @memberOf HarnessUiApi
   */
  workflowTriggers(): Observable<WorkflowTriggerOverview> {
    return this.http.get<WorkflowTriggerOverview>(this.url('/workflows/triggers'));
  }

  // ---- Eval plane -------------------------------------------------------

  /**
   * @description List eval suites, optionally scoped to a project.
   * @param {string|null} [projectId] - restrict to suites owned by this project.
   * @return {Observable<EvalSuiteView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  evalSuites(projectId?: string | null): Observable<EvalSuiteView[]> {
    return this.http.get<EvalSuiteView[]>(this.url('/evals'), {
      params: withParam(new HttpParams(), 'projectId', projectId),
    });
  }

  /**
   * @description Fetch one eval suite by id.
   * @param {string} id - suite id.
   * @return {Observable<EvalSuiteView>}
   * @method
   * @memberOf HarnessUiApi
   */
  evalSuite(id: string): Observable<EvalSuiteView> {
    return this.http.get<EvalSuiteView>(this.url(`/evals/${encodeURIComponent(id)}`));
  }

  /**
   * @description Create an eval suite.
   * @param {Object} body - suite fields; `title` is required.
   * @return {Observable<EvalSuiteView>}
   * @method
   * @memberOf HarnessUiApi
   */
  createEvalSuite(body: Partial<EvalSuiteView> & { title: string }): Observable<EvalSuiteView> {
    return this.http.post<EvalSuiteView>(this.url('/evals'), body);
  }

  /**
   * @description Patch mutable fields of an eval suite.
   * @param {string} id - suite id.
   * @param {Object} body - suite fields to change.
   * @return {Observable<EvalSuiteView>}
   * @method
   * @memberOf HarnessUiApi
   */
  updateEvalSuite(id: string, body: Partial<EvalSuiteView>): Observable<EvalSuiteView> {
    return this.http.patch<EvalSuiteView>(this.url(`/evals/${encodeURIComponent(id)}`), body);
  }

  /**
   * @description Delete an eval suite.
   * @param {string} id - suite id.
   * @return {Observable<{removed: boolean}>}
   * @method
   * @memberOf HarnessUiApi
   */
  removeEvalSuite(id: string): Observable<{ removed: boolean }> {
    return this.http.delete<{ removed: boolean }>(this.url(`/evals/${encodeURIComponent(id)}`));
  }

  /**
   * @description List the frozen dataset cases bound to a suite.
   * @param {string} id - suite id.
   * @return {Observable<EvalCaseView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  evalCases(id: string): Observable<EvalCaseView[]> {
    return this.http.get<EvalCaseView[]>(this.url(`/evals/${encodeURIComponent(id)}/cases`));
  }

  /**
   * @description List the runs recorded for a suite, newest first.
   * @param {string} id - suite id.
   * @return {Observable<EvalRunView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  evalRuns(id: string): Observable<EvalRunView[]> {
    return this.http.get<EvalRunView[]>(this.url(`/evals/${encodeURIComponent(id)}/runs`));
  }

  /**
   * @description Start a run of the suite.
   * @param {string} id - suite id.
   * @param {EvalRunRequest} [body] - optional model/provider, inline cases, and baseline run.
   * @return {Observable<EvalRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  runEvalSuite(id: string, body: EvalRunRequest = {}): Observable<EvalRunView> {
    return this.http.post<EvalRunView>(this.url(`/evals/${encodeURIComponent(id)}/run`), body);
  }

  /**
   * @description Fetch one run by id.
   * @param {string} runId - run id.
   * @return {Observable<EvalRunView>}
   * @method
   * @memberOf HarnessUiApi
   */
  evalRun(runId: string): Observable<EvalRunView> {
    return this.http.get<EvalRunView>(this.url(`/evals/runs/${encodeURIComponent(runId)}`));
  }

  /**
   * @description Fetch the per-case results for a run.
   * @param {string} runId - run id.
   * @return {Observable<EvalCaseResultView[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  evalRunResults(runId: string): Observable<EvalCaseResultView[]> {
    return this.http.get<EvalCaseResultView[]>(this.url(`/evals/runs/${encodeURIComponent(runId)}/results`));
  }

  /**
   * @description Compare prompt variants across the requested models.
   * @param {EvalPromptCompareRequest} body - variants, optional suite/cases, and model ids.
   * @return {Observable<EvalVariantResult[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  comparePromptVariants(body: EvalPromptCompareRequest): Observable<EvalVariantResult[]> {
    return this.http.post<EvalVariantResult[]>(this.url('/evals/prompt/compare'), body);
  }

  // ---- Providers, routing and cost -------------------------------------

  /**
   * @description Read the provider routing configuration.
   * @return {Observable<unknown>} the routing document as returned by `GET /ai/routing`.
   * @method
   * @memberOf HarnessUiApi
   */
  aiRouting(): Observable<unknown> {
    return this.http.get<unknown>(this.url('/ai/routing'));
  }

  /**
   * @description List cost rows, optionally scoped to one session.
   * @param {string|null} [sessionId] - restrict to calls from this session.
   * @return {Observable<HarnessCostRow[]>}
   * @method
   * @memberOf HarnessUiApi
   */
  aiCostRows(sessionId?: string | null): Observable<HarnessCostRow[]> {
    return this.http.get<HarnessCostRow[]>(this.url('/ai/cost'), {
      params: withParam(new HttpParams(), 'sessionId', sessionId),
    });
  }

  /**
   * @description List the discovered memory-backed skills from the B6 store.
   * @summary Reads the `memory` plugin's `GET /memory/skills` catalogue. The
   * plugin is disabled ⇒ this route is unmounted and the request 404s; the host
   * gates the management surface on `isPluginEnabled("memory")` before calling.
   * @return {Observable<HarnessMemorySkillView[]>} the skill catalogue.
   * @method
   * @memberOf HarnessUiApi
   */
  memorySkills(): Observable<HarnessMemorySkillView[]> {
    return this.http.get<HarnessMemorySkillView[]>(this.url('/memory/skills'));
  }

  /**
   * @description List the writable discovery links a rewrite must update.
   * @return {Observable<HarnessMemoryDiscoveryLink[]>} the discovery links.
   * @method
   * @memberOf HarnessUiApi
   */
  memorySkillLinks(): Observable<HarnessMemoryDiscoveryLink[]> {
    return this.http.get<HarnessMemoryDiscoveryLink[]>(this.url('/memory/skills/links'));
  }

  /**
   * @description Read the reversible ledger for one skill.
   * @param {string} id - skill id, URL-encoded in the path.
   * @return {Observable<HarnessMemoryHistoryEntry[]>} the ledger entries.
   * @method
   * @memberOf HarnessUiApi
   */
  memorySkillHistory(id: string): Observable<HarnessMemoryHistoryEntry[]> {
    return this.http.get<HarnessMemoryHistoryEntry[]>(this.url(`/memory/skills/${encodeURIComponent(id)}/history`));
  }

  /**
   * @description Ask the plugin for the authoritative rename preview.
   * @param {string} id - skill id, URL-encoded in the path.
   * @param {HarnessMemoryRenameDraft} body - the proposed name.
   * @return {Observable<HarnessMemoryPreview>} the preview.
   * @method
   * @memberOf HarnessUiApi
   */
  previewMemorySkillRename(id: string, body: HarnessMemoryRenameDraft): Observable<HarnessMemoryPreview> {
    return this.http.post<HarnessMemoryPreview>(
      this.url(`/memory/skills/${encodeURIComponent(id)}/rename/preview`),
      body
    );
  }

  /**
   * @description Apply a confirmed skill rename.
   * @param {HarnessMemoryApplyRequest} body - target, confirmations, rewrites.
   * @return {Observable<HarnessMemorySkillView>} the renamed skill.
   * @method
   * @memberOf HarnessUiApi
   */
  renameMemorySkill(body: HarnessMemoryApplyRequest): Observable<HarnessMemorySkillView> {
    const id = body.targetSkillId;
    return this.http.post<HarnessMemorySkillView>(this.url(`/memory/skills/${encodeURIComponent(id)}/rename`), body);
  }

  /**
   * @description Ask the plugin for the authoritative merge preview.
   * @param {HarnessMemoryMergeDraft} body - target and source ids.
   * @return {Observable<HarnessMemoryPreview>} the preview.
   * @method
   * @memberOf HarnessUiApi
   */
  previewMemorySkillMerge(body: HarnessMemoryMergeDraft): Observable<HarnessMemoryPreview> {
    return this.http.post<HarnessMemoryPreview>(this.url('/memory/skills/merge/preview'), body);
  }

  /**
   * @description Apply a confirmed skill merge.
   * @param {HarnessMemoryApplyRequest} body - target, sources, confirmations.
   * @return {Observable<HarnessMemorySkillView>} the surviving skill.
   * @method
   * @memberOf HarnessUiApi
   */
  mergeMemorySkills(body: HarnessMemoryApplyRequest): Observable<HarnessMemorySkillView> {
    return this.http.post<HarnessMemorySkillView>(this.url('/memory/skills/merge'), body);
  }

  /**
   * @description Read the custom-root and evolution settings.
   * @return {Observable<HarnessMemorySkillSettings>} the settings.
   * @method
   * @memberOf HarnessUiApi
   */
  memorySkillSettings(): Observable<HarnessMemorySkillSettings> {
    return this.http.get<HarnessMemorySkillSettings>(this.url('/memory/skills/settings'));
  }

  /**
   * @description Persist a custom-root / evolution patch.
   * @param {HarnessMemorySkillSettingsUpdate} body - the settings patch.
   * @return {Observable<HarnessMemorySkillSettings>} the saved settings.
   * @method
   * @memberOf HarnessUiApi
   */
  saveMemorySkillSettings(body: HarnessMemorySkillSettingsUpdate): Observable<HarnessMemorySkillSettings> {
    return this.http.put<HarnessMemorySkillSettings>(this.url('/memory/skills/settings'), body);
  }

  /**
   * @description Re-run skill discovery after a rename or merge.
   * @return {Observable<HarnessMemorySkillView[]>} the refreshed catalogue.
   * @method
   * @memberOf HarnessUiApi
   */
  discoverMemorySkills(): Observable<HarnessMemorySkillView[]> {
    return this.http.post<HarnessMemorySkillView[]>(this.url('/memory/skills/discover'), {});
  }

  /**
   * @description Reverse a recorded rename or merge from the ledger.
   * @param {string} entryId - ledger entry id, URL-encoded in the path.
   * @return {Observable<HarnessMemorySkillView[]>} the restored catalogue.
   * @method
   * @memberOf HarnessUiApi
   */
  undoMemorySkillChange(entryId: string): Observable<HarnessMemorySkillView[]> {
    return this.http.post<HarnessMemorySkillView[]>(
      this.url(`/memory/skills/history/${encodeURIComponent(entryId)}/undo`),
      {}
    );
  }

  /**
   * @description Read the sign-in state of the account door
   * @param {string} [token] - bearer token to check instead of the stored one, when given.
   * @return {Observable<HarnessAuthSessionView>} whether the caller is admitted, whether an account exists, whether a session cookie is present and whether the server has a token configured.
   * @method
   * @memberOf HarnessUiApi
   */
  authSession(token?: string): Observable<HarnessAuthSessionView> {
    return this.http.get<HarnessAuthSessionView>(
      this.url('/auth/session'),
      token ? { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) } : {}
    );
  }

  /**
   * @description Sign in with the user name and password of the account
   * @param {string} username - user name of the account.
   * @param {string} password - password of the account.
   * @return {Observable<HarnessAuthUsernameView>} the signed-in user name; the session cookie rides the answer.
   * @method
   * @memberOf HarnessUiApi
   */
  login(username: string, password: string): Observable<HarnessAuthUsernameView> {
    return this.http.post<HarnessAuthUsernameView>(this.url('/auth/login'), { username, password });
  }

  /**
   * @description Sign in with an account token or check a server token
   * @param {string} token - the typed token.
   * @return {Observable<HarnessTokenLoginView>} `kind: "account"` with the user name (a session cookie rides the answer) or `kind: "server"` for the configured server token.
   * @method
   * @memberOf HarnessUiApi
   */
  tokenLogin(token: string): Observable<HarnessTokenLoginView> {
    return this.http.post<HarnessTokenLoginView>(this.url('/auth/token-login'), { token });
  }

  /**
   * @description Sign out of the session of the request
   * @return {Observable<HarnessAuthLogoutView>} confirmation; the server clears the session cookie.
   * @method
   * @memberOf HarnessUiApi
   */
  logout(): Observable<HarnessAuthLogoutView> {
    return this.http.post<HarnessAuthLogoutView>(this.url('/auth/logout'), {});
  }

  /**
   * @description Create the account once and sign the caller in
   * @param {string} username - user name of the new account.
   * @param {string} password - password of the new account.
   * @return {Observable<HarnessAuthAccountView>} the new user name and its one-time token; the session cookie rides the answer.
   * @method
   * @memberOf HarnessUiApi
   */
  createAccount(username: string, password: string): Observable<HarnessAuthAccountView> {
    return this.http.put<HarnessAuthAccountView>(this.url('/auth/account'), { username, password });
  }

  /**
   * @description Generate a new account token, shown once
   * @return {Observable<HarnessAccountTokenView>} the new token; the previous one is refused.
   * @method
   * @memberOf HarnessUiApi
   */
  generateAccountToken(): Observable<HarnessAccountTokenView> {
    return this.http.post<HarnessAccountTokenView>(this.url('/auth/account/token'), {});
  }

  /**
   * @description Change the password of the signed-in account
   * @param {string} current - current password.
   * @param {string} password - new password.
   * @return {Observable<HarnessAuthUsernameView>} the user name; the new session cookie rides the answer.
   * @method
   * @memberOf HarnessUiApi
   */
  changePassword(current: string, password: string): Observable<HarnessAuthUsernameView> {
    return this.http.post<HarnessAuthUsernameView>(this.url('/auth/account/password'), {
      current,
      password,
    });
  }
}

/** Sign-in state answered by `GET /auth/session`. */
export interface HarnessAuthSessionView {
  /** Whether the caller may use the server. */
  readonly admitted: boolean;
  /** Whether an account exists on this server. */
  readonly account: boolean;
  /** Whether the caller presented a session cookie. */
  readonly session: boolean;
  /** Whether the server has an auth token configured; never the token itself. */
  readonly token: boolean;
  /** Whether the caller is an admitted remote device with limited access. */
  readonly limited?: boolean;
  /** User name of the account, while admitted. */
  readonly username?: string;
  /** Whether the account has a token of its own, while admitted. */
  readonly accountToken?: boolean;
}

/** Answer of the routes that sign in with an account. */
export interface HarnessAuthUsernameView {
  /** User name of the signed-in account. */
  readonly username: string;
}

/** Answer of account creation: the user name and its one-time account token. */
export interface HarnessAuthAccountView {
  /** User name of the new account. */
  readonly username: string;
  /** Value of the new account token, shown once. */
  readonly token: string;
}

/** Answer of token sign-in: the account, or the configured server token. */
export interface HarnessTokenLoginView {
  /** Which token matched. */
  readonly kind: "account" | "server";
  /** User name of the account, for `kind: "account"`. */
  readonly username?: string;
}

/** Answer of a new account token. */
export interface HarnessAccountTokenView {
  /** Value of the new account token, shown once. */
  readonly token: string;
}

/** Answer of sign-out. */
export interface HarnessAuthLogoutView {
  /** Always `true` when the route answered. */
  readonly signedOut: boolean;
}

/**
 * @description Coerce a streamed SSE data payload into a {@link WorkflowRunEvent}.
 * @summary Returns `undefined` unless the payload carries the run id, workflow
 * id, numeric sequence, and string event type that identify a workflow frame.
 * @param {Record<string, unknown>} data - the parsed SSE `data` object.
 * @return {WorkflowRunEvent|undefined} the typed event, or `undefined`.
 * @function asWorkflowRunEvent
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export function asWorkflowRunEvent(data: Record<string, unknown>): WorkflowRunEvent | undefined {
  if (
    typeof data['runId'] !== 'string' ||
    typeof data['workflowId'] !== 'string' ||
    typeof data['seq'] !== 'number' ||
    typeof data['type'] !== 'string'
  ) {
    return undefined;
  }
  return {
    runId: data['runId'],
    workflowId: data['workflowId'],
    seq: data['seq'],
    type: data['type'] as WorkflowRunEvent['type'],
    ...(typeof data['blockId'] === 'string' ? { blockId: data['blockId'] } : {}),
    ...(typeof data['status'] === 'string' ? { status: data['status'] } : {}),
    payload: data['payload'] && typeof data['payload'] === 'object' ? (data['payload'] as Record<string, unknown>) : {},
    ts: typeof data['ts'] === 'number' ? data['ts'] : Date.now(),
  };
}
