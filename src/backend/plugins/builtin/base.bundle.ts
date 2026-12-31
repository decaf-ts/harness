import "reflect-metadata";
import { expose } from "@decaf-ts/for-nest";
import { Interaction, PermissionSelection } from "../../core/interaction/models";
import { Schedule, ScheduleDelivery } from "../../core/schedule/models";
import { DeletedSession } from "../../core/session/deleted-session";
import type { SessionDeletionService } from "../../core/session/SessionDeletionService";
import "../../core/session/SessionDeletionService";
import { WorkspaceRecord, WorkspaceRegistryState } from "../../core/workspace/models";
import { COMMAND_NAME_PATTERN } from "../../../shared/commands/parse-command";
import { Adapter, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { Logging } from "@decaf-ts/logging";
import { mkdir, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { registerContextLoaders } from "../../core/context/wiring";
import {
  isPathInside,
  realTarget,
  realTargetNearest,
} from "../../core/tools/FileSystemService";
import { TokenMeterService } from "../../core/llm/TokenMeterService";
import {
  AGENT_RULES_SECTION_NAME,
  AGENT_RULES_SECTION_ORDER,
  agentRulesSectionText,
} from "../../core/agent/agentRulesSection";
import { BasicCompactionService } from "../../core/session/BasicCompactionService";
import { SubagentService } from "../../core/subagent/SubagentService";
import { registerCompactionEventType } from "../../core/session/compaction";
import {
  SessionCheckpointService,
  registerCheckpointEventType,
} from "../../core/session/checkpoints";
import { registerWorkingDirectoryEventTypes } from "../../core/session/working-directory";
import { SessionQueryService } from "../../core/session/SessionQueryService";
import {
  SessionTitleService,
  registerSessionTitleEventType,
} from "../../core/session/titles";
import { SkillFsProvider } from "../../core/skills/SkillFsProvider";
import { SkillInvocationService } from "../../core/skills/SkillInvocationService";
import { AgentCallService } from "../../core/studio/AgentCallService";
import {
  builtinCommandName,
  builtinCommandTokens,
} from "../../../shared/commands/builtin";
import {
  FsEditTool,
  FsListTool,
  FsMetaTool,
} from "../../core/tools/builtin/fs.tool";
import { GlobTool } from "../../core/tools/builtin/glob.tool";
import { GrepTool } from "../../core/tools/builtin/grep.tool";
import { StrReplaceTool } from "../../core/tools/builtin/str-replace.tool";
import { PatchTool } from "../../core/tools/builtin/patch.tool";
import { ObservationPolicy } from "../../core/tools/ObservationPolicy";
import { SkillTool } from "../../core/tools/builtin/skill.tool";
import { CompactTool } from "../../core/tools/builtin/compact.tool";
import { registerCompactRequestEventType } from "../../core/tools/builtin/compact";
import { SpillTool } from "../../core/tools/builtin/spill.tool";
import {
  registerBuiltinTools,
  registerGoalTools,
  registerPlanModeTools,
  registerScheduleTools,
  registerSubagentTools,
  registerTaskTools,
  registerTeamTools,
  registerWebBundle,
} from "../../core/tools/builtin/index";
import { registerTeamTurn } from "../../core/task/teamTurn";
import { reviewVerdict } from "../../core/task/reviewGuard";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import "../../core/task/checks/TaskChecksService";
import type { TaskChecksService } from "../../core/task/checks/TaskChecksService";
import "../../core/workflow/WorkflowService";
import type { WorkflowService } from "../../core/workflow/WorkflowService";
import type { TaskService } from "../../core/task/TaskService";
import type { AgentHierarchyService } from "../../core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import { TeamTaskService } from "../../core/team/TeamTaskService";
import { TeamRunner } from "../../core/team/TeamRunner";
import "../../core/tools/builtin/job.service";
import type { HarnessJobService } from "../../core/tools/builtin/job.service";
import {
  JobCreateTool,
  JobKillTool,
  JobListTool,
  JobOutputTool,
} from "../../core/tools/builtin/job.tool";
import "../../core/tools/builtin/pty.service";
import type { HarnessPtyService } from "../../core/tools/builtin/pty.service";
import { PtyTool } from "../../core/tools/builtin/pty.tool";
import { PersistentBashTool } from "../../core/tools/builtin/bash.tool";
import { ShellService } from "../../core/tools/shell.service";
import {
  SandboxPolicyService,
  registerSandboxPolicyEventType,
  type SandboxMode,
} from "../../core/tools/SandboxPolicy";
import {
  HarnessToolsEnvironment,
  type ToolRegistry,
} from "../../core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  createToolDeadlineHooks,
  createToolResultPrunerListener,
  type ToolDeadlinePolicy,
  type ToolGuardMode,
  type ToolPostExecutionContext,
} from "../../core/tools/pipeline";
import { SpillPolicy } from "../../core/tools/SpillPolicy";
import { SubprocessService } from "../../core/tools/SubprocessService";
import { scrubSensitivePatterns } from "../../core/llm/redaction";
import { SpillStore } from "../../core/tools/SpillStore";
import { ToolResultPruner } from "../../core/tools/ToolResultPruner";
import {
  connectorFailureMessage,
  registerMcpBundle,
} from "../../core/tools/McpToolBridge";
import "../../core/info/SessionInfoService";
import type { SessionInfoService } from "../../core/info/SessionInfoService";
import { registerLspBundle } from "../../core/tools/builtin/lsp.tool";
import { InteractionService } from "../../core/interaction/InteractionService";
import { PermissionPresetService } from "../../core/interaction/PermissionPresetService";
import {
  AskUserQuestionTool,
  PermissionPresetTool,
} from "../../core/interaction/tools";
import { registerInteractionEventTypes } from "../../core/events/interaction-events";
import type { PlanModeService } from "../../core/plan/PlanModeService";
import "../../core/plan/PlanModeService";
import { CORE_PRESETS, STANDARD_PRESET_ID } from "../../core/preset/builtins";
import type { PresetRegistry } from "../../core/preset/PresetRegistry";
import "../../core/preset/PresetRegistry";
import type { GoalService } from "../../core/goal/GoalService";
import "../../core/goal/GoalService";
import type { GoalRoundDriverService } from "../../core/goal/GoalRoundDriverService";
import "../../core/goal/GoalRoundDriverService";
import { ScheduleService } from "../../core/schedule/ScheduleService";
import { registerScheduleArchiveAdmission } from "../../core/schedule/archiveAdmission";
import { registerSubagentArchiveAdmission } from "../../core/subagent/archiveAdmission";
import { registerSessionArchiveAdmission } from "../../core/session/archiveAdmission";
import { registerProjectAdmission } from "../../core/project/projectAdmission";
import { registerAgentPauseAdmission } from "../../core/studio/agentPauseAdmission";
import type { ProjectService } from "../../core/project/ProjectService";
import { sessionSecrets } from "../../core/interaction/SessionSecretService";
import {
  WORKSPACE_SESSION_ARCHIVED_CHANNEL,
  WorkspaceRegistry,
} from "../../core/workspace/WorkspaceRegistry";
import {
  WORKSPACE_SETTINGS_CHANNEL,
  workFolderSkillRoots,
} from "../../core/workspace/workFolder";
import { registerJobArchiveAdmission } from "../../core/tools/builtin/jobArchive";
import { WorkspaceFiles } from "../../core/workspace/WorkspaceFiles";
import { AttachmentService } from "../../core/attachment/AttachmentService";
import { DeliverableService } from "../../core/deliverables/DeliverableService";
import { registerPresentTool } from "../../core/tools/builtin/present.tool";
import {
  envStringArray,
  expandHomePath,
  resolveToolGuardMode,
  resolveHarnessHome,
} from "../../core/config";
import { harnessHomeConfigDir } from "../../core/home/locations";
import { HarnessError } from "../../../shared/errors";
import { registerHarnessInspectTool } from "../tools/harness-inspect.tool";

import { registerHarnessPluginsTool } from "../tools/harness-plugins.tool";
import { TurnTrackingService } from "../../core/session/turnTracking";
import type { HarnessBundle, BundleContext } from "../types";
import { resolveHarnessSourceRoot } from "./source";

// These rows are written only by their services (mode, interactions, schedules, workspaces, log);
// no screen uses their generated CRUD routes, so those routes stay closed.
for (const model of [
  Interaction,
  PermissionSelection,
  Schedule,
  ScheduleDelivery,
  DeletedSession,
  WorkspaceRecord,
  WorkspaceRegistryState,
]) {
  expose("never")(model);
}

// Registered here so the service key is available to plugins that recover
// interrupted turns without importing harness internals.
void TurnTrackingService;

/**
 * @description Workspace root the built-in tools are confined to
 * @param {BundleContext} ctx - the bundle context.
 * @return {string} the absolute workspace root.
 * @function workspaceRootOf
 * @category Plugins
 */
function workspaceRootOf(ctx: BundleContext): string {
  const configured = ctx.tools.settings(ctx.context).workspaceRoot;
  if (typeof configured === "string" && configured.length > 0) {
    return resolve(configured);
  }
  return resolve(HarnessToolsEnvironment.harness.tools.workspaceRoot);
}


/** Derive a command name from a command id, mirroring the dispatcher rule. */
function hostCommandNameOf(id: string): string {
  let name = String(id ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!/^[a-z]/.test(name)) name = name.length ? `c-${name}` : "command";
  return name.slice(0, 32).replace(/-+$/g, "") || "command";
}

/**
 * @description Resolve the host command names visible in one bundle context
 * @summary Joins the `command` contributions with the registered handlers, the
 * same way the command dispatcher resolves its effective catalogue: a declared
 * `name` wins over the name derived from the contribution id, first-party
 * definition ids also expose their `en` and `pt` aliases, and a handler-only
 * registration keeps the name derived from its id. The returned predicate is
 * used by {@link SkillInvocationService} so a host command always wins over a
 * skill of the same name.
 * @param {BundleContext} ctx - bundle context holding the contributions and handlers.
 * @return {function(string): boolean | undefined} predicate matching a typed `/name` token, when command handlers exist.
 * @function hostCommandMatcher
 * @category Plugins
 */
function hostCommandMatcher(
  ctx: BundleContext
): ((name: string) => boolean) | undefined {
  if (!ctx.commands) return undefined;
  return (name: string) =>
    collectHostCommandNames(ctx).has(String(name ?? "").trim().toLowerCase());
}

/** Collect the effective host command names of one bundle context. */
function collectHostCommandNames(ctx: BundleContext): Set<string> {
  const names = new Set<string>();
  if (!ctx.commands) return names;
  const contributions = new Map<
    string,
    { id: string; pluginId?: string; name?: string; definitionId?: string }
  >();
  for (const value of ctx.contributions?.contributionsOfKind("command") ??
    []) {
    const record = (value ?? {}) as Record<string, any>;
    const data = (record["data"] ?? {}) as Record<string, any>;
    const id = typeof record["id"] === "string" ? record["id"].trim() : "";
    if (!id) continue;
    const pluginId =
      typeof record["pluginId"] === "string" && record["pluginId"].length > 0
        ? record["pluginId"]
        : undefined;
    const declaredName =
      typeof record["name"] === "string"
        ? record["name"].trim()
        : typeof data["name"] === "string"
          ? data["name"].trim()
          : "";
    const definitionId =
      typeof record["definitionId"] === "string"
        ? record["definitionId"]
        : typeof data["definitionId"] === "string"
          ? data["definitionId"]
          : undefined;
    contributions.set(`${pluginId ?? ""}\u0000${id}`, {
      id,
      ...(pluginId ? { pluginId } : {}),
      ...(declaredName ? { name: declaredName } : {}),
      ...(definitionId ? { definitionId } : {}),
    });
  }
  const addName = (name: string): void => {
    const token = String(name ?? "").trim().toLowerCase();
    if (COMMAND_NAME_PATTERN.test(token)) names.add(token);
  };
  const addAliases = (definitionId?: string): void => {
    if (!definitionId) return;
    const capability = builtinCommandName({ definitionId });
    if (!capability) return;
    addName(builtinCommandTokens.en[capability]);
    addName(builtinCommandTokens.pt[capability]);
  };
  const effectiveName = (entry: {
    id: string;
    name?: string;
  }): string =>
    entry.name && COMMAND_NAME_PATTERN.test(entry.name.toLowerCase())
      ? entry.name.toLowerCase()
      : hostCommandNameOf(entry.id);
  for (const handler of ctx.commands.entries()) {
    const key = `${handler.pluginId ?? ""}\u0000${handler.id}`;
    const contribution = contributions.get(key);
    contributions.delete(key);
    addName(effectiveName({ id: handler.id, name: contribution?.name }));
    addAliases(contribution?.definitionId);
  }
  for (const contribution of contributions.values()) {
    addName(effectiveName(contribution));
    addAliases(contribution.definitionId);
  }
  return names;
}

/**
 * @description Whether the workspace root can host harness subdirectories
 * @summary A root that exists but is not a directory (a regular file, or a path
 * whose parent is a file) cannot be used as the base for `.harness` storage, so
 * callers skip directory creation instead of failing boot. A missing root is
 * treated as usable because recursive creation still makes it.
 * @param {string} root - absolute workspace root.
 * @return {Promise<boolean>} true when the root is a directory or absent.
 * @function isUsableWorkspaceRoot
 * @category Plugins
 */
async function isUsableWorkspaceRoot(root: string): Promise<boolean> {
  try {
    return (await stat(root)).isDirectory();
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
  }
}

/**
 * @description Read a registered service when this boot may not include its module
 * @summary A partial boot (tests, tools only) registers only the services it loads. Callers treat
 * an absent service as no work to do instead of failing the bundle. The injectable registry tells
 * the two cases apart: an unregistered key has no definition, so it answers `undefined`; a
 * registered service is returned (or built through the registry, which keeps a construction error
 * intact), so a broken gate fails the boot instead of disappearing.
 * @param {string} key - the decaf service key (dots normalize to dashes as in `Service.get`).
 * @return {T | undefined} the service, or `undefined` when it is not registered.
 * @throws {Error} When the service is registered but its construction fails.
 * @function optionalService
 * @category Plugins
 */
function optionalService<T>(key: string): T | undefined {
  const serviceKey = key.replaceAll(".", "-");
  const definition = Injectables.scoped().definition(serviceKey);
  if (!definition) return undefined;
  if (definition.instance) return definition.instance as T;
  return Injectables.build(Symbol.for(serviceKey)) as T;
}

const log = Logging.for("HarnessBaseBundle");

/**
 * @description Resolve the deployment sandbox default mode
 * @summary `HARNESS__SANDBOX__MODE` overrides the fail-safe `read-only` default.
 * An unknown value throws instead of falling back silently, so a typo cannot
 * silently widen the sandbox.
 * @return {SandboxMode} the configured default mode.
 * @function resolveSandboxMode
 * @category Plugins
 */
function resolveSandboxMode(): SandboxMode {
  const configured = process.env.HARNESS__SANDBOX__MODE;
  if (configured === undefined || configured.length === 0) return "read-only";
  if (
    configured === "read-only" ||
    configured === "workspace-write" ||
    configured === "danger-full-access"
  ) {
    return configured;
  }
  throw new HarnessError(
    `Unknown sandbox mode "${configured}"; expected read-only, workspace-write or danger-full-access`,
    "ConfigurationError",
    400
  );
}

function workspaceRootsFromEnv(): string[] {
  const direct = process.env.HARNESS__WORKSPACES__ROOTS;
  if (direct !== undefined && direct.trim().length > 0) {
    return envStringArray(direct);
  }
  const indexed: string[] = [];
  for (let index = 0; ; index += 1) {
    const value = process.env[`HARNESS__WORKSPACES__ROOTS__${index}`];
    if (value === undefined) break;
    indexed.push(value);
  }
  return indexed;
}

/**
 * @description Read one bounded-index boot setting from the environment
 * @summary `HARNESS__WORKSPACES__INDEX_CONCURRENCY` and
 * `HARNESS__WORKSPACES__INDEX_LIMIT` must each be a positive integer. An unset
 * or empty variable leaves the registry default in place; any other value makes
 * boot fail with a `ConfigurationError` (400) instead of silently clamping.
 * @param {string} name - the environment variable name.
 * @return {number | undefined} the parsed value, or `undefined` when unset.
 * @function workspaceIndexSetting
 * @category Plugins
 */
function workspaceIndexSetting(name: string): number | undefined {
  const raw = process.env[name];
  if (raw === undefined || raw.trim().length === 0) return undefined;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < 1) {
    throw new HarnessError(
      `Invalid ${name} "${raw}"; expected a positive integer`,
      "ConfigurationError",
      400
    );
  }
  return value;
}

