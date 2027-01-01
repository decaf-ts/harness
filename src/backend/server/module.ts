import "reflect-metadata";
import { Module, type DynamicModule, type Type } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import type { ModelConstructor } from "@decaf-ts/decorator-validation";
import {
  DecafCoreModule,
  getModuleFor,
  type DecafModuleOptions,
} from "@decaf-ts/for-nest";
import { Session, SessionEvent } from "../../shared/session/models";
import { PluginsController } from "./controllers/plugins.controller";
import { ApprovalsController } from "./controllers/approvals.controller";
import { InteractionsController } from "./controllers/interactions.controller";
import "../core/tools/ApprovalBrokerService";
import "./auth/approval-access";
import "./remote/RemoteEntry";
import "./local/LocalPage";
import { SessionsController } from "./controllers/sessions.controller";
import { SessionInfoController } from "./controllers/session-info.controller";
import { SettingsController } from "./controllers/settings.controller";
import { HarnessHomeController } from "./controllers/harness-home.controller";
import { BrandingController } from "./controllers/branding.controller";
import { SkillsController } from "./controllers/skills.controller";
import { JobsController } from "./controllers/jobs.controller";
import { WorkspaceController } from "./controllers/workspace.controller";
import { WorkspaceFilesController } from "./controllers/workspace-files.controller";
import {
  JobSseController,
  RootSseController,
  SseController,
} from "./controllers/events.controller";
import { updatesModule } from "./updates/UpdatesController";
import type { UpdateSubscriptions } from "./updates/UpdateSubscriptions";
import { Settings } from "./models/Settings";
import { SkillSettings } from "../../shared/settings/SkillSettings";
import { SkillRecord } from "./models/SkillRecord";
import { SkillImport } from "./models/SkillImport";
import { BrandingAsset } from "./models/BrandingAsset";
import { LastUsedModel } from "./models/LastUsedModel";
import { Attachment } from "../core/attachment/models";
import { Secret, SecretPepper } from "@decaf-ts/integrations/secrets";
import { Task, TaskDependency, TaskMessage } from "../core/task/models";
import { BoardColumnRow, BoardSyncRow } from "../core/board/models";
import { WorkspaceCheckRun, WorkspaceChecks } from "../core/task/checks/models";
import { Project } from "../core/project/models";
import {
  CredentialBinding,
  IntegrationBinding,
} from "../core/scoping/models";
import { AttachmentController } from "./controllers/attachments.controller";
import { TaskController } from "./controllers/tasks.controller";
import { WorkspaceChecksController } from "./controllers/workspace-checks.controller";
import { OrchestrationsController } from "./controllers/orchestrations.controller";
import { AgentConversationsController } from "./controllers/agent-conversations.controller";
import { RoomsController } from "./controllers/rooms.controller";
import { CommandsController } from "./controllers/commands.controller";
import { ProjectController } from "./controllers/projects.controller";
import { BoardController } from "./controllers/board.controller";
import { BoardSourcesController } from "./controllers/board-sources.controller";
import { CredentialsController } from "./controllers/credentials.controller";
import { IntegrationsController } from "./controllers/integrations.controller";
import { ScopingController } from "./controllers/scoping.controller";
import { CostController } from "./controllers/cost.controller";
import { ChangesController } from "./controllers/changes.controller";
import { BudgetController } from "./controllers/budget.controller";
import { RunnerController } from "./controllers/runners.controller";
import { AgenticRunController } from "./controllers/agentic.controller";
import "../core/agentic/AgenticRunService";
import { WorkflowController } from "./controllers/workflows.controller";
import { EvalsController } from "./controllers/evals.controller";
import { AiController } from "./controllers/ai.controller";
import {
  EvalCase,
  EvalCaseResult,
  EvalRun,
  EvalSuite,
  PromptEvalRun,
} from "../core/eval/models";
import {
  Workflow,
  WorkflowRun,
  WorkflowRunEvent,
  WorkflowTriggerEvent,
  WorkflowTriggerRow,
  WorkflowVersion,
} from "../core/workflow/models";
import {
  AgentProfile,
  AgentProfileVersion,
} from "../core/studio/models";
import {
  AgentHierarchy,
  AgentHierarchyNode,
} from "../core/hierarchy/models";
import { AgentHierarchyController } from "./controllers/hierarchies.controller";
import { HostController } from "./host/HostController";
import { HostShellController } from "./host/HostShellController";
import { HostAccessGuard } from "./host/access";
import "./host/DirectoryPickService";
import "./host/open-in-app/OpenInAppService";
import "./host/PluginInventoryService";
import "./host/StaticShellService";
import { PluginLoaderService } from "../plugins/PluginLoaderService";
import { ContributionRegistry } from "../plugins/contributions/ContributionRegistry";
import { SseBridgeService } from "./events/sse";
import { RemoteMethodGuard } from "./auth/remote-method.guard";
import { SessionsApiService } from "./services/SessionsApiService";
import { SettingsService } from "./services/SettingsService";
import { BrandingService } from "./services/BrandingService";
import { RunnerService } from "./services/RunnerService";
import { BudgetService } from "./services/BudgetService";
import { CostReportService } from "./services/CostReportService";
import { BudgetWatch } from "./services/BudgetWatch";
import { ProjectActionsService } from "./services/ProjectActionsService";
import { ProjectOverviewService } from "./services/ProjectOverviewService";
import { SkillsApiService } from "./services/SkillsApiService";
import { CommandDispatcherService } from "./services/CommandDispatcherService";
import { COMMAND_SOURCE_SERVICE, type CommandSource } from "./services/commandSource";
import { SessionExportService } from "./services/SessionExportService";
import { TaskRoutingService } from "../core/task/TaskRoutingService";
import type { SessionLogService } from "../core/session/SessionLogService";
import type { ProjectService } from "../core/project/ProjectService";
import type { IntegrationBindingService } from "../core/scoping/IntegrationBindingService";
import type { AgentProfileService } from "../core/studio/AgentProfileService";
import type { TaskFlowService } from "../core/task/TaskFlowService";
import type { EventBus } from "../core/events/EventBus";
import type { LlmSelector } from "../core/llm/LlmSelector";
import type { TaskChecksService } from "../core/task/checks/TaskChecksService";
import type { TaskService } from "../core/task/TaskService";
import type { WorkspaceRegistry } from "../core/workspace/WorkspaceRegistry";
import type { HarnessRegistry } from "../core/registry/HarnessRegistry";
import type { AttachmentService } from "../core/attachment/AttachmentService";
import type { CostService } from "../core/cost/CostService";
import type { ChangeLogService } from "../core/changes/ChangeLogService";
import { CostRow } from "../core/cost/CostRow";
import { ChangeRecord } from "../core/changes/models";
import { Account, AccountSession } from "../core/account/models";
import { AuthController } from "./auth/auth.controller";

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}

