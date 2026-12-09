import "reflect-metadata";
import { Module, type DynamicModule, type Type } from "@nestjs/common";
import {
  DecafCoreModule,
  getModuleFor,
  type DecafModuleOptions,
} from "@decaf-ts/for-nest";
import { Session, SessionEvent } from "../core/session/models";
import { PluginsController } from "./controllers/plugins.controller";
import { SessionsController } from "./controllers/sessions.controller";
import { SettingsController } from "./controllers/settings.controller";
import { SkillsController } from "./controllers/skills.controller";
import { JobsController } from "./controllers/jobs.controller";
import { WorkspaceController } from "./controllers/workspace.controller";
import { WorkspaceFilesController } from "./controllers/workspace-files.controller";
import {
  JobSseController,
  RootSseController,
  SseController,
} from "./controllers/events.controller";
import { Settings } from "./models/settings.model";
import { SkillRecord } from "./models/skill-record.model";
import { Attachment } from "../core/attachment/models";
import { Task, TaskDependency } from "../core/task/models";
import { Project } from "../core/project/models";
import { AttachmentController } from "./controllers/attachments.controller";
import { TaskController } from "./controllers/tasks.controller";
import { ProjectController } from "./controllers/projects.controller";
import { BoardController } from "./controllers/board.controller";
import { CostController } from "./controllers/cost.controller";
import { AgentController } from "./controllers/agents.controller";
import { WorkflowController } from "./controllers/workflows.controller";
import {
  Workflow,
  WorkflowRun,
  WorkflowVersion,
} from "../core/workflow/models";
import {
  AgentProfile,
  AgentProfileVersion,
} from "../core/studio/models";
import { HostController } from "./host/HostController";
import { HostShellController } from "./host/HostShellController";
import { HostAccessGuard } from "./host/access";
import "./host/open-in-app/OpenInAppService";
import "./host/PluginInventoryService";
import "./host/StaticShellService";
import { PluginLoaderService } from "../plugins/PluginLoaderService";
import { ContributionRegistry } from "../plugins/contributions/ContributionRegistry";
import { SseBridgeService } from "./events/sse";
import { RemoteMethodGuard } from "./auth/remote-method.guard";
import { SessionsApiService } from "./services/SessionsApiService";
import { SettingsService } from "./services/SettingsService";
import { SkillsApiService } from "./services/SkillsApiService";

/**
 * @description Models exposed through generated REST routes
 * @summary `Session` and `SessionEvent` are the core log; `Settings` and
 * `SkillRecord` are the server read models. Plugin bundles add their own models
 * before this list is consumed by the Nest module factory.
 * @const HARNESS_SERVER_MODELS
 * @category Server
 */
export const HARNESS_SERVER_MODELS = [
  Session,
  SessionEvent,
  Settings,
  SkillRecord,
  Attachment,
  Task,
  TaskDependency,
  Project,
  AgentProfile,
  AgentProfileVersion,
  Workflow,
  WorkflowVersion,
  WorkflowRun,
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
 * @interface HarnessServerModuleOptions
 * @category Server
 */
export interface HarnessServerModuleOptions {
  decaf: DecafModuleOptions;
  flavour: string;
  includeWeb?: boolean;
  controllerExposure?: Record<string, boolean | string[]>;
  extraControllers?: readonly Type<any>[];
  contributions?: ContributionRegistry;
}

/**
 * @description Harness Nest application module
 * @summary The dynamic module returned by {@link createHarnessServerModule}
 * always uses this class as its `module` token so callers can create a Nest
 * application from the result.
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
    SessionsController,
    SettingsController,
    SkillsController,
    PluginsController,
    JobsController,
    WorkspaceController,
    WorkspaceFilesController,
    AttachmentController,
    TaskController,
    ProjectController,
    BoardController,
    CostController,
    AgentController,
    WorkflowController,
    HostController,
    HostShellController,
  ];
  if (includeWeb) controllers.push(SseController, RootSseController, JobSseController);
  return controllers;
}

/**
 * @description Build the dynamic Nest module for the harness server
 * @summary Persistence must already be booted and every model (core, server,
 * and plugin) must already be flavoured for `options.flavour`; the generated
 * model module snapshots `Adapter.models(flavour)` at build time. Generated
 * model routes are off by default for the models that must go through service
 * validation (`AgentProfile`, `AgentProfileVersion`, `Workflow`,
 * `WorkflowVersion`, `WorkflowRun`) and for `Attachment`, so clients cannot
 * mass-assign server-owned fields such as `revision`, `contentHash`, `status`,
 * `costByBlock`, or `totalCost`; `options.controllerExposure` can override the
 * defaults, and the `AgentController`/`WorkflowController` REST surfaces carry
 * the validated CRUD. The creator console models (`CreatorRequest`,
 * `CreatorAuditEvent`) are registered for persistence but kept off the
 * generated CRUD surface so requests can only advance through the
 * approval-gated creator pipeline and the audit trail stays append-only. The
 * projection models `AuditEntry` and `InboxItem` are likewise registered for
 * persistence but kept off (exposed as `false`) so their generated CRUD and
 * statement routes are suppressed: rows are written only by
 * {@link AuditProjectionService}/{@link InboxProjectionService} and read only
 * through the `/audit` and `/inbox` controllers.
 * @param {HarnessServerModuleOptions} options - persistence and surface options.
 * @return {DynamicModule} the harness module.
 * @function createHarnessServerModule
 * @category Server
 */
export function createHarnessServerModule(
  options: HarnessServerModuleOptions
): DynamicModule {
  const includeWeb = options.includeWeb !== false;
  const core = DecafCoreModule.forRoot(options.decaf);
  const controllerExposure = {
    AgentProfile: false as const,
    AgentProfileVersion: false as const,
    Workflow: false as const,
    WorkflowVersion: false as const,
    WorkflowRun: false as const,
    CreatorRequest: false as const,
    CreatorAuditEvent: false as const,
    AuditEntry: false as const,
    InboxItem: false as const,
    ...(options.controllerExposure ?? {}),
    Attachment: false as const,
  };
  const models = getModuleFor(options.flavour).forRoot(options.flavour, {
    autoServices: false,
    controllerExposure,
    aggregations: false,
  });
  const contributions =
    options.contributions ?? new ContributionRegistry();
  return {
    module: HarnessServerModule,
    imports: [core, models],
    controllers: [
      ...harnessControllers(includeWeb),
      ...(options.extraControllers ?? []),
    ],
    providers: [
      SessionsApiService,
      SettingsService,
      SkillsApiService,
      SseBridgeService,
      RemoteMethodGuard,
      HostAccessGuard,
      PluginLoaderService,
      { provide: ContributionRegistry, useValue: contributions },
    ],
    exports: [
      SessionsApiService,
      SettingsService,
      SkillsApiService,
      SseBridgeService,
      PluginLoaderService,
      ContributionRegistry,
    ],
  };
}