function resolveWorkspaceAllowedRoots(workspaceRoot: string): string[] {
  const configured = workspaceRootsFromEnv();
  const roots =
    configured.length > 0 ? configured : [workspaceRoot, homedir(), tmpdir()];
  const resolved: string[] = [];
  for (const root of roots) {
    if (typeof root !== "string" || root.trim().length === 0) continue;
    const expanded = expandHomePath(root.trim());
    const absolute = isAbsolute(expanded) ? expanded : resolve(expanded);
    if (!resolved.includes(absolute)) resolved.push(absolute);
  }
  return resolved;
}

const DEFAULT_TOOL_DEADLINE_MS = 120_000;

function parseToolDeadlineValue(
  raw: string | undefined,
  name: string
): number | undefined {
  if (raw === undefined || raw.trim().length === 0) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "off" ||
    normalized === "false" ||
    normalized === "disabled" ||
    normalized === "0"
  ) {
    return 0;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) {
    throw new HarnessError(
      `Invalid ${name} "${raw}"; expected non-negative milliseconds or "off"`,
      "ConfigurationError",
      400
    );
  }
  return value;
}

function parseToolDeadlineMap(
  raw: string | undefined,
  name: string
): Record<string, number> {
  if (raw === undefined || raw.trim().length === 0) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HarnessError(
      `Invalid ${name}: expected a JSON object of tool name to milliseconds`,
      "ConfigurationError",
      400
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HarnessError(
      `Invalid ${name}: expected a JSON object of tool name to milliseconds`,
      "ConfigurationError",
      400
    );
  }
  const map: Record<string, number> = {};
  for (const [toolName, value] of Object.entries(
    parsed as Record<string, unknown>
  )) {
    const milliseconds =
      typeof value === "number" ? value : Number(String(value));
    if (!Number.isFinite(milliseconds) || milliseconds < 0) {
      throw new HarnessError(
        `Invalid ${name} entry "${toolName}": expected non-negative milliseconds`,
        "ConfigurationError",
        400
      );
    }
    map[toolName] = milliseconds;
  }
  return map;
}