function requireService<T>(key: string, label: string): T {
  const service = tryService<T>(key);
  if (!service) {
    throw new Error(`The ${label} service "${key}" is not registered`);
  }
  return service;
}

/**
 * @description Models exposed through generated REST routes
 * @summary `Session` and `SessionEvent` are the core log; `Settings` and
 * `SkillRecord` are the server read models; `Secret` is the encrypted secret
 * store model. Plugin bundles add their own models before this list is consumed
 * by the Nest module factory.
 * @const HARNESS_SERVER_MODELS
 * @category Server
 */
export const HARNESS_SERVER_MODELS = [
  Session,
  SessionEvent,
  Settings,
  SkillSettings,
  SkillRecord,
  SkillImport,
  BrandingAsset,
  LastUsedModel,
  Attachment,
  Secret,
  // The vault writes it beside `Secret`: unattached, a RAM server cannot store a secret.
  SecretPepper,
  Task,
  TaskDependency,
  TaskMessage,
  BoardColumnRow,
  BoardSyncRow,
  WorkspaceChecks,
  WorkspaceCheckRun,
  Project,
  CredentialBinding,
  IntegrationBinding,
  AgentProfile,
  AgentProfileVersion,
  AgentHierarchy,
  AgentHierarchyNode,
  Workflow,
  WorkflowVersion,
  WorkflowRun,
  WorkflowRunEvent,
  WorkflowTriggerRow,
  WorkflowTriggerEvent,
  EvalSuite,
  EvalCase,
  EvalRun,
  EvalCaseResult,
  PromptEvalRun,
  CostRow,
  ChangeRecord,
  Account,
  AccountSession,
] as const;

/**
 * @description Options for the harness Nest module factory
 * @summary Wires persistence, the controller surface, and optional plugin
 * contributions into {@link createHarnessServerModule}.
 * @param {DecafModuleOptions} decaf - persistence/decaf module options.
 * @param {string} flavour - persistence flavour the models are flavoured for.
 * @param {boolean} [includeWeb] - mount the web SSE surface (default true).
 * @param {Record<string, boolean|string[]>} [controllerExposure] - per-model
 * override of generated REST route exposure; merged over the secure defaults.
 * @param {Array<Type>} [extraControllers] - additional controllers to mount.
 * @param {ContributionRegistry} [contributions] - plugin contribution registry.
 * @param {UpdateSubscriptions} [updates] - mounts the updates entry, with the web surface only.
 * @interface HarnessServerModuleOptions
 * @category Server
 */
export interface HarnessServerModuleOptions {
  decaf: DecafModuleOptions;
  flavour: string;
  includeWeb?: boolean;
  controllerExposure?: Record<string, boolean | string[]>;
  controllerFilter?: (model: ModelConstructor<any>) => boolean;
  extraControllers?: readonly Type<any>[];
  contributions?: ContributionRegistry;
  updates?: UpdateSubscriptions;
}

/**
 * @description Harness Nest application module
 * @summary The dynamic module returned by {@link createHarnessServerModule}
 * always uses this class as its `module` token so callers can create a Nest
 * application from the result. Generated model routes follow the secure
 * defaults from {@link createHarnessServerModule}, which suppress direct CRUD
 * for `Secret` along with the other server-owned and invariant-bearing models
 * unless a caller overrides the default.
 * @class HarnessServerModule
 * @category Server
 */
@Module({})
export class HarnessServerModule {}

/**
 * @description Custom controllers of the harness server
 * @param {boolean} includeWeb - whether the web SSE surface is mounted.
 * @return {Array<Type<any>>} the controller classes.
 * @function harnessControllers
 * @category Server
 */
export function harnessControllers(includeWeb = true): Type<any>[] {
  const controllers: Type<any>[] = [
    // Literal root SSE paths (`/interactions/stream`, `/approvals/stream`)
    // must be registered before controllers with `:id` parameters under the
    // same prefix, or Express matches the parameter route first.
    ...(includeWeb ? [RootSseController] : []),
    SessionsController,
    SessionInfoController,
    SettingsController,
    HarnessHomeController,
    BrandingController,
    SkillsController,
    PluginsController,
    ApprovalsController,
    InteractionsController,
    JobsController,
    WorkspaceController,
    WorkspaceFilesController,
    AttachmentController,
    TaskController,
    WorkspaceChecksController,
    OrchestrationsController,
    AgentConversationsController,
    RoomsController,
    CommandsController,
    ProjectController,
    BoardSourcesController,
    BoardController,
    CredentialsController,
    IntegrationsController,
    ScopingController,
    CostController,
    ChangesController,
    BudgetController,
    RunnerController,
    AgenticRunController,
    AgentHierarchyController,
    WorkflowController,
    EvalsController,
    AiController,
    AuthController,
    HostController,
    HostShellController,
  ];
  if (includeWeb) controllers.push(SseController, JobSseController);
  return controllers;
}

/**
 * @description Resolves the generated controller exposure map for the harness server
 * @summary Starts from the default exposure map and applies caller overrides.
 * Generated model routes are off by default for every registered model whose
 * writes must go through a service invariant or whose reads have a
 * hand-written controller: `Session`/`SessionEvent` (append-only log),
 * `TaskDependency` (cycle and dedup validation in
 * `TaskService.setDependencies`), `Project` (unique key, workspace existence,
 * server timestamps), `Settings`/`SkillRecord` (server read models with
 * merge/catalog semantics), `Secret` (encrypted secret store; generated CRUD
 * and statement routes are suppressed), `Task`, `AgentProfile`,
 * `AgentProfileVersion`, `AgentHierarchy`, `AgentHierarchyNode`, `Workflow`,
 * `WorkflowVersion`, `WorkflowRun`, `WorkflowRunEvent`, `EvalSuite`,
 * `EvalCase`, `EvalRun`, `EvalCaseResult`, `PromptEvalRun`,
 * `CredentialBinding`, `IntegrationBinding`, `CostRow` (written only by
 * `CostService`, read through `/ai/cost`), and `Attachment`. Clients
 * therefore cannot mass-assign server-owned fields such as `revision`,
 * `contentHash`, `status`, `costByBlock`, `totalCost`, the session event
 * sequence, or the `Task` routing refs (`agentProfileId`, `workflowId`,
 * `sessionId`, `runId`) that only `TaskRoutingService` may write. The creator
 * console models (`CreatorRequest`, `CreatorAuditEvent`) stay off so requests
 * can only advance through the approval-gated creator pipeline and the audit
 * trail stays append-only. The projection models `AuditEntry` and `InboxItem`
 * stay off: rows are written only by {@link AuditProjectionService}/{@link
 * InboxProjectionService} and read only through the `/audit` and `/inbox`
 * controllers. Plugin state models (`FilesSettings`, `MemoryEntry`,
 * `TerminalInteraction`, `WorkflowRoleConfiguration`, `WorkflowPreferences`,
 * `WorkflowPotetoMode`, `BrowserSettings`) stay off as well: their bundle services own
 * validation, event append, and merge-on-update behavior, and each has a
 * hand-written HTTP or tool surface. `Account`/`AccountSession` stay off: the
 * account is managed only through the `/auth/*` routes and the command line,
 * and a session row is keyed by a hash of the cookie value with no CRUD or
 * tool surface. Caller `overrides` are merged on top of
 * the defaults except `Attachment`, which is always forced off.
 * @param {Record<string, boolean | string[]>} [overrides] - optional per-model exposure overrides.
 * @return {Record<string, boolean | string[]>} the resolved controller exposure map.
 * @function resolveHarnessControllerExposure
 * @category Server
 */