function resolveToolDeadlinePolicy(): ToolDeadlinePolicy {
  const configuredDefault = parseToolDeadlineValue(
    process.env.HARNESS__TOOL__DEADLINE_MS,
    "HARNESS__TOOL__DEADLINE_MS"
  );
  const configuredMax = parseToolDeadlineValue(
    process.env.HARNESS__TOOL__DEADLINE__MAX_MS,
    "HARNESS__TOOL__DEADLINE__MAX_MS"
  );
  const toolTimeouts = parseToolDeadlineMap(
    process.env.HARNESS__TOOL__DEADLINE__TOOLS,
    "HARNESS__TOOL__DEADLINE__TOOLS"
  );
  const defaultTimeoutMs =
    configuredDefault === undefined
      ? DEFAULT_TOOL_DEADLINE_MS
      : configuredDefault;
  return {
    ...(configuredMax !== undefined && configuredMax > 0
      ? { maxTimeoutMs: configuredMax }
      : {}),
    resolve: ({ tool }) => {
      if (Object.prototype.hasOwnProperty.call(toolTimeouts, tool.name)) {
        return toolTimeouts[tool.name];
      }
      const declared = (tool as { timeoutMs?: number }).timeoutMs;
      if (typeof declared === "number") return declared;
      return defaultTimeoutMs;
    },
  };
}