export function resolveHarnessControllerExposure(
  overrides?: Record<string, boolean | string[]>
): Record<string, boolean | string[]> {
  return {
    Session: false,
    SessionEvent: false,
    Settings: false,
    SkillSettings: false,
    SkillRecord: false,
    SkillImport: false,
    BrandingAsset: false,
    LastUsedModel: false,
    Task: false,
    TaskDependency: false,
    TaskMessage: false,
    BoardColumnRow: false,
    BoardSyncRow: false,
    WorkspaceChecks: false,
    WorkspaceCheckRun: false,
    Project: false,
    AgentProfile: false,
    AgentProfileVersion: false,
    AgentHierarchy: false,
    AgentHierarchyNode: false,
    Workflow: false,
    WorkflowVersion: false,
    WorkflowRun: false,
    WorkflowRunEvent: false,
    WorkflowTriggerRow: false,
    WorkflowTriggerEvent: false,
    CostRow: false,
    ChangeRecord: false,
    Account: false,
    AccountSession: false,
    CreatorRequest: false,
    CreatorAuditEvent: false,
    AuditEntry: false,
    InboxItem: false,
    FilesSettings: false,
    BrowserSettings: false,
    SlackSettings: false,
    MemoryEntry: false,
    MemorySkillVersion: false,
    MemorySkillAlias: false,
    TerminalInteraction: false,
    WorkflowRoleConfiguration: false,
    WorkflowPreferences: false,
    WorkflowPotetoMode: false,
    EvalSuite: false,
    EvalCase: false,
    EvalRun: false,
    EvalCaseResult: false,
    PromptEvalRun: false,
    Secret: false,
    SecretPepper: false,
    CredentialBinding: false,
    IntegrationBinding: false,
    ...(overrides ?? {}),
    Attachment: false,
  };
}

/**
 * @description Builds the Nest dynamic module for the harness server
 * @summary Assembles the decaf core module, generated model controllers for the
 * configured flavour, harness REST/SSE controllers, plugin-contributed
 * controllers, and provided services.
 * @param {HarnessServerModuleOptions} options - decaf config, flavour, controller exposure, and contributed controllers.
 * @return {DynamicModule} the composable harness server module.
 * @function createHarnessServerModule
 * @category Server
 */
export function createHarnessServerModule(
  options: HarnessServerModuleOptions
): DynamicModule {
  const includeWeb = options.includeWeb !== false;
  const core = DecafCoreModule.forRoot(options.decaf);
  const controllerExposure = resolveHarnessControllerExposure(
    options.controllerExposure
  );
  const models = getModuleFor(options.flavour).forRoot(options.flavour, {
    autoServices: false,
    controllerExposure,
    controllerFilter: options.controllerFilter,
    aggregations: false,
  });
  const contributions =
    options.contributions ?? new ContributionRegistry();
  return {
    module: HarnessServerModule,
    imports: [core, models, ...(includeWeb && options.updates ? [updatesModule(options.updates)] : [])],
    controllers: [
      ...harnessControllers(includeWeb),
      ...(options.extraControllers ?? []),
    ],
    providers: [
      SessionsApiService,
      SettingsService,
      BrandingService,
      {
        provide: RunnerService,
        useFactory: (
          contributions: ContributionRegistry,
          plugins: PluginLoaderService,
          settings: SettingsService
        ) => new RunnerService({ contributions, plugins, settings }),
        inject: [ContributionRegistry, PluginLoaderService, SettingsService],
      },
      {
        provide: BudgetService,
        useFactory: (settings: SettingsService) =>
          new BudgetService({
            settings,
            cost: () => tryService<CostService>("harness-cost"),
            changes: () =>
              tryService<ChangeLogService>("harness-changes"),
            bus: () => tryService<EventBus>("harness-event-bus"),
            projects: () => tryService<ProjectService>("harness-projects"),
            profiles: () =>
              tryService<AgentProfileService>("harness-agent-profiles"),
            providers: () => tryService<LlmSelector>("harness-llm"),
          }),
        inject: [SettingsService],
      },
      {
        provide: CostReportService,
        useFactory: () =>
          new CostReportService({
            cost: () => tryService<CostService>("harness-cost"),
            projects: () => tryService<ProjectService>("harness-projects"),
            tasks: () => tryService<TaskService>("harness-tasks"),
            profiles: () =>
              tryService<AgentProfileService>("harness-agent-profiles"),
            sessions: () =>
              tryService<SessionLogService>("harness-sessions"),
          }),
        inject: [],
      },
      {
        provide: BudgetWatch,
        useFactory: (budget: BudgetService) =>
          new BudgetWatch({
            budget,
            bus: requireService<EventBus>("harness-event-bus", "event bus"),
            flow: requireService<TaskFlowService>(
              "harness-task-flow",
              "task flow"
            ),
            tasks: requireService<TaskService>("harness-tasks", "task"),
          }),
        inject: [BudgetService],
      },
      {
        provide: ProjectOverviewService,
        useFactory: (budget: BudgetService) =>
          new ProjectOverviewService({
            projects: requireService<ProjectService>("harness-projects", "project"),
            tasks: requireService<TaskService>("harness-tasks", "task"),
            checks: requireService<TaskChecksService>("harness-task-checks", "task checks"),
            workspaces: requireService<WorkspaceRegistry>(
              "harness-workspace-registry",
              "workspace registry"
            ),
            budget,
            cost: () => tryService<CostService>("harness-cost"),
            profiles: tryService<AgentProfileService>("harness-agent-profiles"),
            sessions: tryService<SessionLogService>("harness-sessions"),
            integrations: tryService<IntegrationBindingService>(
              "harness-integration-bindings"
            ),
          }),
        inject: [BudgetService],
      },
      {
        provide: ProjectActionsService,
        useFactory: () =>
          new ProjectActionsService({
            projects: requireService("harness-projects", "project"),
            tasks: requireService("harness-tasks", "task"),
            flow: requireService("harness-task-flow", "task flow"),
            sessions: requireService("harness-sessions", "session log"),
            changes: requireService("harness-changes", "change log"),
            workflows: requireService("harness-workflows", "workflow"),
            profiles: requireService("harness-agent-profiles", "agent profile"),
            permissions: requireService("harness-permissions", "permissions"),
          }),
      },
      SkillsApiService,
      SseBridgeService,
      RemoteMethodGuard,
      HostAccessGuard,
      PluginLoaderService,
      { provide: ContributionRegistry, useValue: contributions },
      {
        provide: TaskRoutingService,
        useFactory: () =>
          new TaskRoutingService({
            tasks: requireService("harness-tasks", "task"),
            profiles: tryService("harness-agent-profiles"),
            agentic: tryService("harness-agentic-runs"),
            workflows: tryService("harness-workflows"),
            sessions: tryService("harness-session-api"),
            sessionLog: tryService("harness-sessions"),
            flow: tryService("harness-task-flow"),
          }),
      },
      {
        provide: CommandDispatcherService,
        useFactory: (loader: PluginLoaderService) =>
          new CommandDispatcherService({
            contributions,
            loader,
            source: () =>
              tryService<HarnessRegistry>("harness-registry")
                ?.serviceProviders(COMMAND_SOURCE_SERVICE)
                .at(-1)?.value as CommandSource | undefined,
            sessions: tryService<SessionLogService>("harness-sessions"),
          }),
        inject: [PluginLoaderService],
      },
      {
        provide: SessionExportService,
        useFactory: () =>
          new SessionExportService({
            sessions: requireService<SessionLogService>(
              "harness-sessions",
              "session log"
            ),
            attachments: tryService<AttachmentService>("harness-attachments"),
          }),
      },
    ],
    exports: [
      SessionsApiService,
      SettingsService,
      BrandingService,
      RunnerService,
      BudgetService,
      CostReportService,
      BudgetWatch,
      ProjectActionsService,
      ProjectOverviewService,
      SkillsApiService,
      SseBridgeService,
      PluginLoaderService,
      ContributionRegistry,
      TaskRoutingService,
      CommandDispatcherService,
      SessionExportService,
    ],
  };
}