/**
 * @description Base harness bundle
 * @summary Registers the built-in tool set, the filesystem skills provider and
 * `skill` tool, the skill-catalog republisher, the plugin management and runtime
 * inspection tools, the prompt tool-schema provider, the workspace/guard/source
 * prompt sections, and the agent-loop step limit. Creator skills are contributed
 * by the separate creator plugin packages, so the harness core bundles none.
 * Everything is a reversible effect so a profile can be composed and unwound.
 * @const baseBundle
 * @category Plugins
 */
export const baseBundle: HarnessBundle = {
  name: "base",
  async register(ctx: BundleContext): Promise<void> {
    const settings = HarnessToolsEnvironment.harness;
    const workspaceRoot = workspaceRootOf(ctx);
    const configuredAttachmentRoot = process.env.HARNESS__ATTACHMENTS__ROOT;
    const attachmentOverride =
      configuredAttachmentRoot && configuredAttachmentRoot.trim().length > 0
        ? resolve(configuredAttachmentRoot)
        : undefined;
    const attachmentBlobRoot =
      attachmentOverride ?? join(workspaceRoot, ".harness", "attachments");
    const guardMode: ToolGuardMode = resolveToolGuardMode();
    const tools: ToolRegistry = ctx.tools;
    let attachments: AttachmentService | undefined;

    ctx.effect(
      Service.get<TurnTrackingService>("harness-turn-tracking").attach(ctx.bus)
    );
    ctx.effect(registerCheckpointEventType());
    ctx.effect(registerWorkingDirectoryEventTypes());
    ctx.effect(registerSessionTitleEventType());
    const checkpoints = new SessionCheckpointService({
      sessions: ctx.sessions,
      bus: ctx.bus,
    });
    ctx.effect(checkpoints.attach(ctx.context));

    const sessionTitles = new SessionTitleService();
    ctx.effect(
      sessionTitles.initialize({ sessions: ctx.sessions }, {}, ctx.context)
    );
    const sessionQuery = new SessionQueryService();
    ctx.effect(
      sessionQuery.initialize(
        { sessions: ctx.sessions, bus: ctx.bus },
        {},
        ctx.context
      )
    );

    const observationPolicy = new ObservationPolicy({
      workspaceRoot,
    });
    ctx.effect(
      ctx.bus.register(
        TOOL_PRE_EXECUTE_EVENT,
        "bail",
        observationPolicy.guard,
        ctx.context
      )
    );
    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        observationPolicy.capture,
        ctx.context
      )
    );

    const toolDeadlineHooks = createToolDeadlineHooks(
      resolveToolDeadlinePolicy()
    );
    ctx.effect(
      ctx.bus.register(
        TOOL_PRE_EXECUTE_EVENT,
        "bail",
        toolDeadlineHooks.preExecute,
        ctx.context
      )
    );
    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        toolDeadlineHooks.postExecute,
        ctx.context
      )
    );

    tools.configure(
      {
        guardMode,
        workspaceRoot,
        maxConcurrent: settings.tools.maxConcurrent,
      },
      ctx.context
    );

    const sandbox = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    // The home must exist before the policy protects it: bwrap's --ro-bind-try
    // silently skips a missing folder, so a confined command inside the workspace
    // could create it and plant the patch file there.
    const harnessHome = resolveHarnessHome();
    // An uncreatable home inside any registered workspace root must stop the boot: a
    // confined command would otherwise create it and plant the patch file there. The
    // spelling and the real paths of both sides decide it; a folder the home cannot
    // read is judged by its nearest resolvable parent, and a loop of links still stops
    // the boot.
    const registeredRoots = [
      workspaceRoot,
      ...workspaceRootsFromEnv().map((root) => {
        const expanded = expandHomePath(root.trim());
        return isAbsolute(expanded) ? expanded : resolve(expanded);
      }),
    ];
    const realHome = await realTargetNearest(harnessHome);
    const insideWorkspace = (
      await Promise.all(
        registeredRoots.map(
          async (root) =>
            isPathInside(root, harnessHome) ||
            isPathInside(await realTarget(root), realHome)
        )
      )
    ).some(Boolean);
    try {
      await mkdir(harnessHome, { recursive: true, mode: 0o700 });
    } catch (error) {
      if (insideWorkspace) throw error;
      log.warn("Could not create the harness home; continuing without it", {
        home: harnessHome,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    // The data of the server holds the modes and the session log, and its home the
    // vault key, the plugins and the patch file: no confined tool or command writes
    // them. A CLI with full access writes the home. The RAM adapter has no folder.
    const dataRoot = (
      Adapter.get(ctx.sessions.adapterAlias as string) as
        | { rootDir?: string }
        | undefined
    )?.rootDir;
    sandbox.configure(
      {
        defaultMode: resolveSandboxMode(),
        workspaceRoot,
        protectedRoots: [
          harnessHome,
          harnessHomeConfigDir(),
          ...(isPathInside(workspaceRoot, attachmentBlobRoot)
            ? [attachmentBlobRoot]
            : []),
        ],
        ...(dataRoot ? { persistenceRoot: resolve(dataRoot) } : {}),
      },
      ctx.context
    );
    ctx.effect(registerSandboxPolicyEventType());
    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        sandbox.createPolicyRecordingListener(),
        ctx.context
      )
    );
    ctx.effect(() => sandbox.dispose());

    const { ProcessManager } = await import("@decaf-ts/integrations");
    const processes = new ProcessManager();
    const subprocess = new SubprocessService({
      runner: processes,
      timeoutMs: 600_000,
      maxOutputBytes: 2 * 1024 * 1024,
      sandbox,
    });
    const checksSubprocess = new SubprocessService({
      runner: processes,
      timeoutMs: 7_200_000,
      maxOutputBytes: 2 * 1024 * 1024,
      sandbox,
    });
    const taskChecks = Service.get<TaskChecksService>("harness-task-checks");
    ctx.effect(taskChecks.useSubprocess(checksSubprocess));
    const workflows = Service.get<WorkflowService>("harness-workflows");
    ctx.effect(workflows.useSubprocess(checksSubprocess));
    if (ctx.services) {
      ctx.effect(
        ctx.services.provide("harness-subprocess", subprocess, {
          description:
            "Runs sandboxed subprocesses for plugins on behalf of tools and hooks.",
        })
      );
      ctx.effect(
        ctx.services.provide(
          "harness-redaction",
          {
            scrub(text: string): string {
              return scrubSensitivePatterns(text);
            },
          },
          {
            description:
              "Scrubs credential patterns from plugin-supplied text before it is logged or persisted.",
          }
        )
      );
    }
    ctx.effect(() => processes.dispose());

    ctx.effect(
      registerBuiltinTools(
        tools,
        { webFetch: false, attachmentsRoot: attachmentBlobRoot },
        ctx.context
      )
    );

    const secrets = sessionSecrets();
    ctx.effect(() => secrets.forget());
    ctx.effect(
      ctx.bus.register(
        WORKSPACE_SESSION_ARCHIVED_CHANNEL,
        "parallel",
        (payload: { sessionId?: unknown }) => {
          if (typeof payload?.sessionId === "string") {
            secrets.forget(payload.sessionId);
            void attachments?.removeSessionView(payload.sessionId).catch(() => undefined);
          }
        },
        ctx.context
      )
    );

    const jobs = Service.get<HarnessJobService>("harness-jobs");
    const jobToolsConfig = {
      workspaceRoot,
      allowedCommands: settings.tools.shell.allowedCommands,
    };
    // A running job keeps the process alive: end them when the server closes.
    ctx.effect(() => jobs.dispose());
    ctx.effect(registerJobArchiveAdmission(ctx.bus, jobs));
    ctx.effect(
      tools.register(new JobCreateTool(jobs, jobToolsConfig), ctx.context)
    );
    ctx.effect(tools.register(new JobListTool(jobs), ctx.context));
    ctx.effect(tools.register(new JobOutputTool(jobs), ctx.context));
    ctx.effect(tools.register(new JobKillTool(jobs), ctx.context));

    const pty = Service.get<HarnessPtyService>("harness-pty");
    const shell = Service.get<ShellService>("harness-shell");
    ctx.effect(
      tools.register(new PtyTool(pty, { workspaceRoot }), ctx.context)
    );
    ctx.effect(
      tools.register(
        new PersistentBashTool(pty, { workspaceRoot }, shell),
        ctx.context
      )
    );
    ctx.effect(() => pty.dispose());
    ctx.effect(() => shell.dispose());
    const workspaceRootUsable = await isUsableWorkspaceRoot(workspaceRoot);
    const fsLimits = settings.tools.fs;
    const fsToolConfig = {
      workspaceRoot,
      maxReadBytes: fsLimits.maxReadBytes,
      maxWriteBytes: fsLimits.maxWriteBytes,
      attachmentsRoot: attachmentBlobRoot,
    };
    ctx.effect(tools.register(new FsListTool(fsToolConfig), ctx.context));
    ctx.effect(tools.register(new FsMetaTool(fsToolConfig), ctx.context));
    ctx.effect(tools.register(new FsEditTool(fsToolConfig), ctx.context));
    ctx.effect(tools.register(new StrReplaceTool(fsToolConfig), ctx.context));
    ctx.effect(
      tools.register(
        new PatchTool({
          workspaceRoot,
          maxBytes: fsLimits.maxWriteBytes,
          observationPolicy,
          attachmentsRoot: attachmentBlobRoot,
        }),
        ctx.context
      )
    );
    ctx.effect(
      tools.register(
        new GlobTool({ workspaceRoot, attachmentsRoot: attachmentBlobRoot }),
        ctx.context
      )
    );
    ctx.effect(
      tools.register(
        new GrepTool({ workspaceRoot, attachmentsRoot: attachmentBlobRoot }),
        ctx.context
      )
    );
    ctx.effect(tools.register(new SkillTool(ctx.skills), ctx.context));

    const spillStore = new SpillStore();
    ctx.effect(
      spillStore.initialize(
        {},
        { root: join(workspaceRoot, ".harness", "spill") },
        ctx.context
      )
    );
    ctx.effect(tools.register(new SpillTool(spillStore), ctx.context));

    if (ctx.plugins) {
      ctx.effect(registerHarnessPluginsTool(tools, ctx.plugins, ctx.context));
    }
    ctx.effect(
      registerHarnessInspectTool(
        tools,
        {
          registry: ctx.registry,
          bus: ctx.bus,
          tools,
          skills: ctx.skills,
          prompts: ctx.prompts,
          plugins: ctx.plugins,
          pluginWatcher: ctx.pluginWatcher,
          pluginHttp: ctx.pluginHttp,
          contributions: ctx.contributions,
          commands: ctx.commands,
        },
        ctx.context
      )
    );

    ctx.effect(
      ctx.prompts.tools(() => {
        const definitions = tools.list(ctx.context);
        return {
          schemas: definitions.map((definition) => ({
            name: definition.name,
            description: definition.description,
            parameters: definition.parameters,
          })),
          knownNames: definitions.map((definition) => definition.name),
          aliases: Object.fromEntries(
            definitions.flatMap((definition) =>
              (definition.aliases ?? []).map((alias) => [alias, definition.name])
            )
          ),
        };
      }, ctx.context)
    );

    const provider = new SkillFsProvider({
      workspaceRoot,
      watch: true,
      extraProjectRoots: () => workFolderSkillRoots(workspaceRoot),
    });
    ctx.effect(ctx.skills.registerProvider(provider, ctx.context));
    ctx.effect(
      ctx.bus.register(
        WORKSPACE_SETTINGS_CHANNEL,
        "emit",
        () => provider.refreshRoots(),
        ctx.context
      )
    );

    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        (payload: ToolPostExecutionContext) => {
          if (payload.result?.isError) return;
          if (
            payload.tool?.name !== "fs_write" &&
            payload.tool?.name !== "fs_edit"
          ) {
            return;
          }
          const requested = payload.call?.args?.path;
          if (typeof requested !== "string") return;
          provider.observeMutation(resolve(workspaceRoot, requested));
        },
        ctx.context
      )
    );

    if (ctx.skillCatalog) {
      ctx.effect(ctx.skillCatalog.initialize(ctx.context));
    }

    const skillInvocation = new SkillInvocationService();
    const isHostCommand = hostCommandMatcher(ctx);
    ctx.effect(
      skillInvocation.initialize(
        {
          bus: ctx.bus,
          sessions: ctx.sessions,
          skills: ctx.skills,
          ...(isHostCommand ? { isHostCommand } : {}),
        },
        ctx.context
      )
    );

    const sourceRoot = resolveHarnessSourceRoot();
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:guard",
          order: -900,
          text: `Tool guard mode: ${guardMode}`,
        },
        ctx.context
      )
    );
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:source",
          order: -940,
          interpolate: false,
          text: `Harness source checkout: ${sourceRoot}
Use this checkout when a task concerns the harness itself: its services, tools, prompt sections, plugins, or UI. Read it to understand behavior; obtain approval before changing it and keep upstream reference trees untouched.`,
        },
        ctx.context
      )
    );

    const tokenMeter = new TokenMeterService();
    ctx.effect(
      tokenMeter.initialize(
        { bus: ctx.bus, sessions: ctx.sessions },
        ctx.context
      )
    );

    ctx.effect(registerCompactionEventType());
    ctx.effect(registerCompactRequestEventType());
    const compaction = new BasicCompactionService();
    ctx.effect(
      compaction.initialize(
        { sessions: ctx.sessions, meter: tokenMeter },
        {},
        ctx.context
      )
    );
    ctx.effect(
      tools.register(new CompactTool(compaction, ctx.sessions), ctx.context)
    );

    const spillPolicy = new SpillPolicy();
    ctx.effect(
      spillPolicy.initialize(
        { bus: ctx.bus, store: spillStore },
        {},
        ctx.context
      )
    );
    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        (payload: ToolPostExecutionContext) =>
          spillPolicy.spillOnPostExecute(payload),
        ctx.context
      )
    );

    const pruner = new ToolResultPruner();
    ctx.effect(
      pruner.initialize(
        {
          bus: ctx.bus,
          trigger: async (sessionId: string) =>
            (await compaction.evaluate(sessionId, ctx.context)).shouldCompact,
        },
        {},
        ctx.context
      )
    );
    ctx.effect(
      ctx.bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        createToolResultPrunerListener(pruner),
        ctx.context
      )
    );

    const archivedSession = async (sessionId: string): Promise<boolean> => {
      try {
        const registry = Service.get<WorkspaceRegistry>(
          "harness-workspace-registry"
        );
        return await registry.isSessionArchived(sessionId);
      } catch {
        return false;
      }
    };

    const subagents = new SubagentService();
    ctx.effect(subagents.initialize({}, ctx.context));
    const agentCalls = new AgentCallService();
    ctx.effect(
      await agentCalls.initialize(
        {
          bus: ctx.bus,
          sessions: ctx.sessions,
        },
        ctx.context
      )
    );
    ctx.effect(registerSubagentArchiveAdmission(ctx.bus, subagents));
    ctx.effect(
      registerSessionArchiveAdmission(ctx.bus, ctx.sessions, {
        isArchived: archivedSession,
      })
    );
    const projects = optionalService<Pick<ProjectService, "stopped">>(
      "harness-projects"
    );
    if (projects) {
      ctx.effect(
        registerProjectAdmission(
          ctx.bus,
          { projects, sessions: ctx.sessions },
          ctx.context
        )
      );
    }
    const agentProfiles = optionalService<
      Pick<AgentProfileService, "getStored">
    >("harness-agent-profiles");
    if (agentProfiles) {
      ctx.effect(
        registerAgentPauseAdmission(
          ctx.bus,
          { profiles: agentProfiles, sessions: ctx.sessions },
          ctx.context
        )
      );
    }
    ctx.effect(
      registerSubagentTools(
        tools,
        {
          subagents,
          agents: ctx.agents,
          agentCalls,
          consults: () => {
            try {
              return Service.get<TaskFlowService>("harness-task-flow");
            } catch {
              return undefined;
            }
          },
        },
        ctx.context
      )
    );

    const teamTaskService = new TeamTaskService();
    await teamTaskService.initialize(
      { alias: ctx.sessions.adapterAlias },
      ctx.context
    );
    const teamRunner = new TeamRunner(teamTaskService);
    ctx.effect(
      registerTeamTools(
        tools,
        { teams: teamTaskService, runner: teamRunner, subagents },
        ctx.context
      )
    );
    ctx.effect(() => teamTaskService.dispose());
    ctx.effect(
      registerTaskTools(
        tools,
        {
          flow: () => Service.get<TaskFlowService>("harness-task-flow"),
          tasks: () => Service.get<TaskService>("harness-tasks"),
          sessions: ctx.sessions,
        },
        ctx.context
      )
    );
    ctx.effect(
      registerTeamTurn(
        ctx.bus,
        {
          sessions: ctx.sessions,
          flow: () => Service.get<TaskFlowService>("harness-task-flow"),
          hierarchies: () =>
            Service.get<AgentHierarchyService>("harness-agent-hierarchies"),
          profiles: () =>
            Service.get<AgentProfileService>("harness-agent-profiles"),
          tools,
        },
        ctx.context
      )
    );

    const interactions = Service.get<InteractionService>(
      "harness-interactions"
    );
    const permissionPresets = Service.get<PermissionPresetService>(
      "harness-permissions"
    );
    ctx.effect(registerInteractionEventTypes());
    // Questions and approvals share the adapter of the session log, so a reload
    // still finds a pending interaction.
    await interactions.initialize(
      { alias: ctx.sessions.adapterAlias },
      ctx.context
    );
    ctx.effect(() => interactions.dispose());
    // One default for the sandbox and the presets; selections are stored by the
    // adapter of the session log.
    await permissionPresets.initialize(
      {
        alias: ctx.sessions.adapterAlias,
        defaultPreset: resolveSandboxMode(),
      }
    );
    tools.configure(
      {
        approvalPolicy: async (payload) => {
          const verdict = await permissionPresets.authorize(payload);
          let flow: TaskFlowService | undefined;
          try {
            flow = Service.get<TaskFlowService>("harness-task-flow");
          } catch {
            flow = undefined;
          }
          return flow && (await flow.readsOnly(payload.sessionId))
            ? reviewVerdict(payload.tool.name, payload.call.args)
            : verdict;
        },
      },
      ctx.context
    );
    ctx.effect(() =>
      tools.configure({ approvalPolicy: undefined }, ctx.context)
    );
    ctx.effect(
      tools.register(new PermissionPresetTool(permissionPresets), ctx.context)
    );
    ctx.effect(
      tools.register(
        new AskUserQuestionTool(interactions),
        ctx.context
      )
    );
    // The rules of the agents plugin: the built-in question rule is one of them, so its fixed
    // section is gone and one place (the core rule owner) resolves every rule text.
    ctx.effect(
      ctx.prompts.section(
        {
          name: AGENT_RULES_SECTION_NAME,
          order: AGENT_RULES_SECTION_ORDER,
          text: agentRulesSectionText,
        },
        ctx.context
      )
    );

    const planMode = Service.get<PlanModeService>("harness-plan-mode");
    ctx.effect(
      planMode.initialize(
        { sessions: ctx.sessions, prompts: ctx.prompts, bus: ctx.bus },
        {},
        ctx.context
      )
    );
    ctx.effect(
      registerPlanModeTools(tools, { planMode, interactions }, ctx.context)
    );

    const goals = Service.get<GoalService>("harness-goals");
    ctx.effect(
      goals.initialize(
        { sessions: ctx.sessions, bus: ctx.bus, agents: ctx.agents },
        {},
        ctx.context
      )
    );
    ctx.effect(registerGoalTools(tools, { goals }, ctx.context));

    const goalDriver = Service.get<GoalRoundDriverService>(
      "harness-goal-round-driver"
    );
    ctx.effect(
      goalDriver.initialize(
        {
          goals,
          agents: ctx.agents,
          sessions: ctx.sessions,
          bus: ctx.bus,
          isArchived: archivedSession,
          waitsForAgents: async (sessionId: string) => {
            try {
              const flow = Service.get<TaskFlowService>("harness-task-flow");
              return typeof flow?.waitsForAgents === "function"
                ? await flow.waitsForAgents(sessionId)
                : false;
            } catch {
              return false;
            }
          },
        },
        ctx.context
      )
    );

    const presets = Service.get<PresetRegistry>("harness-presets");
    ctx.effect(
      presets.initialize(
        { presets: [...CORE_PRESETS], default: STANDARD_PRESET_ID },
        ctx.context
      )
    );

    const schedules = new ScheduleService();
    ctx.effect(
      schedules.initialize(
        {
          sessions: ctx.sessions,
          agents: ctx.agents,
          isArchived: archivedSession,
          widerThan: async (target, creator) =>
            permissionPresets.widens(
              creator,
              (await permissionPresets.effective(target)).preset
            ),
        },
        // the booted adapter and its persistence root, so schedules survive a restart
        { autoStart: true, alias: ctx.sessions.adapterAlias },
        ctx.context
      )
    );
    ctx.effect(registerScheduleTools(tools, { schedules }, ctx.context));
    ctx.effect(registerScheduleArchiveAdmission(ctx.bus, schedules));

    const workspaces = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    const indexConcurrency = workspaceIndexSetting(
      "HARNESS__WORKSPACES__INDEX_CONCURRENCY"
    );
    const indexLimit = workspaceIndexSetting(
      "HARNESS__WORKSPACES__INDEX_LIMIT"
    );
    ctx.effect(
      await workspaces.initialize(
        { bus: ctx.bus, sessions: ctx.sessions },
        {
          alias: ctx.sessions.adapterAlias,
          allowedRoots: resolveWorkspaceAllowedRoots(workspaceRoot),
          ...(indexConcurrency === undefined ? {} : { indexConcurrency }),
          ...(indexLimit === undefined ? {} : { indexLimit }),
        },
        ctx.context
      )
    );
    await Service.get<SessionDeletionService>(
      "harness-session-deletion"
    ).finishCutDeletions(ctx.context);

    const workspaceFiles = Service.get<WorkspaceFiles>(
      "harness-workspace-files"
    );
    ctx.effect(
      workspaceFiles.initialize(
        workspaces,
        { maxReadBytes: fsLimits.maxReadBytes },
        ctx.context
      )
    );

    if (attachmentOverride !== undefined || workspaceRootUsable) {
      attachments = new AttachmentService();
      ctx.effect(
        await attachments.initialize(
          {},
          {
            alias: ctx.sessions.adapterAlias,
            blobRoot: attachmentBlobRoot,
          },
          ctx.context
        )
      );
    } else {
      log.warn(
        `Attachment storage disabled: workspace root "${workspaceRoot}" is not a directory`
      );
    }

    if (workspaceRootUsable) {
      const deliverables = new DeliverableService();
      ctx.effect(
        await deliverables.initialize(
          {},
          {
            alias: ctx.sessions.adapterAlias,
            root: join(workspaceRoot, ".harness", "data"),
            workspaceRoot,
          },
          ctx.context
        )
      );
      ctx.effect(registerPresentTool(tools, { deliverables }, ctx.context));
    } else {
      log.warn(
        `Deliverable storage disabled: workspace root "${workspaceRoot}" is not a directory`
      );
    }

    const mcp = registerMcpBundle(tools, {
      onFailure: (failure) => {
        log.error(connectorFailureMessage(failure));
      },
    });
    ctx.effect(() => mcp.dispose());
    void mcp.ready.catch(() => undefined);

    const lsp = registerLspBundle(tools);
    ctx.effect(() => lsp.dispose());
    void lsp.ready.catch(() => undefined);

    const web = registerWebBundle(tools, {
      allowlist: settings.tools.webFetch.allowlist,
      timeoutMs: settings.tools.webFetch.timeoutMs,
      maxBytes: settings.tools.webFetch.maxBytes,
    });
    ctx.effect(() => web.dispose());
    void web.ready.catch(() => undefined);

    ctx.agents.configure({ maxSteps: 8 }, ctx.context);

    const contextLoaders = await registerContextLoaders(ctx, {
      workspaceRoot,
      timeZone: process.env.TZ,
      folderOf: async (session) => {
        const workspaceId = session.workspaceId?.trim();
        if (workspaceId) return await workspaces.requireRoot(workspaceId);
        return undefined;
      },
    });

    const sessionInfo = Service.get<SessionInfoService>("harness-session-info");
    ctx.effect(
      sessionInfo.initialize(
        {
          connectors: () => mcp.connectors(),
          instructions: {
            load: contextLoaders.instructions,
            homeDir: homedir(),
          },
          subagents,
          jobs,
          sessions: ctx.sessions,
          tasks: optionalService<TaskService>("harness-tasks"),
          flow: optionalService<TaskFlowService>("harness-task-flow"),
        },
        ctx.context
      )
    );
  },
};
