import "reflect-metadata";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  isRemoteEntryRequest,
  isSignedIn,
  remoteAccessOf,
  remoteVisitorOf,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { ApprovalAccessService } from "./auth/approval-access";
import type { NestExpressApplication } from "@nestjs/platform-express";
import "../core/events/EventBus";
import "../core/registry/HarnessRegistry";
import "../core/updates/UpdateSourceService";
import type { UpdateSourceService } from "../core/updates/UpdateSourceService";
import { SessionTaskSource } from "../core/info/SessionTaskSource";
import type { HarnessJobService } from "../core/tools/builtin/job.service";
import type { SubagentService } from "../core/subagent/SubagentService";
import "../core/session/SessionLogService";
import "../core/session/SessionAutoArchiveService";
import type { SessionAutoArchiveService } from "../core/session/SessionAutoArchiveService";
import { asFsStore } from "../core/persistence/fsStore";
import "../core/session/graphInvolvement";
import "../core/interaction/InteractionService";
import type { InteractionService } from "../core/interaction/InteractionService";
import type { PermissionPresetService } from "../core/interaction/PermissionPresetService";
import "../core/interaction/PermissionPresetService";
import "../core/prompt/SystemPromptService";
import "../core/skills/SkillRegistryService";
import "../core/skills/SkillFsProvider";
import "../core/skills/SkillCatalogPublisher";
import "../core/agent/AgentLoopService";
import "../core/llm/LlmSelector";
import { LlmCallGate } from "../core/llm/LlmCallGate";
import "../core/llm/MockLlmService";
import "../core/tools/ToolRegistry";
import "../core/tools/ApprovalBrokerService";
import "../core/tools/builtin/index";
import "../core/ai/routing/LlmRoutingService";
import "../core/board/BoardService";
import "../core/board/BoardColumnService";
import type { BoardColumnService } from "../core/board/BoardColumnService";
import "../core/board/BoardSourceRegistry";
import "../core/board/BoardSyncService";
import type { BoardSyncService } from "../core/board/BoardSyncService";
import "../core/cost/CostService";
import "../core/eval/EvalService";
import "../core/project/ProjectService";
import type { ProjectService } from "../core/project/ProjectService";
import "../core/account/AccountService";
import {
  assertSessionDaysConfiguration,
  type AccountService,
} from "../core/account/AccountService";
import {
  accountExists,
  configureAccountDoor,
  createAccountGate,
  resolveRequestAccount,
} from "./auth/account-gate";
import "../core/changes/ChangeLogService";
import "../core/scoping/CredentialBindingService";
import "../core/scoping/IntegrationBindingService";
import "../core/scoping/EffectiveBindingResolver";
import "../core/scoping/ScopedCredentialResolver";
import "../core/credentials/secretStore";
import "../core/externals/ExternalInstallerService";
import type { ExternalInstallerService } from "../core/externals/ExternalInstallerService";
import "../core/gpu/GpuDriverService";
import type { GpuDriverService } from "../core/gpu/GpuDriverService";
import "../core/studio/AgentProfileService";
import "../core/hierarchy/AgentHierarchyService";
import "../core/agentic/AgenticRunService";
import "../core/task/TaskService";
import type { TaskService } from "../core/task/TaskService";
import "../core/task/TaskFlowService";
import type { TaskFlowService } from "../core/task/TaskFlowService";
import "../core/task/pull-request/PullRequestFollowService";
import type { PullRequestFollowService } from "../core/task/pull-request/PullRequestFollowService";
import { ScheduleService } from "../core/schedule/ScheduleService";
import type { WorkspaceRegistry } from "../core/workspace/WorkspaceRegistry";
import "../core/task/checks/TaskChecksService";
import { BudgetService } from "./services/BudgetService";
import { BudgetWatch } from "./services/BudgetWatch";
import { ProjectActionsService } from "./services/ProjectActionsService";
import { registerBudgetGate } from "./services/BudgetGate";
import { CostReportService } from "./services/CostReportService";
import type { TaskChecksService } from "../core/task/checks/TaskChecksService";
import type { AgentProfileService } from "../core/studio/AgentProfileService";
import type { AgentHierarchyService } from "../core/hierarchy/AgentHierarchyService";
import "../core/workflow/WorkflowService";
import "../core/workflow/WorkflowTriggerService";
import "../core/workspace/WorkspaceDirectoryPicker";
import "../core/workspace/WorkspaceFiles";
import "../core/workspace/WorkspaceRegistry";
import {
  basename,
  dirname,
  join,
  parse as parsePath,
  sep,
} from "node:path";
import { lstatSync, realpathSync } from "node:fs";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { commandEnvironment } from "../core/tools/childEnvironment";
import { isPathInside } from "../core/tools/FileSystemService";
import { resolve as resolvePath } from "node:path";
import { homedir } from "node:os";
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import type { INestApplication } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { NestFactory } from "@nestjs/core";
import {
  Repository,
  Service,
  type Adapter,
} from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../core/persistence/HarnessFilesystemAdapter";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  buildModelController,
  DecafCoreModule,
  getRouteGateEvaluator,
  setRouteGateEvaluator,
  type DecafModuleOptions,
} from "@decaf-ts/for-nest";
import type { ModelConstructor } from "@decaf-ts/decorator-validation";
import { Logging } from "@decaf-ts/logging";
import { AgentLoopService } from "../core/agent/AgentLoopService";
import { Context } from "@decaf-ts/core";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk";
import { EventBus } from "../core/events/EventBus";
import {
  BudgetReachedError,
  HarnessError,
  asHarnessError,
  describeError,
} from "../../shared/errors";
import { budgetReachedText } from "../core/task/budget";
import type { CostService } from "../core/cost/CostService";
import {
  normalizeSkillPreferences,
  type SkillPreferences,
} from "../../shared/settings";
import { LlmSelector } from "../core/llm/LlmSelector";
import * as llmCore from "../core/llm/public";
import { setDefaultLlmCredentialResolver } from "../core/credentials";
import {
  HarnessCredentialStore,
  HarnessSecretStore,
} from "../core/credentials/secretStore";
import { EffectiveBindingResolver } from "../core/scoping/EffectiveBindingResolver";
import {
  perRequestScopedCredentialResolver,
  scopedCredentialResolver,
} from "../core/scoping/ScopedCredentialResolver";
import { DEFAULT_ORGANIZATION_ID } from "../core/scoping/models";
import { SystemPromptService } from "../core/prompt/SystemPromptService";
import { HarnessRegistry } from "../core/registry/HarnessRegistry";
import {
  installInjectableServiceProxy,
  REPLACEABLE_SEAM_KEYS,
  REPLACEABLE_SEAM_SERVICE_KEYS,
  type ReplaceableSeamKey,
} from "../core/registry/ReplaceableService";
import {
  isServiceIsolated,
  PluginServiceScope,
  serviceIsolationError,
  type ServiceScope,
} from "../plugins/scope";
import {
  SessionLogService,
  type SessionLogAdapterKind,
} from "../core/session/SessionLogService";
import { SkillRegistryService } from "../core/skills/SkillRegistryService";
import { SkillCatalogPublisher } from "../core/skills/SkillCatalogPublisher";
import { ToolRegistry } from "../core/tools/ToolRegistry";
import {
  PLUGIN_STOP_BUDGET_MS,
  PluginLoaderService,
  registerAdapterModel,
} from "../plugins/PluginLoaderService";
import { PluginWatcherService } from "../plugins/PluginWatcherService";
import {
  PluginHttpRegistry,
  isFilesPreviewRequest,
  isGitPreviewRequest,
  isWebhookIngressRequest,
  type PluginHttpAuth,
} from "../plugins/PluginHttpRegistry";
import {
  ContributionRegistry,
  PLUGIN_CATALOG_CHANNEL,
  type ContributionCatalogChange,
} from "../plugins/contributions/ContributionRegistry";
import {
  BUILTIN_PROFILES,
  includesWebSurface,
  resolveBundle,
  resolveProfile,
} from "../plugins/builtin/index";
import type {
  BundleContext,
  BundleServices,
  EffectDisposer,
  HarnessBundle,
  HarnessProfile,
  InstalledPlugin,
} from "../plugins/types";
import {
  applyHarnessPatch,
  applyPatchPromptSections,
  patchSetPluginConfig,
  patchSetPluginEnabled,
  patchSetPluginUninstalled,
  readHarnessPatch,
  updateHarnessPatch,
  type HarnessPatch,
} from "./patch";
import { jsonEqual } from "../plugins/config";
import { resolveHostConfig } from "./host/config";
import { endDirectoryPickers } from "./host/DirectoryPickService";
import {
  AgentDefaultModelRegistry,
  type AgentDefaultModelConfig,
} from "../core/agent/agent-default-model";
import { SseBridgeService } from "./events/sse";
import { CLOSE_GRACE_MS, createStreamDrain } from "./shutdown";
import { UpdatesDoor } from "./updates/UpdatesDoor";
import "./remote/RemoteEntry";
import type { RemoteEntry } from "./remote/RemoteEntry";
import "./local/LocalPage";
import type { LocalPage } from "./local/LocalPage";
import { RemotePolicyGuard } from "./remote/policy";
import { runWithRemoteVisitor } from "../core/context/device-origin";
import {
  REMOTE_ACCESS_SERVICE_KEY,
  type RemoteAccessService,
} from "../core/context/remote-access";
import { listExpressRoutes, type ServerRoute } from "./remote/inventory";
import { UpdateSubscriptions } from "./updates/UpdateSubscriptions";
import { WebSocketUpdates } from "./updates/WebSocketUpdates";
import { AgenticRunSource, WorkflowRunSource } from "./updates/RunSources";
import { BoardSource } from "./updates/BoardSource";
import { AgentConversationSource } from "./updates/AgentConversationSource";
import { WorkspaceChecksSource } from "./updates/WorkspaceChecksSource";
import { ProjectSource } from "./updates/ProjectSource";
import { BudgetSource } from "./updates/BudgetSource";
import { WorkflowsSource } from "./updates/WorkflowsSource";
import { NoticeSource } from "./updates/NoticeSource";
import { SessionSource } from "./updates/SessionSource";
import type { AgenticRunService } from "../core/agentic/AgenticRunService";
import type { WorkflowService } from "../core/workflow/WorkflowService";
import { registerCardEvents } from "../core/workflow/cardEvents";
import { registerTicketEvents } from "../core/workflow/ticketEvents";
import type { WorkflowTriggerService } from "../core/workflow/WorkflowTriggerService";
import { sessionEventTypes } from "../../shared/session/models";
import { HarnessExceptionFilter } from "./exception-filter";
import {
  HARNESS_SERVER_MODELS,
  createHarnessServerModule,
  resolveHarnessControllerExposure,
} from "./module";
import { SettingsService } from "./services/SettingsService";
import { COMMAND_HOST_SERVICE, commandHost } from "./services/commandSource";
import {
  DEFAULT_ENABLED_PLUGINS,
  LOCKED_PLUGINS,
  currentPluginName,
  env,
  envStringArray,
  harnessHomePath,
  resolveEnabledPlugins,
  resolveHarnessHome,
  resolvePersistenceRoot,
  type HarnessPersistenceAdapter,
} from "../core/config";
import { claimHarnessHome } from "../core/home/lease";
import { configureHarnessHomeContext } from "../core/home/context";
import { configureHarnessHomeLocation, harnessHomeEnv } from "../core/home/locations";
import { resolveHarnessHomeAtStart } from "../core/home/start";
import type { HarnessHomeLease } from "../core/home/interfaces";

/**
 * @description Optional bootstrap overrides
 * @summary Environment values remain authoritative; these options are for
 * embedding and tests that need different ports, adapters, or plugin roots
 * without mutating the process environment.
 * @interface HarnessBootstrapOptions
 * @property {Array} [commandLine] - application arguments handed to the harness.
 * @category Server
 */
export interface HarnessBootstrapOptions {
  port?: number;
  host?: string;
  profile?: string;
  workspaceRoot?: string;
  persistence?: {
    adapter?: HarnessPersistenceAdapter;
    root?: string;
    alias?: string;
    watch?: boolean;
  };
  pluginRoots?: string[];
  /** Compiled-source roots whose children are built plugin packages. */
  pluginSourceRoots?: string[];
  /** Plugin loading strategy: `source`, `npm`, or `auto` (default). */
  pluginLoadingMode?: "source" | "npm" | "auto";
  pluginDirs?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  /** Opt-in plugin file watcher configuration. */
  plugins?: {
    /** Start the file watcher; defaults to false. */
    watch?: boolean;
    /** Per-plugin debounce window in milliseconds; defaults to 150. */
    debounceMs?: number;
  };
  patchPath?: string | false;
  /**
   * Delete the persistence root before boot, only when this option is
   * explicitly set; `HARNESS__RESET_DATA` alone never triggers a reset. The
   * target must resolve, through `realpath` (using the nearest existing
   * ancestor for a path that does not exist yet), inside a valid allowed root
   * derived from `HARNESS__HOME` or `<cwd>/.harness`. Allowed-root candidates
   * are validated symlink-free across their entire path and dropped when they
   * are `/`, home or an ancestor of home, cwd or an ancestor of cwd, or
   * shallow; the guard fails closed when no valid allowed root remains. `/`,
   * the home directory or an ancestor of it, the working directory or an
   * ancestor of it, shallow paths, and symlinked targets are refused; only real
   * resolved paths are compared, and the resolved path is what gets removed.
   * Ignored for the RAM adapter.
   */
  resetData?: boolean;
  controllerExposure?: Record<string, boolean | string[]>;
  // Application arguments handed to the harness. The launcher parses only its
  // own harness flags and every unrecognized argument is left untouched in the
  // result so the app owns its own flag family.
  commandLine?: readonly string[];
  /**
   * Explicit agent default model. Wins over the command line, environment, and
   * the patch overlay; an invalid provider/model fails boot.
   */
  agentDefaultModel?: AgentDefaultModelConfig;
  /**
   * `false` when the host never calls `listen()`, as a one-shot command or a
   * stdio protocol: nobody can answer a question, so it fails at once.
   */
  listens?: boolean;
  /**
   * Version of the harness given by the boot, for the plugin loader's manifest
   * compatibility check. The desktop server reads it from its pack; without it
   * the loader reads the package beside the code or the current folder.
   */
  harnessVersion?: string;
  /**
   * Open the local page of the desktop app (`LocalPage`): the server's own
   * listener stays private and the page listens on the first free port of
   * 17480 to 17489, serving the built client and forwarding `/api`.
   */
  localPage?: boolean;
  /**
   * Default location of the global folder owner. The desktop app gives its
   * own default folder and its own record place here; other hosts leave it
   * unset to use `~/.decaf-harness` and the OS config convention.
   */
  harnessHome?: {
    defaultHome?: string;
    configFile?: string;
  };
}

/**
 * @description Normalized boot configuration after precedence resolution
 * @summary Precedence is explicit `HarnessBootstrapOptions` > command line >
 * environment > built-in defaults. The patch overlay applies later for
 * settings and plugin toggles, and supplies an agent default model only when no
 * explicit or command-line selection exists.
 * @interface ResolvedHarnessBootConfig
 * @category Server
 */
export interface ResolvedHarnessBootConfig {
  profile: string;
  port: number;
  host: string;
  persistence: {
    adapter: HarnessPersistenceAdapter;
    root: string;
    alias: string;
    watch: boolean;
  };
  pluginRoots?: string[];
  pluginSourceRoots?: string[];
  pluginLoadingMode: "source" | "npm" | "auto";
  enabledPlugins: string[];
  disabledPlugins: string[];
  plugins: {
    watch: boolean;
    debounceMs: number;
  };
  patchPath?: string | false;
  /**
   * Whether the explicit reset option or flag deletes the persistence root
   * before boot; `HARNESS__RESET_DATA` alone never enables it. The destructive
   * delete uses the same symlink-free allow-root guard as the option: the
   * target and allowed-root candidates are resolved and validated before any
   * delete, the guard fails closed when no valid allowed root remains, and the
   * resolved path is removed.
   */
  resetData: boolean;
  agentDefaultModel?: AgentDefaultModelConfig;
  /** Arguments the harness did not recognize, handed to the application. */
  rest: string[];
  /** Harness version given by the boot for plugin manifest compatibility. */
  harnessVersion?: string;
  /** Whether the local page of the desktop app is opened on `listen()`. */
  localPage: boolean;
}

/**
 * @description Harness-owned command-line options
 * @summary Only these flags are consumed by the harness. Everything else is
 * passed through in `rest` so a future CLI or application can parse its own
 * arguments without colliding with harness boot.
 * @interface HarnessCommandLineOptions
 * @category Server
 */
export interface HarnessCommandLineOptions {
  profile?: string;
  port?: number;
  host?: string;
  patchPath?: string | false;
  pluginRoots?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  persistence?: {
    adapter?: HarnessPersistenceAdapter;
    root?: string;
  };
  workspaceRoot?: string;
  /**
   * Set only by the explicit `--reset-data`/`--clean-data` flag;
   * `HARNESS__RESET_DATA` alone does not trigger a reset. The reset target is
   * validated through `realpath` against symlink-free allowed-root candidates
   * derived from the resolved harness home and `<cwd>/.harness`; `/`, home or
   * an ancestor of home, cwd or an ancestor of cwd, shallow paths, and
   * symlinked targets are refused, and the guard fails closed when no valid
   * allowed root remains.
   */
  resetData?: boolean;
  agentDefaultModel?: {
    provider?: string;
    model?: string;
  };
}

/**
 * @description Result of parsing one harness command line
 * @interface HarnessCommandLineResult
 * @category Server
 */
export interface HarnessCommandLineResult {
  options: HarnessCommandLineOptions;
  rest: string[];
  help: boolean;
}

const HARNESS_FLAG_PREFIXES = ["--harness-", "--decaf-harness-"];
/** Longest `close()` waits for event handlers already running before stopping services. */
const EVENT_BUS_IDLE_WAIT_MS = 5_000;

function commandLineError(message: string): HarnessError {
  return new HarnessError(message, "ConfigurationError", 400);
}

function takeValue(
  args: readonly string[],
  index: number,
  flag: string
): { value: string; next: number } {
  const arg = args[index];
  const equals = arg.indexOf("=");
  if (equals >= 0) {
    const value = arg.slice(equals + 1).trim();
    if (!value) {
      throw commandLineError(`The ${flag} flag requires a value`);
    }
    return { value, next: index + 1 };
  }
  const value = args[index + 1];
  if (value === undefined || value.startsWith("-")) {
    throw commandLineError(`The ${flag} flag requires a value`);
  }
  return { value: value.trim(), next: index + 2 };
}

function assignList(target: string[], value: string): void {
  for (const entry of value.split(",")) {
    const name = entry.trim();
    if (name && !target.includes(name)) target.push(name);
  }
}

/**
 * @description Parse the harness-owned portion of a command line
 * @summary Recognizes the explicit harness flag family and returns every other
 * argument in `rest` unchanged. A malformed value or an unknown
 * `--harness-*` / `--decaf-harness-*` flag is a `ConfigurationError` rather
 * than being silently ignored.
 * @param {string[]} argv - the arguments to parse.
 * @return {HarnessCommandLineResult} parsed options, pass-through args, and help.
 * @function parseHarnessCommandLine
 * @category Server
 */
export function parseHarnessCommandLine(
  argv: readonly string[]
): HarnessCommandLineResult {
  const options: HarnessCommandLineOptions = {};
  const rest: string[] = [];
  let help = false;
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      help = true;
      index += 1;
      continue;
    }
    const flag = arg.split("=", 1)[0];
    switch (flag) {
      case "--profile": {
        const taken = takeValue(argv, index, flag);
        options.profile = taken.value;
        index = taken.next;
        break;
      }
      case "--port": {
        const taken = takeValue(argv, index, flag);
        const port = Number(taken.value);
        if (!Number.isInteger(port)) {
          throw commandLineError(
            `The --port flag expects an integer, received "${taken.value}"`
          );
        }
        options.port = port;
        index = taken.next;
        break;
      }
      case "--host": {
        const taken = takeValue(argv, index, flag);
        options.host = taken.value;
        index = taken.next;
        break;
      }
      case "--patch": {
        const taken = takeValue(argv, index, flag);
        options.patchPath = taken.value;
        index = taken.next;
        break;
      }
      case "--no-patch":
        options.patchPath = false;
        index += 1;
        break;
      case "--plugin-root": {
        const taken = takeValue(argv, index, flag);
        (options.pluginRoots ??= []).push(...taken.value.split(",").map((entry) => entry.trim()).filter(Boolean));
        index = taken.next;
        break;
      }
      case "--enable-plugin":
      case "--enable": {
        const taken = takeValue(argv, index, flag);
        assignList((options.enabledPlugins ??= []), taken.value);
        index = taken.next;
        break;
      }
      case "--disable-plugin":
      case "--disable": {
        const taken = takeValue(argv, index, flag);
        assignList((options.disabledPlugins ??= []), taken.value);
        index = taken.next;
        break;
      }
      case "--persistence-adapter": {
        const taken = takeValue(argv, index, flag);
        if (taken.value !== "fs" && taken.value !== "ram") {
          throw commandLineError(
            `The --persistence-adapter flag expects fs or ram, received "${taken.value}"`
          );
        }
        options.persistence = {
          ...options.persistence,
          adapter: taken.value,
        };
        index = taken.next;
        break;
      }
      case "--persistence-root": {
        const taken = takeValue(argv, index, flag);
        options.persistence = {
          ...options.persistence,
          root: taken.value,
        };
        index = taken.next;
        break;
      }
      case "--workspace-root": {
        const taken = takeValue(argv, index, flag);
        options.workspaceRoot = taken.value;
        index = taken.next;
        break;
      }
      case "--reset-data":
      case "--clean-data":
        options.resetData = true;
        index += 1;
        break;
      case "--agent-default-provider":
      case "--default-provider": {
        const taken = takeValue(argv, index, flag);
        options.agentDefaultModel = {
          ...options.agentDefaultModel,
          provider: taken.value,
        };
        index = taken.next;
        break;
      }
      case "--agent-default-model":
      case "--default-model": {
        const taken = takeValue(argv, index, flag);
        options.agentDefaultModel = {
          ...options.agentDefaultModel,
          model: taken.value,
        };
        index = taken.next;
        break;
      }
      default: {
        if (
          HARNESS_FLAG_PREFIXES.some((prefix) => arg.startsWith(prefix))
        ) {
          throw commandLineError(`Unknown harness flag "${arg}"`);
        }
        rest.push(arg);
        index += 1;
      }
    }
  }
  return { options, rest, help };
}

/**
 * @description The harness command-line help text
 * @return {string} usage text naming every recognized flag.
 * @function formatHarnessCommandLineHelp
 * @category Server
 */
export function formatHarnessCommandLineHelp(): string {
  return [
    "Usage: harness [options] [arguments...]",
    "",
    "Harness boot options:",
    "  --profile <name>               base | web",
    "  --port <number>                listening port",
    "  --host <host>                  listening host",
    "  --patch <path>                 patch overlay path",
    "  --no-patch                     disable the patch overlay",
    "  --plugin-root <dir>            add a plugin discovery root",
    "  --enable-plugin <name>         allowlist a plugin at boot",
    "  --disable-plugin <name>        disable a plugin at boot",
    "  --persistence-adapter <fs|ram> persistence adapter",
    "  --persistence-root <dir>       persistence root",
    "  --workspace-root <dir>         workspace root",
    "  --reset-data                   delete the persistence root before boot",
    "                                 (only this flag/option resets; the target",
    "                                 must resolve under the harness home or",
    "                                 <cwd>/.harness; symlinked targets and",
    "                                 symlinked ancestors escaping the allowed",
    "                                 roots are refused)",
    "  --agent-default-provider <id>  default model provider",
    "  --agent-default-model <id>     default model id",
    "  -h, --help                     show this help",
    "",
    "Unrecognized arguments are handed to the application unchanged.",
  ].join("\n");
}

/**
 * @description A booted harness server
 * @interface HarnessServer
 * @category Server
 */
export interface HarnessServer {
  app: INestApplication;
  adapter: Adapter<any, any, any, any>;
  sessions: SessionLogService;
  settings: SettingsService;
  loader: PluginLoaderService;
  pluginWatcher: PluginWatcherService;
  patchWatcher?: PluginWatcherService;
  pluginHttp: PluginHttpRegistry;
  contributions: ContributionRegistry;
  sse: SseBridgeService;
  profile: HarnessProfile;
  port: number;
  host: string;
  /** The normalized boot configuration used to start the server. */
  config: ResolvedHarnessBootConfig;
  /** Every route the running server matched, generated routes included. */
  routes(): ServerRoute[];
  /** Agent default-model registry, including patch-supplied overrides. */
  defaultModel: AgentDefaultModelRegistry;
  /**
   * Starts listening on the configured host and port, resolving with this server.
   * @returns {Promise<HarnessServer>} this server once it is listening.
   */
  listen(): Promise<HarnessServer>;
  /**
   * Stops the server: stops all active plugins and their always-registered
   * effects within one shared stop budget (`PLUGIN_STOP_BUDGET_MS`, below the
   * desktop server's 20 s limit), process-owning plugins first and concurrently
   * so a hung disposer never keeps another from ending; drains registered
   * bundle effects under the remaining budget, disposes the contribution
   * catalog, and closes the Nest application. Bundle unwind failures are
   * secret-redacted and logged without aborting the remaining unwinds.
   * @returns {Promise<void>} resolves once the server has closed.
   */
  close(): Promise<void>;
}

interface ParsedHostHeader {
  hostname: string;
  port?: string;
}

function parseHostHeader(raw: string): ParsedHostHeader | undefined {
  const value = raw.trim().toLowerCase();
  if (!value) return undefined;
  if (value.startsWith("[")) {
    const close = value.indexOf("]");
    if (close < 0) return undefined;
    const hostname = value.slice(1, close);
    const rest = value.slice(close + 1);
    if (!hostname) return undefined;
    if (rest === "") return { hostname };
    if (!rest.startsWith(":")) return undefined;
    const port = rest.slice(1);
    return port ? { hostname, port } : undefined;
  }
  const first = value.indexOf(":");
  if (first < 0) return { hostname: value };
  if (first !== value.lastIndexOf(":")) return { hostname: value };
  const hostname = value.slice(0, first);
  const port = value.slice(first + 1);
  if (!hostname || !port) return undefined;
  return { hostname, port };
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "0:0:0:0:0:0:0:1"
  );
}

function isWildcardBind(host: string): boolean {
  return host === "" || host === "0.0.0.0" || host === "::" || host === "[::]";
}

/**
 * @description Whether a socket address is a loopback address
 * @summary Accepts the IPv4 loopback range (`127.0.0.0/8`), the IPv6 loopback
 * (`::1`), and the IPv4-mapped loopback form (`::ffff:127.0.0.1`). Used by
 * {@link createHostGuard} so a `localhost` Host header is only trusted when the
 * request actually arrived over the loopback interface, not merely because the
 * header says so.
 * @param {string} [address] - the `remoteAddress` reported by the socket.
 * @return {boolean} true when the address is loopback.
 * @function isLoopbackAddress
 * @category Server
 */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.")
  );
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function forbidden(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 403,
    message,
    error: "Forbidden",
  });
  res.statusCode = 403;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function unsupportedMediaType(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 415,
    message,
    error: "Unsupported Media Type",
  });
  res.statusCode = 415;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function normalizeOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.username || url.password) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function bareHostname(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

function originAllowed(
  origin: string,
  hostHeader: string,
  configuredHost: string,
  allowConfigured: boolean,
  allowlist: ReadonlySet<string>
): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowlist.has(normalized)) return true;
  if (hostHeader.includes(",")) return false;
  const candidates = new Set<string>();
  for (const scheme of ["http", "https"]) {
    const candidate = normalizeOrigin(`${scheme}://${hostHeader}`);
    if (candidate) candidates.add(candidate);
  }
  if (!candidates.has(normalized)) return false;
  const hostname = bareHostname(new URL(normalized).hostname).toLowerCase();
  return (
    isLoopbackHostname(hostname) ||
    (allowConfigured && hostname === configuredHost)
  );
}

function isJsonContentType(value: string): boolean {
  const mediaType = value.split(";", 1)[0].trim().toLowerCase();
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

/**
 * @description Who may call the server, by the Host and the Origin of a request
 * @summary Two rules, asked by {@link createHostGuard} for the REST routes and by
 * `UpdatesDoor` for an upgrade, which passes by no middleware. A loopback `Host`
 * is accepted only from a loopback peer; any other must be the configured host
 * or the server's own address, on the port of the socket. An `Origin` must be
 * listed or be the server itself; a request without one is no browser page.
 * @param {string} configuredHost - the bound host.
 * @param {string[]} [corsOrigins] - normalized allowed origins.
 * @return {Object} the `host` and `origin` rules.
 * @function createSourceRules
 * @category Server
 */
export function createSourceRules(
  configuredHost: string,
  corsOrigins: readonly string[] = []
): {
  host: (req: IncomingMessage) => boolean;
  origin: (req: IncomingMessage) => boolean;
} {
  const configured = configuredHost.trim().toLowerCase();
  const allowConfigured = configured.length > 0 && !isWildcardBind(configured);
  const allowlist = new Set<string>();
  for (const entry of corsOrigins) {
    const normalized = normalizeOrigin(entry);
    if (normalized) allowlist.add(normalized);
  }
  return {
    host: (req) => {
      const raw = req.headers.host;
      const parsed = typeof raw === "string" ? parseHostHeader(raw) : undefined;
      if (!parsed) return false;
      const localPort = req.socket.localPort;
      const portMatches =
        parsed.port !== undefined
          ? Number(parsed.port) === localPort
          : localPort === 80;
      const localAddress = bareHostname(req.socket.localAddress ?? "").toLowerCase();
      const hostAllowed = isLoopbackHostname(parsed.hostname)
        ? isLoopbackAddress(req.socket.remoteAddress)
        : (allowConfigured && parsed.hostname === configured) ||
          (localAddress.length > 0 && parsed.hostname === localAddress);
      return portMatches && hostAllowed;
    },
    origin: (req) => {
      const origin = req.headers.origin;
      return (
        typeof origin !== "string" ||
        origin.length === 0 ||
        originAllowed(origin, req.headers.host ?? "", configured, allowConfigured, allowlist)
      );
    },
  };
}

/**
 * @description Host/Origin/content-type mediation for REST requests
 * @summary Rejects a request whose `Host` header does not match the port the
 * socket is listening on. A loopback `Host` (`localhost`, `127.0.0.1`, `::1`)
 * is accepted only when the peer address is itself loopback, which closes the
 * DNS-rebinding gap where a remote client sends `Host: localhost`. Otherwise
 * the hostname must equal the configured host or the server's own local
 * interface address, so a configured bind and a non-wildcard local address are
 * accepted. Mutating methods additionally require an allowlisted/loopback
 * `Origin` and an `application/json` content type.
 * @param {string} configuredHost - the bound host.
 * @param {string[]} [corsOrigins] - normalized allowed origins.
 * @return {function} the connect-style middleware.
 * @function createHostGuard
 * @category Server
 */
export function createHostGuard(
  configuredHost: string,
  corsOrigins: readonly string[] = []
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const allowed = createSourceRules(configuredHost, corsOrigins);
  return (req, res, next) => {
    // The remote entry already judged Host and Origin of what it forwards.
    const forwarded =
      remoteVisitorOf(req) !== undefined || isRemoteEntryRequest(req);
    if (!forwarded && !allowed.host(req)) {
      forbidden(res, "Forbidden Host header");
      return;
    }
    const method = (req.method ?? "").toUpperCase();
    if (WRITE_METHODS.has(method)) {
      if (!forwarded && !allowed.origin(req)) {
        forbidden(res, "Forbidden Origin header");
        return;
      }
      const contentType = req.headers["content-type"];
      if (typeof contentType === "string" && contentType.trim().length > 0) {
        if (!isJsonContentType(contentType) && !isRawBodyRequest(method, req.url, contentType)) {
          unsupportedMediaType(
            res,
            "Mutating requests require an application/json content type"
          );
          return;
        }
      }
    }
    next();
  };
}

/**
 * @description The routes of plugins that read a raw body
 * @summary `PUT /workspaces/<id>/files/content`,
 * `POST /workspaces/<id>/files/upload` and `POST /voice/transcriptions` with
 * `application/octet-stream`. The Host and Origin checks ran before; the plugin
 * reads the stream and enforces its own limit. The raw path is matched, without collapsing dot segments, so nothing
 * that routes elsewhere passes.
 */
function isRawBodyRequest(method: string, rawUrl: string | undefined, contentType: string): boolean {
  if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/octet-stream") {
    return false;
  }
  const path = (rawUrl ?? "").split("?", 1)[0];
  if (/^\/voice\/transcriptions\/?$/i.test(path)) return method === "POST";
  const route = /^\/workspaces\/[^/]+\/files\/(content|upload)\/?$/i.exec(path)?.[1].toLowerCase();
  return route !== undefined && method === (route === "upload" ? "POST" : "PUT");
}

/**
 * @description Whether a request is the chat attachment upload route
 * @summary Only `POST /attachments` gets the larger JSON body limit (20 MiB
 * file, about 27 MB base64 body); every other route keeps the 2 MB limit.
 * @param {IncomingMessage} req - the incoming request.
 * @return {boolean} true for `POST /attachments` (with optional trailing slash).
 * @function isAttachmentUploadRequest
 * @category Server
 */
function isAttachmentUploadRequest(req: IncomingMessage): boolean {
  if ((req.method ?? "").toUpperCase() !== "POST") return false;
  const path = (req.url ?? "").split("?", 1)[0];
  return /^\/attachments\/?$/i.test(path);
}

/**
 * @description Whether a request is the Prompt Studio project import route
 * @summary Only `POST /prompt-studio/projects/<id>/import` gets a larger JSON body limit: a
 * project file may hold up to 20 MiB and the route answers 413 above that itself. Every other
 * route keeps the 2 MB limit.
 * @param {IncomingMessage} req - the incoming request.
 * @return {boolean} true for the Prompt Studio project import route (with optional trailing slash).
 * @function isPromptStudioImportRequest
 * @category Server
 */
function isPromptStudioImportRequest(req: IncomingMessage): boolean {
  if ((req.method ?? "").toUpperCase() !== "POST") return false;
  const path = (req.url ?? "").split("?", 1)[0];
  return /^\/prompt-studio\/projects\/[^/]+\/import\/?$/i.test(path);
}

function badRequest(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 400,
    message,
    error: "Bad Request",
  });
  res.statusCode = 400;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function unauthorized(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 401,
    message,
    error: "Unauthorized",
  });
  res.statusCode = 401;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

/**
 * @description Canonicalize a request URL for stream-route matching
 * @summary Drops the query string, lowercases the path, and strips trailing
 * slashes so route checks compare a single canonical form. The security
 * behavior depends on this normalization: it makes the stream guard fire on
 * case-insensitive (`/SSE/Events/Stream`) and trailing-slash
 * (`/events/stream/`) spellings instead of letting those variants slip past
 * the guard to the underlying controller. A missing or empty URL canonicalizes
 * to `""`, which matches no stream route. When the URL has no query string the
 * whole value is the path; only the first `?` and everything after it is
 * removed.
 * @param {string} [rawUrl] - the raw `req.url` (path plus optional query).
 * @return {string} the lowercase, trailing-slash-stripped path.
 * @function canonicalStreamPath
 * @category Server
 */
function stripDotSegments(path: string): string {
  const stack: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      stack.pop();
      continue;
    }
    stack.push(segment);
  }
  return `/${stack.join("/")}`;
}

function canonicalStreamPath(rawUrl: string | undefined): string {
  return stripDotSegments(
    (rawUrl ?? "").split("?", 1)[0].toLowerCase()
  ).replace(/\/+$/, "");
}

/**
 * @description Whether a request URL targets any live-stream route
 * @summary Matches the canonical path against the whole stream surface:
 * `/events/stream`, the `/sse` root, and every path under `/sse/`
 * (`/sse/events/stream`, plugin-mounted SSE routes, and so on). Matching runs
 * on {@link canonicalStreamPath}, so case-insensitive and trailing-slash route
 * variants are treated as streams and gated by {@link createStreamAuthGuard}.
 * @param {string} [rawUrl] - the raw `req.url`.
 * @return {boolean} true when the request belongs to the stream surface.
 * @function isStreamPath
 * @category Server
 */
function isStreamPath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/events/stream" || path === "/sse" || path.startsWith("/sse/");
}

function isHostSurfacePath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/host" || path.startsWith("/host/");
}

/**
 * @description Whether a request reads a public branding image asset
 * @summary `GET /branding/logo` and `GET /branding/favicon` are consumed by
 * `<img src>` and `<link rel="icon">`, which cannot send an Authorization
 * header. Only these two read routes are exempt from the REST auth guard;
 * `PUT` and `DELETE` (and the listing/unknown targets) keep requiring the
 * bearer token, and the host guard still applies.
 * @param {string | undefined} method - the request HTTP method.
 * @param {string | undefined} rawUrl - the raw `req.url`.
 * @return {boolean} true for a `GET` of a branding asset route.
 * @function isBrandingAssetReadPath
 * @category Server
 */
function isBrandingAssetReadPath(
  method: string | undefined,
  rawUrl: string | undefined
): boolean {
  if ((method ?? "").trim().toUpperCase() !== "GET") return false;
  const path = canonicalStreamPath(rawUrl);
  return path === "/branding/logo" || path === "/branding/favicon";
}

/**
 * @description Whether a request URL targets a session-scoped event stream
 * @summary Only `/events/stream` and `/sse/events/stream` carry the
 * `?sessionId=` filter, so only those require a session id once the stream
 * guard has authenticated the request. Matching runs on
 * {@link canonicalStreamPath}, so case-insensitive and trailing-slash variants
 * of these routes are still recognized as event streams; narrower `/sse/*`
 * routes match {@link isStreamPath} but not this predicate.
 * @param {string} [rawUrl] - the raw `req.url`.
 * @return {boolean} true for the event-stream endpoints specifically.
 * @function isEventsStreamPath
 * @category Server
 */
function isEventsStreamPath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/events/stream" || path === "/sse/events/stream";
}

function hasSessionId(rawUrl: string | undefined): boolean {
  try {
    return Boolean(
      new URL(rawUrl ?? "", "http://localhost").searchParams.get("sessionId")
    );
  } catch {
    return false;
  }
}

function bearerToken(req: IncomingMessage): string | undefined {
  const header = req.headers.authorization;
  if (typeof header !== "string") return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : undefined;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * @description Constant-time comparison for bearer tokens
 * @summary Hashes both inputs to a fixed length before {@link timingSafeEqual}
 * so the comparison neither short-circuits nor leaks the token length.
 * @param {string} provided - the presented token.
 * @param {string} expected - the configured token.
 * @return {boolean} true when the tokens match.
 * @function tokensMatch
 * @category Server
 */
export function tokensMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

/**
 * @description Auth guard for live event streams
 * @summary Streams are the cross-session data plane, so they are gated
 * independently of REST: when an auth token is configured it is required on
 * `/events/stream` and `/sse/*`; when no token is configured the guard only
 * allows them while the server is bound to loopback, so a non-loopback bind
 * fails closed instead of exposing unauthenticated frames. Stream detection is
 * case-insensitive and trailing-slash tolerant (see {@link isStreamPath} and
 * {@link canonicalStreamPath}), so `/SSE/Events/Stream` and `/events/stream/`
 * are guarded exactly like their canonical spellings; authenticated event
 * streams (`/events/stream`, `/sse/events/stream`) additionally require a
 * `?sessionId=` query parameter. CORS preflight is answered by the CORS
 * middleware, which is registered ahead of this guard (see
 * `bootstrapHarnessServer`).
 * @param {string} configuredHost - the bound host.
 * @param {string} configuredToken - the configured bearer token.
 * @return {function} the connect-style middleware.
 * @function createStreamAuthGuard
 * @category Server
 */
export function createStreamAuthGuard(
  configuredHost: string,
  configuredToken: string
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const host = configuredHost.trim().toLowerCase();
  const token = configuredToken.trim();
  const loopbackBind = isLoopbackHostname(host);
  const configuredRequired = token.length > 0 || !loopbackBind;
  return (req, res, next) => {
    if (!isStreamPath(req.url)) {
      next();
      return;
    }
    // An admitted device is signed in; the entry judged its Host and Origin.
    if (remoteVisitorOf(req)) {
      next();
      return;
    }
    // A session cookie of the account is enough; it is not asked for a sessionId.
    if (isSignedIn(req)) {
      next();
      return;
    }
    const required = configuredRequired || accountExists();
    if (!required) {
      next();
      return;
    }
    if (!token || !tokensMatch(bearerToken(req) ?? "", token)) {
      unauthorized(
        res,
        token
          ? "A valid bearer token is required for live event streams"
          : accountExists()
            ? "A signed-in session or HARNESS__AUTH__TOKEN is required for live event streams"
            : "Live event streams require HARNESS__AUTH__TOKEN when the server is not bound to loopback"
      );
      return;
    }
    if (isEventsStreamPath(req.url) && !hasSessionId(req.url)) {
      badRequest(
        res,
        "A sessionId query parameter is required on authenticated event streams"
      );
      return;
    }
    next();
  };
}

/**
 * @description The token rule of the REST routes and of the updates WebSocket
 * @summary A configured token must match; without one only a server bound to
 * this computer accepts.
 * @param {string} configuredHost - the bound host.
 * @param {string} configuredToken - the configured bearer token.
 * @return {function} whether a presented token is accepted.
 * @function createTokenRule
 * @category Server
 */
export function createTokenRule(
  configuredHost: string,
  configuredToken: string
): (provided: string | undefined) => boolean {
  const token = configuredToken.trim();
  const configuredRequired =
    token.length > 0 || !isLoopbackHostname(configuredHost.trim().toLowerCase());
  return (provided) =>
    (!configuredRequired && !accountExists()) || tokensMatch(provided ?? "", token);
}

function isAuthPath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/auth" || path.startsWith("/auth/");
}

/**
 * @description Auth guard for harness REST routes
 * @summary Complements {@link createStreamAuthGuard}. When an auth token is
 * configured it is required on every REST request; when no token is configured
 * the guard only allows REST while the server is bound to loopback, so a
 * non-loopback bind fails closed instead of exposing REST routes. Requests
 * that belong to the other surfaces are delegated untouched: live event
 * streams (see {@link isStreamPath}) are handled by the stream guard, the
 * `/host` surface keeps its own host auth, the `/auth/*` account routes apply
 * their own door rules (see {@link isAuthPath}), and the public image reads
 * `GET /branding/logo` / `GET /branding/favicon` are exempt because `<img>`
 * and `<link rel="icon">` cannot present the bearer token (see
 * {@link isBrandingAssetReadPath}); every other branding request stays
 * authenticated. CORS preflight is answered by the CORS middleware, which is
 * registered ahead of this guard (see `bootstrapHarnessServer`).
 * @param {string} configuredHost - the bound host.
 * @param {string} configuredToken - the configured bearer token.
 * @return {function} the connect-style middleware.
 * @function createRestAuthGuard
 * @category Server
 */
export function createRestAuthGuard(
  configuredHost: string,
  configuredToken: string
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const token = configuredToken.trim();
  const accepts = createTokenRule(configuredHost, configuredToken);
  return (req, res, next) => {
    // An admitted device is signed in; the entry judged its Host and Origin.
    if (remoteVisitorOf(req)) {
      next();
      return;
    }
    if (
      isStreamPath(req.url) ||
      isHostSurfacePath(req.url) ||
      isAuthPath(req.url) ||
      isBrandingAssetReadPath(req.method, req.url) ||
      isWebhookIngressRequest(req.method, req.url) ||
      isFilesPreviewRequest(req.method, req.url) ||
      isGitPreviewRequest(req.method, req.url)
    ) {
      next();
      return;
    }
    if (!isSignedIn(req) && !accepts(bearerToken(req))) {
      unauthorized(
        res,
        token
          ? "A valid bearer token is required for harness REST routes"
          : accountExists()
            ? "A signed-in session or HARNESS__AUTH__TOKEN is required for harness REST routes"
            : "Harness REST routes require HARNESS__AUTH__TOKEN when the server is not bound to loopback"
      );
      return;
    }
    next();
  };
}

function firstDefined<T>(...values: Array<T | undefined>): T | undefined {
  for (const value of values) {
    if (value !== undefined) return value;
  }
  return undefined;
}

function uniqueNames(values: Array<string | undefined>): string[] {
  const out: string[] = [];
  for (const value of values) {
    const name = typeof value === "string" ? value.trim() : "";
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

function normalizePluginLoadingMode(
  value: unknown
): "source" | "npm" | "auto" {
  const mode = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (mode === "source" || mode === "npm" || mode === "auto") return mode;
  throw commandLineError(
    `Unknown plugin loading mode "${String(
      value
    )}"; expected source, npm, or auto`
  );
}

function parseBooleanFlag(
  value: unknown,
  name: string
): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return undefined;
  if (["1", "true", "yes", "on"].includes(raw)) return true;
  if (["0", "false", "no", "off"].includes(raw)) return false;
  throw commandLineError(
    `Invalid boolean value "${String(value)}" for ${name}; expected true or false`
  );
}

function resolveWatchDebounceMs(value: unknown): number {
  if (value === undefined || value === null) return 150;
  const numeric =
    typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw commandLineError(
      `Invalid plugin watch debounce "${String(value)}"; expected a non-negative number of milliseconds`
    );
  }
  return Math.floor(numeric);
}

function mergePluginNames(
  explicit: string[] | undefined,
  fromEnv: string[],
  fromCli: string[] | undefined,
  defaults: readonly string[] = []
): string[] {
  const rename = (values: readonly string[] | undefined): string[] =>
    (values ?? []).map((value) =>
      currentPluginName(typeof value === "string" ? value.trim() : "")
    );
  if (explicit) return uniqueNames(rename(explicit));
  return resolveEnabledPlugins(rename(fromEnv), rename(fromCli), defaults);
}

function normalizeDefaultModelConfig(
  config?: AgentDefaultModelConfig
): AgentDefaultModelConfig | undefined {
  if (!config) return undefined;
  const provider = config.provider?.trim();
  const model = config.model?.trim();
  const agents: AgentDefaultModelConfig["agents"] = {};
  for (const [agentId, selection] of Object.entries(config.agents ?? {})) {
    const id = agentId.trim();
    const value = selection?.model?.trim();
    if (!id || !value) continue;
    agents[id] = {
      ...(selection.provider?.trim() ? { provider: selection.provider.trim() } : {}),
      model: value,
    };
  }
  if (!provider && !model && Object.keys(agents).length === 0) return undefined;
  return {
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    ...(Object.keys(agents).length ? { agents } : {}),
  };
}

/**
 * @description Resolve and validate the boot configuration
 * @summary Applies the explicit > command line > environment > default
 * precedence, validates the profile name, port, host, persistence adapter, and
 * agent default model shape, and returns the pass-through command-line
 * arguments. When `resetData` is explicitly enabled for a non-RAM adapter, the
 * target is validated with `assertSafeResetTarget` (realpath resolution of the
 * target and symlink-free allowed-root candidates, refusing unsafe, shallow, or
 * symlinked targets and failing closed when no valid allowed root remains). An
 * invalid value raises `ConfigurationError` instead of falling back silently.
 * @param {HarnessBootstrapOptions} [options] - bootstrap overrides and command line.
 * @return {ResolvedHarnessBootConfig} the normalized boot configuration.
 * @throws {HarnessError} named `ConfigurationError` for an invalid boot value.
 * @function resolveHarnessBootConfig
 * @category Server
 */
export function resolveHarnessBootConfig(
  options: HarnessBootstrapOptions = {}
): ResolvedHarnessBootConfig {
  const parsed = options.commandLine
    ? parseHarnessCommandLine(options.commandLine)
    : { options: {} as HarnessCommandLineOptions, rest: [], help: false };
  if (parsed.help) {
    throw commandLineError("Harness help was requested");
  }
  const cli = parsed.options;

  const profile = String(
    firstDefined(options.profile, cli.profile, env.harness.profile, "web")
  ).trim();
  if (!BUILTIN_PROFILES[profile]) {
    throw commandLineError(
      `Unknown harness profile "${profile}"; expected one of: ${Object.keys(
        BUILTIN_PROFILES
      ).join(", ")}`
    );
  }

  const port = Number(
    firstDefined(options.port, cli.port, env.harness.port, 3080)
  );
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw commandLineError(
      `Invalid harness port "${String(port)}"; expected an integer between 0 and 65535`
    );
  }

  const host = String(
    firstDefined(options.host, cli.host, env.harness.host, "127.0.0.1")
  ).trim();
  if (!host) {
    throw commandLineError("The harness host must not be empty");
  }

  const adapter = firstDefined(
    options.persistence?.adapter,
    cli.persistence?.adapter,
    env.persistence.adapter,
    "fs"
  ) as HarnessPersistenceAdapter;
  if (adapter !== "fs" && adapter !== "ram") {
    throw commandLineError(
      `Unknown persistence adapter "${String(
        adapter
      )}"; expected fs or ram`
    );
  }

  const root = firstDefined(
    options.persistence?.root,
    cli.persistence?.root,
    undefined
  );
  const alias = firstDefined(options.persistence?.alias, env.persistence.alias, "harness");
  const watch = firstDefined(options.persistence?.watch, env.persistence.watch, false);

  const patchPath = firstDefined(
    options.patchPath,
    cli.patchPath,
    harnessHomePath("harness.patch.json")
  );

  const resolvedRoot = root ?? resolvePersistenceRoot();
  const resetData = Boolean(firstDefined(options.resetData, cli.resetData));
  if (resetData && adapter !== "ram") {
    assertSafeResetTarget(resolvedRoot);
  }

  return {
    profile,
    port,
    host,
    persistence: {
      adapter,
      root: resolvedRoot,
      alias: alias as string,
      watch: Boolean(watch),
    },
    pluginRoots: firstDefined(options.pluginRoots, cli.pluginRoots),
    pluginSourceRoots: options.pluginSourceRoots,
    pluginLoadingMode: normalizePluginLoadingMode(
      firstDefined(options.pluginLoadingMode, env.plugins.mode, "auto")
    ),
    enabledPlugins: mergePluginNames(
      options.enabledPlugins,
      envStringArray(env.plugins.enabled),
      cli.enabledPlugins,
      DEFAULT_ENABLED_PLUGINS
    ),
    disabledPlugins: mergePluginNames(
      options.disabledPlugins,
      envStringArray(env.plugins.disabled),
      cli.disabledPlugins
    ),
    plugins: {
      watch: Boolean(
        firstDefined(
          parseBooleanFlag(options.plugins?.watch, "plugins.watch"),
          parseBooleanFlag(
            (
              globalThis as typeof globalThis & {
                process?: { env?: Record<string, string | undefined> };
              }
            ).process?.env?.HARNESS__PLUGINS__WATCH,
            "HARNESS__PLUGINS__WATCH"
          ),
          parseBooleanFlag(env.plugins.watch, "PLUGINS__WATCH"),
          false
        )
      ),
      debounceMs: resolveWatchDebounceMs(
        firstDefined(
          options.plugins?.debounceMs,
          env.plugins.watchDebounceMs,
          150
        )
      ),
    },
    patchPath,
    resetData,
    agentDefaultModel: normalizeDefaultModelConfig(
      firstDefined(options.agentDefaultModel, cli.agentDefaultModel)
    ),
    rest: parsed.rest,
    ...(typeof options.harnessVersion === "string" && options.harnessVersion.trim().length
      ? { harnessVersion: options.harnessVersion.trim() }
      : {}),
    localPage: options.localPage === true,
  };
}

async function applyAgentDefaultModelConfig(
  registry: AgentDefaultModelRegistry,
  llm: LlmSelector,
  config: AgentDefaultModelConfig
): Promise<void> {
  const provider = config.provider?.trim();
  const model = config.model?.trim();
  const agents = config.agents ?? {};
  if (!provider && !model && Object.keys(agents).length === 0) return;
  if (provider || model) {
    const resolved = llm.resolveSelection({ provider, model });
    if (provider && resolved.provider !== provider) {
      throw commandLineError(
        `Invalid agent default model provider "${provider}"; available providers: ${llm
          .providers()
          .map((entry) => entry.id)
          .join(", ")}`
      );
    }
    if (model && resolved.model !== model) {
      throw commandLineError(
        `Invalid agent default model "${model}" for provider "${resolved.provider}"`
      );
    }
    const alreadyActive =
      llm.ready &&
      llm.provider === resolved.provider &&
      llm.modelName === resolved.model;
    if (!alreadyActive) {
      await llm.selectProvider(resolved.provider, { model: resolved.model });
    }
    llm.setDefaultSelection({
      provider: resolved.provider,
      model: resolved.model,
    });
    registry.setDefault({ provider: resolved.provider, model: resolved.model });
  }
  for (const [agentId, selection] of Object.entries(agents)) {
    const resolved = llm.resolveSelection({
      provider: selection.provider,
      model: selection.model,
    });
    if (selection.provider && resolved.provider !== selection.provider) {
      throw commandLineError(
        `Invalid default model provider "${selection.provider}" for agent "${agentId}"`
      );
    }
    if (resolved.model !== selection.model) {
      throw commandLineError(
        `Invalid default model "${selection.model}" for agent "${agentId}"`
      );
    }
    registry.setAgentDefault(agentId, {
      provider: resolved.provider,
      model: resolved.model,
    });
  }
}

/**
 * @description Resolve the configured harness home directory.
 * @summary Uses the folder resolved at start by the home owner
 * (`HARNESS__HOME`, the stored choice after its copy, or the default) as one
 * allowed reset root.
 * @returns {string} the absolute harness home path.
 * @function harnessHomeFromEnv
 * @private
 */
function harnessHomeFromEnv(): string {
  // The raw HARNESS__HOME path keeps a symlinked environment folder out of the
  // allowed reset roots; the resolved owner folder follows links at start.
  return resolvePath(harnessHomeEnv() ?? resolveHarnessHome());
}

/**
 * @description Resolve a path through realpath while tolerating a missing tail.
 * @summary Existing symlinks anywhere in the path are resolved with
 * `realpathSync`; when the target does not exist yet, resolution begins at the
 * nearest existing ancestor and re-appends the missing path segments. This
 * allows the reset guard to compare only real resolved paths and remove the
 * resolved target.
 * @param {string} input - absolute or relative path to resolve.
 * @returns {string} the real absolute path, or the best-effort absolute path
 * when no ancestor resolves.
 * @private
 */
function realPathAllowingMissing(input: string): string {
  const absolute = resolvePath(input);
  const missing: string[] = [];
  let cursor = absolute;
  for (;;) {
    try {
      const real = realpathSync(cursor);
      return missing.length ? join(real, ...missing.reverse()) : real;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
      const parent = dirname(cursor);
      if (parent === cursor) return absolute;
      missing.push(basename(cursor));
      cursor = parent;
    }
  }
}

/**
 * @description Resolve a path to its real absolute form only when no path
 * component is a symbolic link.
 * @summary Walks every segment of the normalized absolute path with `lstat`,
 * rejecting the path when any existing component is a symbolic link. A missing
 * tail returns the absolute path unchanged; otherwise the resolved `realpath`
 * is accepted only when it equals the normalized absolute path. Returns
 * `undefined` on a symlink, a resolution mismatch, or any filesystem error
 * other than `ENOENT`.
 * @param {string} input - absolute or relative path to validate.
 * @returns {(string|undefined)} the symlink-free real path, or `undefined`
 * when validation fails.
 * @private
 */
function symlinkFreeRealPath(input: string): string | undefined {
  const absolute = resolvePath(input);
  const root = parsePath(absolute).root;
  const segments = absolute.slice(root.length).split(sep).filter(Boolean);
  let cursor = root;
  for (const segment of segments) {
    cursor = join(cursor, segment);
    try {
      const stat = lstatSync(cursor);
      if (stat.isSymbolicLink()) return undefined;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        return absolute;
      }
      return undefined;
    }
  }
  try {
    const resolved = realpathSync(absolute);
    return resolved === absolute ? resolved : undefined;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return absolute;
    return undefined;
  }
}

/**
 * @description Guard a destructive persistence reset against unsafe targets.
 * @summary Resolves the target and the allowed-root candidates (`HARNESS__HOME`
 * and `<cwd>/.harness`) and compares only real resolved paths. Refuses `/`, the
 * home directory, the working directory or any ancestor of it, shallow paths,
 * symlinked targets, the resolved filesystem root, and any target resolving to
 * the home directory or an ancestor of it or to the working directory or an
 * ancestor of it. Allowed-root candidates are validated symlink-free across
 * their entire path; candidates that are `/`, home or an ancestor of home, cwd
 * or an ancestor of cwd, or shallow are dropped before validation, and
 * resolved candidates repeating those exclusions are dropped as well. The
 * guard fails closed when no valid allowed root remains, refusing any target
 * not contained in a remaining allowed root.
 * @param {string} root - configured persistence root to reset.
 * @returns {string} the resolved real target path to remove.
 * @throws {HarnessError} `ConfigurationError` (400) when the target is refused.
 * @function assertSafeResetTarget
 * @private
 */
function assertSafeResetTarget(root: string): string {
  const target = resolvePath(root);
  const cwd = resolvePath(process.cwd());
  const home = resolvePath(homedir());
  const filesystemRoot = resolvePath("/");
  const refuse = (reason: string): never => {
    throw new HarnessError(
      `Refusing to reset persistence root "${root}": ${reason}`,
      "ConfigurationError",
      400
    );
  };
  if (target === filesystemRoot) refuse("it is the filesystem root");
  if (target === home) refuse("it is the home directory");
  if (isPathInside(target, cwd)) {
    refuse("it is the working directory or an ancestor of it");
  }
  let targetStat;
  try {
    targetStat = lstatSync(target);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
    targetStat = undefined;
  }
  if (targetStat?.isSymbolicLink()) refuse("it is a symbolic link");
  const resolved = realPathAllowingMissing(target);
  const realCwd = realPathAllowingMissing(cwd);
  const realHome = realPathAllowingMissing(home);
  if (resolved === filesystemRoot) {
    refuse("it resolves to the filesystem root");
  }
  if (resolved === realHome || isPathInside(resolved, realHome)) {
    refuse("it resolves to the home directory or an ancestor of it");
  }
  if (isPathInside(resolved, realCwd)) {
    refuse("it resolves to the working directory or an ancestor of it");
  }
  if (resolved.split(sep).filter(Boolean).length < 2) {
    refuse("it resolves to a shallow system path");
  }
  const allowedRoots: string[] = [];
  for (const candidate of [
    harnessHomeFromEnv(),
    resolvePath(cwd, ".harness"),
  ]) {
    const normalizedCandidate = resolvePath(candidate);
    if (normalizedCandidate === filesystemRoot) continue;
    if (
      normalizedCandidate === realHome ||
      isPathInside(normalizedCandidate, realHome)
    ) {
      continue;
    }
    if (
      normalizedCandidate === realCwd ||
      isPathInside(normalizedCandidate, realCwd)
    ) {
      continue;
    }
    if (normalizedCandidate.split(sep).filter(Boolean).length < 2) continue;
    const resolvedCandidate = symlinkFreeRealPath(normalizedCandidate);
    if (!resolvedCandidate) continue;
    if (resolvedCandidate === filesystemRoot) continue;
    if (
      resolvedCandidate === realHome ||
      isPathInside(resolvedCandidate, realHome)
    ) {
      continue;
    }
    if (
      resolvedCandidate === realCwd ||
      isPathInside(resolvedCandidate, realCwd)
    ) {
      continue;
    }
    if (resolvedCandidate.split(sep).filter(Boolean).length < 2) continue;
    allowedRoots.push(resolvedCandidate);
  }
  const allowed = allowedRoots.some((base) => isPathInside(base, resolved));
  if (!allowed) {
    refuse(
      "it is outside the harness home and the default <cwd>/.harness data directory"
    );
  }
  return resolved;
}

/**
 * Presents a full-access visitor as this computer's local peer to the rules that
 * only make sense on the machine itself; the underlying socket stays untouched.
 * @param {any} req - the application request.
 * @return {void}
 * @function exposeLocalPeer
 * @category Server
 */
function exposeLocalPeer(req: any): void {
  const socket = req?.socket;
  if (!socket || typeof socket !== "object") return;
  try {
    const proxied = new Proxy(socket, {
      get(target, property) {
        if (property === "remoteAddress") return "127.0.0.1";
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    Object.defineProperty(req, "socket", {
      value: proxied,
      configurable: true,
      writable: true,
    });
  } catch {
    // A request without a writable socket keeps its address and refuses local rules.
  }
}

/**
 * @description Boot the harness server
 * @summary Orders boot exactly as the plan requires: the configured
 * persistence adapter is constructed and initialized first, then registered
 * `ClientBasedService` instances boot, then the session log and server models
 * are attached to that adapter, then built-in profile bundles register, then
 * allowlisted installed plugin bundles register, then the user patch overlay
 * applies, and only then is the Nest application created so generated model
 * routes include plugin models. Middleware is installed in this order: the
 * Host-header guard (with write-request Origin/JSON content-type mediation),
 * then the REST auth guard, then the live-event-stream auth guard, then CORS.
 * When the server is bound to a non-loopback host without
 * `HARNESS__AUTH__TOKEN`, boot logs a warning because
 * {@link createRestAuthGuard} and {@link createStreamAuthGuard} will then
 * reject every REST request and live event stream. When `resetData` is set,
 * boot re-runs the symlink-free allow-root guard (refusing unsafe, shallow, or
 * symlinked targets and failing closed when no valid allowed root remains) and
 * removes only the resolved target.
 * @param {HarnessBootstrapOptions} [options] - bootstrap overrides.
 * @return {Promise<HarnessServer>} the booted server (not yet listening).
 * @function bootstrapHarnessServer
 * @category Server
 */
export async function bootstrapHarnessServer(
  options: HarnessBootstrapOptions = {}
): Promise<HarnessServer> {
  const log = Logging.for("HarnessServerBootstrap");
  assertSessionDaysConfiguration();
  // Resolve the global folder before anything reads it: `HARNESS__HOME` wins,
  // else the stored choice is copied and verified into place, else the default.
  configureHarnessHomeLocation(options.harnessHome);
  const bootServerRoot = resolvePath(options.workspaceRoot ?? process.cwd());
  const bootPersistenceRoot = resolvePath(
    firstDefined(options.persistence?.root, env.persistence.root, "./.harness/data") ??
      "./.harness/data"
  );
  await resolveHarnessHomeAtStart({
    warn: (message) => log.warn(message),
    serverRoot: bootServerRoot,
    persistenceRoot: bootPersistenceRoot,
    ...(options.harnessHome?.defaultHome !== undefined
      ? { defaultHome: options.harnessHome.defaultHome }
      : {}),
    ...(options.harnessHome?.configFile !== undefined
      ? { configFile: options.harnessHome.configFile }
      : {}),
  });
  let homeLease: HarnessHomeLease | undefined;
  // Bundles forward this context into runtime service calls that resolve a
  // context through `Service.context` with `allowCreate = true`, which reads
  // the `operation` flag. Seed it so an operation-less context cannot throw
  // `Key operation does not exist in accumulator` from a plugin handler.
  const context = new Context().accumulate({ operation: "plugin" });
  const config = resolveHarnessBootConfig(options);
  configureHarnessHomeContext({
    serverRoot: bootServerRoot,
    persistenceRoot: resolvePath(config.persistence.root),
  });
  if (config.rest.length) {
    log.debug("Harness command line handed arguments to the application", {
      rest: config.rest,
    });
  }
  const adapterKind: HarnessPersistenceAdapter = config.persistence.adapter;
  const root = config.persistence.root;
  const alias = config.persistence.alias;
  const watch = config.persistence.watch;
  const defaultModels = new AgentDefaultModelRegistry();

  if (config.resetData) {
    if (adapterKind === "ram") {
      log.info("Skipping --reset-data because the RAM adapter holds no files");
    } else {
      const target = assertSafeResetTarget(root);
      await rm(target, { recursive: true, force: true });
      log.info("Reset harness persistence root before boot", { root: target });
    }
  }
  try {
    homeLease = await claimHarnessHome();
  } catch (error: unknown) {
    log.warn(
      `Could not announce the harness folder in use: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  const conf =
    adapterKind === "ram"
      ? { user: "harness" }
      : { user: "harness", rootDir: root, watch };
  const AdapterClass =
    adapterKind === "ram" ? RamAdapter : HarnessFilesystemAdapter;
  const decaf: DecafModuleOptions = {
    conf: [[AdapterClass, conf, alias]],
    alias,
    autoControllers: false,
    autoServices: false,
    aggregations: false,
  } as unknown as DecafModuleOptions;

  log.info("Booting harness persistence", {
    adapter: adapterKind,
    alias,
    root: adapterKind === "ram" ? "memory" : root,
  });
  let adapter: Adapter<any, any, any, any>;
  try {
    const clients = await DecafCoreModule.bootPersistence(decaf);
    adapter = clients[0];
  } catch (error) {
    throw asHarnessError(
      error,
      `Failed to boot the ${adapterKind} persistence adapter`,
      "PersistenceBootError"
    );
  }
  if (!adapter) {
    throw new HarnessError(
      `Persistence boot produced no ${adapterKind} adapter`,
      "PersistenceBootError"
    );
  }

  /**
   * Register the process-wide LLM credential resolver as a per-request
   * resolver **before** `Service.boot()`: `LlmSelector` boots eagerly with the
   * other services and captures `getDefaultLlmCredentialResolver()` while
   * resolving its provider config, so registering afterwards would leave the
   * provider with no resolver (and make a `${credential:...}` reference fail to
   * boot). The `defaultOrgResolver` is the single-organization fallback: it is
   * used when a request carries no scope or when the scoped lookup is
   * unresolved inside the default tenant. A request that names a different
   * tenant fails closed instead of borrowing the default-org binding. The
   * resolved secret value is confined to the resolver/provider call and is
   * never logged or returned to a caller of this bootstrap.
   */
  const effectiveBindings = Service.get<EffectiveBindingResolver>(
    "harness-effective-bindings"
  );
  const defaultScope = { organizationId: DEFAULT_ORGANIZATION_ID };
  const secretStore = Service.get<HarnessSecretStore>("harness-secret-store");
  const installer = Service.get<ExternalInstallerService>("harness-external-installer");
  const gpu = Service.get<GpuDriverService>("harness-gpu-driver").configure({ installer });
  const credentialStore = new HarnessCredentialStore(secretStore);
  const defaultOrgResolver = scopedCredentialResolver(
    effectiveBindings,
    credentialStore,
    defaultScope
  );
  setDefaultLlmCredentialResolver(
    perRequestScopedCredentialResolver(
      effectiveBindings,
      defaultOrgResolver,
      credentialStore,
      defaultScope
    )
  );

  /**
   * Attach the harness models to the booted adapter **before** `Service.boot()`.
   * The credential resolver reads `CredentialBinding` during boot (a provider
   * configured with `${credential:...}` resolves its reference in
   * `BaseLlmService.initialize`), and `ModelService.forModel` resolves the
   * model's flavour when no alias is passed. Registering the repositories here
   * flips each model's flavour onto the active adapter (fs or RAM) so the
   * boot-time credential lookup reaches the adapter that was actually booted
   * instead of the default flavour; on RAM an unregistered default flavour
   * raises `No Adapter registered`, which would abort a reference-configured
   * boot.
   */
  for (const model of HARNESS_SERVER_MODELS) {
    Repository.forModel(model as any, adapter.alias);
  }

  await Service.boot();

  await Service.get<ProjectService>("harness-projects").ensureDefault(context);

  Service.get<RemoteAccessService>(REMOTE_ACCESS_SERVICE_KEY);
  const sessionsBase = Service.get<SessionLogService>("harness-sessions");
  await sessionsBase.initialize(
    {
      adapter: adapter.flavour as SessionLogAdapterKind,
      alias: adapter.alias,
      root,
      watch,
    }
  );

  const bus = Service.get<EventBus>("harness-event-bus");
  const contributions = new ContributionRegistry(bus);
  const registry = Service.get<HarnessRegistry>("harness-registry");
  const toolsBase = Service.get<ToolRegistry>("harness-tools");
  const promptsBase = Service.get<SystemPromptService>("harness-prompts");
  const skills = Service.get<SkillRegistryService>("harness-skills");
  const skillCatalog = Service.get<SkillCatalogPublisher>(
    "harness-skill-catalog"
  );
  const agentsBase = Service.get<AgentLoopService>("harness-agents");
  const llmBase = Service.get<LlmSelector>("harness-llm");
  const sse = Service.get<SseBridgeService>("harness-sse");
  const settings = Service.get<SettingsService>("harness-settings");
  const storedSettings = await settings.get(context);
  let skillPreferences: SkillPreferences;
  try {
    skillPreferences = normalizeSkillPreferences(
      storedSettings.values?.skills
    );
  } catch (error: unknown) {
    log.warn(
      `Stored skills settings are invalid; using defaults: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    skillPreferences = normalizeSkillPreferences(undefined);
  }
  skills.configure(skillPreferences, context);
  const loader = Service.get<PluginLoaderService>("harness-plugins");
  const pluginWatcher = new PluginWatcherService();

  const BUILTIN_OWNER = "@decaf-ts/harness";
  const seamBases: Record<ReplaceableSeamKey, object> = {
    tools: toolsBase,
    prompts: promptsBase,
    llm: llmBase,
    sessions: sessionsBase,
    agents: agentsBase,
  };
  const seamProxies = {} as Record<ReplaceableSeamKey, object>;
  const coreSeamCleanups: Array<() => void> = [];
  for (const key of REPLACEABLE_SEAM_KEYS) {
    const seam = registry.defineSeam(key, seamBases[key]);
    const proxy = seam.proxy();
    seamProxies[key] = proxy;
    coreSeamCleanups.push(registry.provide(key, proxy, BUILTIN_OWNER));
    coreSeamCleanups.push(
      installInjectableServiceProxy(REPLACEABLE_SEAM_SERVICE_KEYS[key], proxy)
    );
  }
  coreSeamCleanups.push(
    registry.provide(COMMAND_HOST_SERVICE, commandHost(contributions), BUILTIN_OWNER)
  );
  const sessions = seamProxies.sessions as SessionLogService;
  const tools = seamProxies.tools as ToolRegistry;
  const prompts = seamProxies.prompts as SystemPromptService;
  const agents = seamProxies.agents as AgentLoopService;
  const llm = seamProxies.llm as LlmSelector;

  const profile = resolveProfile(config.profile);
  const builtinPlugin: InstalledPlugin = {
    name: BUILTIN_OWNER,
    version: "builtin",
    directory: process.cwd(),
    manifest: { bundles: [...profile.bundles] },
  };
  const controllerExposure = resolveHarnessControllerExposure(
    options.controllerExposure
  );
  const modelControllerOptions = {
    flavour: adapter.flavour,
    controllerExposure,
    globalDefaults: { allowGroupingQueries: false },
  };
  const pluginOwnedModels = new Set<ModelConstructor<any>>();
  if (!getRouteGateEvaluator()) setRouteGateEvaluator(() => false);

  const pluginAuth: PluginHttpAuth = {};
  const pluginHttp = new PluginHttpRegistry(
    (name) => loader.isEnabled(name),
    pluginAuth
  );
  const extraControllers: Array<any> = [];
  let listeningPort: number | undefined;
  const createBaseContext = (
    plugin: InstalledPlugin,
    scope: ServiceScope,
    overrides: Partial<BundleContext> & Record<string, unknown> = {}
  ): BundleContext => {
    const owner = plugin.manifest.id ?? plugin.name;
    const pluginCommandEnvironment =
      owner === "core"
        ? commandEnvironment
        : {
            childEnvironment: commandEnvironment.childEnvironment,
            environmentWithoutInternalNames:
              commandEnvironment.environmentWithoutInternalNames,
            isolatedEnvironment: commandEnvironment.isolatedEnvironment,
            refreshFilter: commandEnvironment.refreshFilter,
          };
    const services: BundleServices = {
      provide: (key, value, metadata) =>
        registry.provide(key, value, owner, metadata?.version),
      resolve: <T = unknown>(key: string) => scope.resolve<T>(key),
      require: <T = unknown>(key: string) => scope.resolve<T>(key),
      replace: <T extends object>(seamKey: string, impl: T) =>
        registry.replaceSeam(seamKey, impl, owner),
    };
    const target: Record<string, unknown> = {
      serverPort: () => listeningPort,
      harnessHome: resolveHarnessHome(),
      plugin,
      context,
      bus,
      registry,
      sessions,
      tools,
      prompts,
      skills,
      skillCatalog,
      agents,
      llm,
      llmCore,
      sessionEventTypes,
      secrets: secretStore,
      installer,
      gpu,
      commandEnvironment: pluginCommandEnvironment,
      plugins: loader,
      pluginWatcher,
      contributions,
      pluginHttp,
      commands: loader.commands,
      services,
      extend(
        nextOverrides: Partial<BundleContext> & Record<string, unknown>
      ): BundleContext {
        return createBaseContext(
          plugin,
          scope.extend(nextOverrides ?? {}),
          nextOverrides
        );
      },
      isolate(keys: readonly string[]): BundleContext {
        return createBaseContext(plugin, scope.isolate(keys ?? []), {});
      },
      resolve<T = unknown>(key: string): T {
        return scope.resolve<T>(key);
      },
      require<T = unknown>(key: string): T {
        return scope.resolve<T>(key);
      },
      registerModel: (
        model: any,
        options?: { always?: boolean }
      ) => {
        const releaseFlavour = registerAdapterModel(adapter.alias, model);
        if (plugin.name === BUILTIN_OWNER) return releaseFlavour;
        pluginOwnedModels.add(model);
        const controller = buildModelController(model, modelControllerOptions);
        if (!controller) return releaseFlavour;
        const unmount = pluginHttp.mountController(plugin.name, controller, {
          surface: "model",
          ...(options?.always === true ? { always: true } : {}),
        });
        let disposed = false;
        return () => {
          if (disposed) return;
          disposed = true;
          unmount();
          releaseFlavour();
        };
      },
      effect: () => undefined,
      enableSse: () => sse.enable(),
      registerLlmProvider: (contribution: any) => {
        const disposeProvider = llm.registerProvider(contribution);
        const disposeCatalog = contributions.registerLlmProvider(contribution);
        return () => {
          disposeCatalog();
          disposeProvider();
        };
      },
      registerController: (
        controller: any,
        options?: { always?: boolean }
      ) => {
        if (plugin.name !== BUILTIN_OWNER) {
          return pluginHttp.mountController(plugin.name, controller, {
            ...(options?.always === true ? { always: true } : {}),
          });
        }
        extraControllers.push(controller);
        pluginHttp.registerController(plugin.name, controller, options);
        let disposed = false;
        return () => {
          if (disposed) return;
          disposed = true;
          const index = extraControllers.indexOf(controller);
          if (index >= 0) extraControllers.splice(index, 1);
        };
      },
      registerRoute: (route: any) =>
        pluginHttp.registerRoute(plugin.name, route),
      registerCommand: (registration: any) =>
        loader.commands.register(registration, {
          pluginId: plugin.manifest.id ?? plugin.name,
        }),
    };
    const reserved = new Set([
      "services",
      "extend",
      "isolate",
      "resolve",
      "require",
      "effect",
      "registerModel",
      "registerLlmProvider",
      "registerController",
      "registerRoute",
      "registerCommand",
      "plugin",
      "context",
      "registry",
      "llmCore",
      "sessionEventTypes",
      "installer",
      "gpu",
      "commandEnvironment",
      "plugins",
      "contributions",
      "pluginHttp",
      "commands",
      "pluginId",
      "apiVersion",
      "serverPort",
    ]);
    for (const [key, value] of Object.entries(overrides ?? {})) {
      if (reserved.has(key)) continue;
      target[key] = value;
    }
    return new Proxy(target as unknown as BundleContext, {
      get(obj, property, receiver) {
        if (
          typeof property === "string" &&
          isServiceIsolated(scope, property)
        ) {
          throw serviceIsolationError(property);
        }
        return Reflect.get(obj, property, receiver);
      },
    });
  };
  const contextFor = (plugin: InstalledPlugin): BundleContext =>
    createBaseContext(plugin, new PluginServiceScope(registry));

  // The answer routes exist in every profile, but only a listening server serves
  // them. A web server counts from the start: a turn resumed at boot may ask
  // before `listen()`. Any other profile counts from `listen()` on.
  const interactions = Service.get<InteractionService>("harness-interactions");
  let detachSurface: (() => void) | undefined;
  if (options.listens !== false && includesWebSurface(profile)) {
    detachSurface = interactions.attachSurface();
  }
  const unwinders: Array<EffectDisposer> = [];
  unwinders.push(() => detachSurface?.());
  // Pushed first, so it runs last: plugins remove their plans before the jobs are awaited.
  unwinders.push(() => installer.dispose());
  // The gate and the cap check of a starting task go before the bundles: a turn
  // resumed at the start may call a model early. The budget service exists once
  // the Nest application is made.
  let resolveBudget!: (budget: BudgetService) => void;
  const budgetReady = new Promise<BudgetService>((resolve) => {
    resolveBudget = resolve;
  });
  let resolveReports!: (reports: CostReportService) => void;
  const reportsReady = new Promise<CostReportService>((resolve) => {
    resolveReports = resolve;
  });
  const budgetTasks = Service.get<TaskService>("harness-tasks");
  const budgetProjects = Service.get<ProjectService>("harness-projects");
  const budgetFlow = Service.get<TaskFlowService>("harness-task-flow");
  const budgetCost = (() => {
    try {
      return Service.get<CostService>("harness-cost");
    } catch {
      return { priceFor: () => undefined };
    }
  })();
  const callGate = Service.get<LlmCallGate>("harness-llm-call-gate");
  unwinders.push(
    callGate.use(async (call) => {
      if (!call.projectId) return undefined;
      const stop = await budgetProjects.stopped({ projectId: call.projectId });
      if (!stop) return undefined;
      return {
        reason: `Project "${stop.name}" is ${stop.reason}`,
        ask: false,
      };
    })
  );
  unwinders.push(
    callGate.use(async (call) => {
      const budget = await budgetReady;
      const stop = await budget.check({
        ...(call.projectId ? { projectId: call.projectId } : {}),
        ...(call.provider ? { provider: call.provider } : {}),
        ...(call.runId ? { runId: call.runId } : {}),
      });
      if (!stop) return undefined;
      return { reason: budgetReachedText(stop), ask: stop.ask };
    })
  );
  unwinders.push(
    registerBudgetGate(Service.get<EventBus>("harness-event-bus"), {
      budget: budgetReady,
      interactions,
      cost: budgetCost,
      sessions,
      tasks: budgetTasks,
      projects: budgetProjects,
      reports: reportsReady,
      flow: budgetFlow,
    })
  );
  unwinders.push(
    budgetFlow.useBudget(async (task) => {
      const budget = await budgetReady;
      const tasks = await budgetTasks.list({});
      const projectId =
        task.projectId ??
        tasks.find((entry) => entry.id === task.id)?.projectId;
      const stop = await budget.check({
        ...(projectId ? { projectId } : {}),
        ...(task.agentProfileId ? { agentId: task.agentProfileId } : {}),
        task,
        tasks,
      });
      // A limit that asks lets the task start; its first call asks in its conversation.
      return stop?.ask ? undefined : stop;
    })
  );
  unwinders.push(
    Service.get<WorkflowService>("harness-workflows").useCallGate(
      async (call) => {
        const budget = await budgetReady;
        let stop: Awaited<ReturnType<BudgetService["check"]>> | undefined;
        try {
          stop = await budget.check({
            ...(call.projectId ? { projectId: call.projectId } : {}),
            provider: call.provider,
            ...(call.agentId ? { agentId: call.agentId } : {}),
            runId: call.runId,
          });
        } catch (error: unknown) {
          log.warn("The budget check failed; the workflow call goes on", {
            runId: call.runId,
            blockId: call.blockId,
            error: error instanceof Error ? error.message : String(error),
          });
          return;
        }
        if (stop) {
          // A workflow has no conversation to ask in: a limit stops here, also one that asks.
          throw Object.assign(new BudgetReachedError(budgetReachedText(stop)), {
            noFallback: true,
          });
        }
      }
    )
  );
  log.info(`Mounting harness profile "${profile.name}"`, {
    bundles: profile.bundles,
  });
  for (const name of profile.bundles) {
    const bundle = resolveBundle(name);
    await registerBundle(bundle, contextFor(builtinPlugin), unwinders);
  }

  const roots =
    config.pluginRoots ??
    unique([
      ...envStringArray(env.plugins.roots),
      join(process.cwd(), "node_modules"),
      harnessHomePath("plugins"),
    ]);
  const patchPath =
    config.patchPath === false ? undefined : config.patchPath;
  let patch: HarnessPatch | undefined;
  if (patchPath) {
    patch = await readHarnessPatch(patchPath, log);
  }
  let currentPatchSerialized = JSON.stringify(patch ?? {});
  const loadingMode = config.pluginLoadingMode;
  // Compiled-source plugins are the harness `plugins/*` folders: each is a
  // built plugin package loaded in place. This is NOT the same thing as an npm
  // workspace (the `workspaces` field in package.json) nor a harness workspace
  // (a folder on disk an agent can browse). Loading them in place is what lets
  // the harness run without npm-workspace symlinks.
  const compiledPluginDirs =
    loadingMode === "npm"
      ? []
      : options.pluginDirs === undefined
        ? await compiledSourcePluginDirs(join(process.cwd(), "plugins"))
        : [];
  const sourceRoots =
    loadingMode === "npm"
      ? []
      : unique([
          ...envStringArray(env.plugins.sourceRoots),
          ...(config.pluginSourceRoots ?? []),
        ]);
  loader.initialize(
    {
      roots,
      sourceRoots,
      loadingMode,
      pluginDirs: unique([...compiledPluginDirs, ...(options.pluginDirs ?? [])]),
      enabled: config.enabledPlugins,
      disabled: config.disabledPlugins,
      locked: LOCKED_PLUGINS,
      patchEnabled: patch?.plugins?.enable ?? [],
      patchDisabled: patch?.plugins?.disable ?? [],
      adapterAlias: adapter.alias,
      installRoot: harnessHomePath("plugins"),
      registries: envStringArray(env.plugins.registries),
      contributions,
      uninstalled: patch?.plugins?.uninstalled ?? [],
      config: patch?.plugins?.config ?? {},
      persistEnabled: async (name: string, enabled: boolean) => {
        if (!patchPath) return;
        const written = await updateHarnessPatch(
          patchPath,
          (current: HarnessPatch) =>
            patchSetPluginEnabled(current, name, enabled),
          log
        );
        patch = written;
        currentPatchSerialized = JSON.stringify(written);
        log.info(`Persisted plugin "${name}" ${enabled ? "enable" : "disable"}`);
      },
      persistUninstalled: async (name: string, uninstalled: boolean) => {
        if (!patchPath) return;
        const written = await updateHarnessPatch(
          patchPath,
          (current: HarnessPatch) =>
            patchSetPluginUninstalled(current, name, uninstalled),
          log
        );
        patch = written;
        currentPatchSerialized = JSON.stringify(written);
        log.info(
          `Persisted plugin "${name}" ${
            uninstalled ? "uninstall" : "reinstall"
          }`
        );
      },
      ...(config.harnessVersion ? { harnessVersion: config.harnessVersion } : {}),
      persistConfig: async (
        name: string,
        config: Record<string, unknown>
      ) => {
        if (!patchPath) return;
        const written = await updateHarnessPatch(
          patchPath,
          (current: HarnessPatch) =>
            patchSetPluginConfig(current, name, config),
          log
        );
        patch = written;
        currentPatchSerialized = JSON.stringify(written);
        log.info(`Persisted plugin "${name}" config`);
      },
    },
    contextFor,
    registry
  );
  await loader.activateAll();
  // The boot ran before the plugins: bind the provider an adapter now serves.
  await llm.rebind(context);

  let patchPromptDisposers: Array<() => void> = [];
  if (patch) {
    patchPromptDisposers = applyPatchPromptSections(patch, prompts);
    await applyHarnessPatch(
      { settings: patch.settings, plugins: patch.plugins },
      { settings, loader }
    );
  }

  let stopPluginWatcher: (() => void) | undefined;
  if (config.plugins.watch) {
    try {
      stopPluginWatcher = pluginWatcher.start({
        roots: loader.watchRoots(),
        loader,
        debounceMs: config.plugins.debounceMs,
      });
      log.info("Enabled opt-in plugin file watcher", {
        roots: pluginWatcher.status().roots,
        debounceMs: config.plugins.debounceMs,
      });
    } catch (error) {
      log.error(
        "Failed to start the plugin file watcher",
        asHarnessError(
          error,
          "Failed to start the plugin file watcher",
          "PluginLoadError"
        )
      );
    }
  }

  let patchWatcher: PluginWatcherService | undefined;
  let stopPatchWatcher: (() => void) | undefined;
  if (config.plugins.watch && patchPath) {
    patchWatcher = new PluginWatcherService();
    const patchFile = resolvePath(patchPath);
    const envDerivedSettings = new Set([
      "profile",
      "llm",
      "persistence",
      "logging",
      "guard",
      "host",
      "port",
      "auth",
      "cors",
      "tools",
    ]);
    const changedSettingsKeys = (
      previous: Record<string, any> | undefined,
      next: Record<string, any> | undefined
    ): string[] => {
      const keys = new Set([
        ...Object.keys(previous ?? {}),
        ...Object.keys(next ?? {}),
      ]);
      return [...keys].filter(
        (key) => !jsonEqual(previous?.[key], next?.[key])
      );
    };
    const applyPatchFileChange = async (): Promise<void> => {
      const nextPatch = (await readHarnessPatch(patchPath, log)) ?? {};
      const serialized = JSON.stringify(nextPatch);
      if (serialized === currentPatchSerialized) return;
      const previousPatch = patch ?? {};
      const applyCurrentPatch = async (
        targetPatch: HarnessPatch
      ): Promise<void> => {
        await applyHarnessPatch(
          {
            settings: targetPatch.settings,
            plugins: targetPatch.plugins,
            agentDefaultModel: targetPatch.agentDefaultModel,
          },
          { settings, loader, agentDefaultModel: defaultModels }
        );
      };
      const replacePromptSections = (targetPatch: HarnessPatch): void => {
        for (const dispose of patchPromptDisposers.splice(0)) {
          try {
            dispose();
          } catch {
            void 0;
          }
        }
        patchPromptDisposers = applyPatchPromptSections(targetPatch, prompts);
      };
      try {
        if (!jsonEqual(previousPatch.prompt, nextPatch.prompt)) {
          replacePromptSections(nextPatch);
        }
        await applyCurrentPatch(nextPatch);
        const changedSettings = changedSettingsKeys(
          previousPatch.settings,
          nextPatch.settings
        );
        const envChanged = changedSettings.filter((key) =>
          envDerivedSettings.has(key)
        );
        if (envChanged.length) {
          const reason = `Harness patch changed env-derived setting(s) ${envChanged.join(
            ", "
          )}; HARNESS__* configuration is boot-only and requires a restart`;
          loader.markRestartRequired(reason);
          log.warn(reason, { settings: envChanged });
        }
        const nextDefault = normalizeDefaultModelConfig(
          nextPatch.agentDefaultModel
        );
        if (nextDefault) {
          await applyAgentDefaultModelConfig(defaultModels, llm, nextDefault);
        }
        patch = nextPatch;
        currentPatchSerialized = serialized;
        log.info(`Applied harness patch overlay change from ${patchPath}`);
      } catch (error) {
        if (!jsonEqual(previousPatch.prompt, nextPatch.prompt)) {
          try {
            replacePromptSections(previousPatch);
          } catch {
            void 0;
          }
        }
        const pluginName = (error as { details?: { plugin?: unknown } })
          ?.details?.plugin;
        if (
          typeof pluginName === "string" &&
          pluginName.length > 0 &&
          loader.hasPlugin(pluginName)
        ) {
          try {
            await loader.recordWatcherError(pluginName, error);
          } catch {
            void 0;
          }
        }
        log.error(
          "Failed to apply harness patch overlay change",
          asHarnessError(
            error,
            "Failed to apply harness patch overlay change",
            "HarnessPatchError"
          )
        );
        throw error;
      }
    };
    try {
      stopPatchWatcher = patchWatcher.start({
        roots: [dirname(patchPath)],
        debounceMs: config.plugins.debounceMs,
        onFileChange: async (change) => {
          if (resolvePath(change.path) !== patchFile) return;
          await applyPatchFileChange();
        },
      });
      log.info("Enabled harness patch file watcher", {
        path: patchPath,
        debounceMs: config.plugins.debounceMs,
      });
    } catch (error) {
      log.error(
        "Failed to start the harness patch file watcher",
        asHarnessError(
          error,
          "Failed to start the harness patch file watcher",
          "PluginLoadError"
        )
      );
    }
  }

  // Explicit options and the command line win over the patch overlay. The
  // default-model registry is populated after plugin activation so a
  // contributed provider is already registered when it is selected.
  const defaultConfig = normalizeDefaultModelConfig(
    firstDefined(config.agentDefaultModel, patch?.agentDefaultModel)
  );
  if (defaultConfig) {
    await applyAgentDefaultModelConfig(defaultModels, llm, defaultConfig);
    log.info("Configured agent default model", {
      provider: defaultModels.defaultSelection?.provider,
      model: defaultModels.defaultSelection?.model,
      perAgent: Object.keys(defaultConfig.agents ?? {}).length,
    });
  }

  // After the persistence booted: the updates adapter must not take its place.
  const updateSources = Service.get<UpdateSourceService>("harness-update-sources");
  updateSources.adapter();
  const unregisterTaskSource = updateSources.register(
    new SessionTaskSource(
      {
        sessions,
        jobs: Service.get<HarnessJobService>("harness-jobs"),
        subagents: Service.get<SubagentService>("harness-subagents"),
        tasks: Service.get<TaskService>("harness-tasks"),
      },
      context
    )
  );
  const unregisterNoticeSource = updateSources.register(new NoticeSource(sse));
  const unregisterSessionSource = updateSources.register(
    new SessionSource({ sessions, bridge: sse }, context)
  );
  const unregisterWorkflowRunSource = updateSources.register(
    new WorkflowRunSource(
      Service.get<WorkflowService>("harness-workflows"),
      context
    )
  );
  const unregisterAgenticRunSource = updateSources.register(
    new AgenticRunSource(
      Service.get<AgenticRunService>("harness-agentic-runs"),
      context
    )
  );
  const columns = Service.get<BoardColumnService>("harness-board-columns");
  const unregisterBoardSource = updateSources.register(
    new BoardSource(Service.get<TaskService>("harness-tasks"), sse, columns)
  );
  const unregisterAgentConversationSource = updateSources.register(
    new AgentConversationSource(
      Service.get<TaskService>("harness-tasks"),
      Service.get<AgentProfileService>("harness-agent-profiles"),
      sessions,
      Service.get<EventBus>("harness-event-bus"),
      Service.get<WorkspaceRegistry>("harness-workspace-registry")
    )
  );
  const unregisterWorkspaceChecksSource = updateSources.register(
    new WorkspaceChecksSource(
      Service.get<TaskChecksService>("harness-task-checks"),
      Service.get<WorkspaceRegistry>("harness-workspace-registry")
    )
  );
  const unregisterProjectSource = updateSources.register(
    new ProjectSource(
      Service.get<ProjectService>("harness-projects"),
      Service.get<TaskChecksService>("harness-task-checks")
    )
  );
  const unregisterBudgetSource = updateSources.register(
    new BudgetSource(Service.get<EventBus>("harness-event-bus"))
  );
  const unregisterWorkflowsSource = updateSources.register(
    new WorkflowsSource(
      Service.get<WorkflowTriggerService>("harness-workflow-triggers"),
      Service.get<EventBus>("harness-event-bus")
    )
  );
  const taskFlow = Service.get<TaskFlowService>("harness-task-flow");
  const workflows = Service.get<WorkflowService>("harness-workflows");
  const workflowTriggers = Service.get<WorkflowTriggerService>(
    "harness-workflow-triggers"
  );
  const stopWorkflowTriggers = workflowTriggers.initialize(
    {
      workflows,
      projects: Service.get<ProjectService>("harness-projects"),
      schedules: () => ScheduleService.current(),
    },
    context
  );
  const stopWorkflowSchedule = ScheduleService.current().useWorkflows(
    {
      due: (input) => workflowTriggers.due(input, context),
      gateDue: (input) => workflows.gateDue(input, context),
    },
    context
  );
  const stopCardEvents = registerCardEvents(
    {
      tasks: Service.get<TaskService>("harness-tasks"),
      flow: taskFlow,
      columns,
      triggers: workflowTriggers,
    },
    context
  );
  const taskProfiles = Service.get<AgentProfileService>(
    "harness-agent-profiles"
  );
  const taskHierarchies = Service.get<AgentHierarchyService>(
    "harness-agent-hierarchies"
  );
  const stopColumns = columns.useContributed(() =>
    contributions.contributionsOfKind("boardColumn")
  );
  const stopColumnCatalog = bus.register<ContributionCatalogChange>(
    PLUGIN_CATALOG_CHANNEL,
    "emit",
    (change) => {
      const ids = change?.ids;
      const keys = [
        ...(ids?.added ?? []),
        ...(ids?.updated ?? []),
        ...(ids?.removed ?? []),
      ];
      if (keys.some((key) => key.includes(":boardColumn:"))) {
        columns.changed();
      }
    }
  );
  const stopTaskFlow = taskFlow.initialize({
    tasks: Service.get<TaskService>("harness-tasks"),
    runs: Service.get<AgenticRunService>("harness-agentic-runs"),
    profiles: taskProfiles,
    sessions: Service.get<SessionLogService>("harness-sessions"),
    hierarchies: taskHierarchies,
    permissions: Service.get<PermissionPresetService>("harness-permissions"),
    agents: Service.get<AgentLoopService>("harness-agents"),
    bus: Service.get<EventBus>("harness-event-bus"),
    checks: Service.get<TaskChecksService>("harness-task-checks"),
    interactions,
    workspace: Service.get<WorkspaceRegistry>("harness-workspace-registry"),
    workflows,
    projects: Service.get<ProjectService>("harness-projects"),
    archived: async (sessionId: string) => {
      try {
        return await Service.get<WorkspaceRegistry>(
          "harness-workspace-registry"
        ).isSessionArchived(sessionId);
      } catch {
        return false;
      }
    },
    consults:
      options.listens !== false && includesWebSurface(profile)
        ? Service.get<SubagentService>("harness-subagents")
        : undefined,
  });
  const pullRequestFollow = Service.get<PullRequestFollowService>(
    "harness-task-pull-requests"
  );
  const stopPullRequestFollow = pullRequestFollow.initialize({
    tasks: Service.get<TaskService>("harness-tasks"),
    flow: taskFlow,
  });
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  let recoveryStopped = false;
  const recoverTaskFlowAfterStart = async (): Promise<void> => {
    const owns = async (): Promise<{
      known: boolean;
      owned: boolean;
      staleMs: number;
    }> => {
      try {
        const schedules = ScheduleService.current();
        const owned = await schedules.ownsData();
        return { known: true, owned, staleMs: schedules.leaseStaleMs };
      } catch {
        return { known: false, owned: true, staleMs: 0 };
      }
    };
    const first = await owns();
    if (recoveryStopped) return;
    if (!first.known) {
      log.warn(
        "The data root owner could not be asked: the task flow does not recover after this start"
      );
      return;
    }
    if (!first.owned) {
      await new Promise<void>((resolve) => {
        recoveryTimer = setTimeout(() => {
          recoveryTimer = undefined;
          resolve();
        }, first.staleMs + 1000);
        recoveryTimer.unref?.();
      });
      if (recoveryStopped) return;
      const second = await owns();
      if (!second.known) {
        log.warn(
          "The data root owner could not be asked: the task flow does not recover after this start"
        );
        return;
      }
      if (!second.owned) {
        log.warn(
          "Another server owns this data root: the task flow does not recover after this start"
        );
        return;
      }
    }
    if (recoveryStopped) return;
    await workflows.recover();
    if (recoveryStopped) return;
    await workflowTriggers.start();
    if (recoveryStopped) return;
    try {
      await Service.get<TaskChecksService>("harness-task-checks").recover();
    } catch (error: unknown) {
      log.error(
        "Failed to recover the checks after the start",
        asHarnessError(
          error,
          "Failed to recover the checks after the start",
          "TaskRecoveryError"
        )
      );
    }
    if (recoveryStopped) return;
    await taskFlow.recover();
    if (recoveryStopped) return;
    await pullRequestFollow.begin();
    await app
      .get(ProjectActionsService, { strict: false })
      .recover(context);
  };
  const stopTeamSkills = taskProfiles.useTeamSkills((sessionId, ...args) =>
    taskFlow.skillsOf(sessionId, ...args)
  );
  const stopTeamInUse = taskHierarchies.useInUse((teamId, ...args) =>
    taskFlow.teamAtWork(teamId, ...args)
  );
  // The settings it reads are of a plugin, and what a page shows is known by the updates: it starts after both.
  const autoArchive = Service.get<SessionAutoArchiveService>("harness-session-auto-archive");
  const stopAutoArchiveKeep = autoArchive.useKeep((sessionId, ...args) =>
    taskFlow.hasOpenTask(sessionId, ...args)
  );
  const stopAutoArchive = autoArchive.start(
    { directory: asFsStore(adapter)?.getStoragePath() },
    context
  );
  const boardSync = Service.get(
    "harness-board-sync"
  ) as unknown as BoardSyncService;
  const stopBoardSync = boardSync.start(context);
  const stopTicketEvents = registerTicketEvents(
    { sync: boardSync, triggers: workflowTriggers },
    context
  );
  const subscriptions = new UpdateSubscriptions(updateSources);

  const module = createHarnessServerModule({
    decaf,
    flavour: adapter.flavour,
    includeWeb: includesWebSurface(profile),
    controllerExposure,
    controllerFilter: (model) => !pluginOwnedModels.has(model),
    extraControllers,
    contributions,
    updates: subscriptions,
  });
  const port = config.port;
  const host = config.host;
  const corsOrigins = envStringArray(env.harness.cors.origins);
  const authToken = (env.harness.auth?.token ?? "").trim();
  configureAccountDoor({ host, token: authToken });
  const accountGate = createAccountGate(authToken);
  const hostGuard = createHostGuard(host, corsOrigins);
  const restAuthGuard = createRestAuthGuard(host, authToken);

  const app = await NestFactory.create<NestExpressApplication>(module, {
    logger: false,
    bodyParser: false,
  });
  resolveBudget(app.get(BudgetService, { strict: false }));
  resolveReports(app.get(CostReportService, { strict: false }));
  const budgetWatch = app.get(BudgetWatch, { strict: false });
  budgetWatch.start();
  unwinders.push(() => budgetWatch.stop());
  app.useGlobalGuards(new RemotePolicyGuard());
  // The one remote-access decision is applied at the door of every request: a full
  // device is the person at this computer, so every guard and local-only rule sees
  // the same visitor access; a limited device keeps the remote peer address.
  app.use((req: any, _res: any, next: (error?: unknown) => void) => {
    const visitor = remoteVisitorOf(req);
    if (visitor && remoteAccessOf(visitor) === "full") exposeLocalPeer(req);
    runWithRemoteVisitor(visitor, () => next());
  });
  // The account gate runs before every other check, the attachment pre-check
  // included: it reads the session cookie, marks a valid session and answers
  // 503 when the account record exists and cannot be read.
  app.use(accountGate);
  // The attachment upload carries up to 20 MiB of file (about 27 MB of base64
  // JSON) and checks Host, Origin and authentication before the body is read;
  // every other route keeps the 2 MB JSON parser. Branding uploads travel as
  // JSON base64 (a 512 KB logo is about 700 KB of base64). The public webhook
  // ingress keeps its raw body so the plugin can bound it and verify the
  // signature over the exact bytes.
  app.use((req: any, res: any, next: (error?: unknown) => void) => {
    if (!isAttachmentUploadRequest(req) && !isPromptStudioImportRequest(req)) {
      next();
      return;
    }
    hostGuard(req, res, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      restAuthGuard(req, res, next);
    });
  });
  const jsonParserType = (req: any): boolean =>
    !isWebhookIngressRequest(req?.method, req?.url) &&
    isJsonContentType(String(req?.headers?.["content-type"] ?? ""));
  app.useBodyParser("json", {
    limit: "27mb",
    type: (req: any) => isAttachmentUploadRequest(req) && jsonParserType(req),
  });
  app.useBodyParser("json", {
    limit: "21mb",
    type: (req: any) => isPromptStudioImportRequest(req) && jsonParserType(req),
  });
  app.useBodyParser("json", {
    limit: "2mb",
    type: (req: any) =>
      !isAttachmentUploadRequest(req) && !isPromptStudioImportRequest(req) && jsonParserType(req),
  });
  app.useBodyParser("urlencoded", {
    extended: true,
    limit: "2mb",
    type: (req: any) =>
      !isWebhookIngressRequest(req?.method, req?.url) &&
      /^application\/x-www-form-urlencoded\b/i.test(
        String(req?.headers?.["content-type"] ?? "")
      ),
  });
  const moduleRef = app.get(ModuleRef, { strict: false });
  app.useGlobalFilters(new HarnessExceptionFilter(moduleRef));
  pluginHttp.setResolver((token) => {
    try {
      const resolved = moduleRef.get(token, { strict: false });
      if (typeof resolved !== "undefined") return resolved;
    } catch {
      // Fall through to decaf service resolution.
    }
    if (
      typeof token === "string" ||
      typeof token === "symbol" ||
      typeof token === "function"
    ) {
      try {
        return Service.get(token as any);
      } catch {
        return undefined;
      }
    }
    return undefined;
  });
  if (!isLoopbackHostname(host.trim().toLowerCase()) && !authToken) {
    log.warn(
      "Harness is bound to a non-loopback host without HARNESS__AUTH__TOKEN; REST and live event streams will reject every request"
    );
  }
  // The remote entry forwards to this application in the same process: REST requests
  // straight into the Nest handler, upgrades into the updates door of the HTTP server.
  const remoteEntry = Service.get<RemoteEntry>("harness-remote-entry");
  const expressApp = app.getHttpAdapter().getInstance();
  const mainHttpServer = app.getHttpServer();
  const forwardToApp = {
    request: (request: IncomingMessage, response: ServerResponse) => {
      (expressApp as unknown as (req: unknown, res: unknown) => void)(request, response);
    },
    upgrade: (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      mainHttpServer.emit("upgrade", request, socket, head);
    },
  };
  remoteEntry.attach(forwardToApp);
  const localPage = Service.get<LocalPage>("harness-local-page");
  localPage.attach(forwardToApp);
  const hostConfig = resolveHostConfig();
  // The pre-router plugin middleware authenticates its own routes because the
  // REST guard exempts `/host` and hands it to the Nest host controllers. It
  // accepts the harness auth token (and the host token, which the host surface
  // already honours) plus the desktop session secret for the `/host` surface.
  pluginAuth.tokens = unique(
    [authToken, hostConfig.token].filter(
      (value): value is string => value.trim().length > 0
    )
  );
  pluginAuth.desktopSecret = hostConfig.desktopSecret;
  pluginAuth.required =
    pluginAuth.tokens.length > 0 ||
    !isLoopbackHostname(host.trim().toLowerCase());
  pluginAuth.accountExists = () => accountExists();
  const streams = createStreamDrain();
  app.use(streams.middleware);
  app.use(hostGuard);
  // CORS is registered before the auth guards so the express `cors` middleware
  // answers preflight `OPTIONS` for every surface, including the live event
  // streams, without each guard having to special-case it. The Host guard stays
  // first because it is the DNS-rebinding and CSRF fence, and it also sees
  // `OPTIONS`. The authenticated request that follows the preflight still
  // passes both auth guards.
  // `credentials` for the listed origins: decaf's event client always sends `include`.
  // `exposedHeaders`: a cross-origin page (the dev UI on another port) may read the download
  // file name of an export route, which the server sends in `Content-Disposition`.
  app.enableCors(
    corsOrigins.length
      ? {
          origin: corsOrigins,
          credentials: true,
          exposedHeaders: ["Content-Disposition"],
        }
      : { origin: false }
  );
  app.use(restAuthGuard);
  app.use(createStreamAuthGuard(host, authToken));
  // Registered after the CORS, host, and auth middleware but before the Nest
  // router initializes on listen(). Runtime plugin routes therefore inherit
  // `Access-Control-Allow-Origin` and the same host/auth gates as controller
  // routes, while disabled plugin routes still answer 404 and enabled runtime
  // routes resolve without a restart.
  app.use(pluginHttp.middleware);
  const sources = createSourceRules(host, corsOrigins);
  const door = new UpdatesDoor({
    updates: includesWebSurface(profile)
      ? new WebSocketUpdates({
          sources: updateSources,
          subscriptions,
          tokenAllowed: createTokenRule(host, authToken),
          tokenAccepted: (provided) =>
            authToken.length > 0 && tokensMatch(provided ?? "", authToken),
        })
      : undefined,
    hostAllowed: sources.host,
    originAllowed: sources.origin,
    visitorOf: (request) => remoteVisitorOf(request),
    account: { resolve: (request) => resolveRequestAccount(request) },
  });
  door.attach(app.getHttpServer());
  // No `enableShutdownHooks()`: its signal handler kills the process as soon as
  // Nest closed, cutting the plugin unwinds of `close()`. The hosts that boot a
  // server handle the signals and call `close()`: see `closeOnSignal`.

  const server: HarnessServer = {
    app,
    adapter,
    sessions,
    settings,
    loader,
    pluginWatcher,
    ...(patchWatcher ? { patchWatcher } : {}),
    pluginHttp,
    contributions,
    sse,
    profile,
    port,
    host,
    config,
    defaultModel: defaultModels,
    routes(): ServerRoute[] {
      const express = listExpressRoutes(app.getHttpAdapter().getInstance());
      const plugin = pluginHttp
        .describeRoutes()
        .filter((route) => route.enabled)
        .map((route) => ({ method: route.method.toUpperCase(), path: route.path }));
      return [
        ...new Map(
          [...express, ...plugin].map((route) => [`${route.method} ${route.path}`, route])
        ).values(),
      ].sort(
        (left, right) =>
          left.path.localeCompare(right.path) || left.method.localeCompare(right.method)
      );
    },
    async listen(): Promise<HarnessServer> {
      Service.get<ApprovalAccessService>(APPROVAL_ACCESS_SERVICE_KEY).bind(host);
      await app.listen(port, host);
      const address = app.getHttpServer().address();
      listeningPort = typeof address === "object" && address !== null ? address.port : port;
      if (config.localPage) {
        try {
          const handle = await localPage.open({
            app: forwardToApp,
          });
          listeningPort = handle.port;
          server.port = listeningPort;
        } catch (error) {
          await app.close().catch(() => undefined);
          throw error;
        }
      }
      detachSurface ??= interactions.attachSurface();
      log.info(`Harness server listening on http://${host}:${listeningPort}`, {
        profile: profile.name,
      });
      void recoverTaskFlowAfterStart().catch((error: unknown) => {
        log.error(
          "Failed to recover the task flow after the start",
          asHarnessError(
            error,
            "Failed to recover the task flow after the start",
            "TaskRecoveryError"
          )
        );
      });
      return server;
    },
    async close(): Promise<void> {
      stopTicketEvents();
      endDirectoryPickers();
      await stopBoardSync();
      recoveryStopped = true;
      if (recoveryTimer) {
        clearTimeout(recoveryTimer);
        recoveryTimer = undefined;
      }
      await homeLease?.release().catch(() => undefined);
      homeLease = undefined;
      await stopAutoArchive();
      streams.drain();
      try {
        await Service.get<LocalPage>("harness-local-page").closeAll();
      } catch {
        // A missing local page must not block server shutdown.
      }
      try {
        await Service.get<RemoteEntry>("harness-remote-entry").closeAll();
      } catch {
        // A missing remote entry must not block server shutdown.
      }
      // Before the plugins stop: a page that lost its socket opens its streams
      // again, one that was told its stream is gone does not.
      door.close();
      try {
        Service.get<AccountService>("harness-account").dispose();
      } catch {
        // No account service in this boot: nothing to dispose.
      }
      // The commands and the answers of the running turns end first, while the log can still be written.
      await agentsBase.closeTurns();
      // A plugin that waits for its turns must not wait for a person.
      await interactions.stop();
      stopPluginWatcher?.();
      stopPluginWatcher = undefined;
      stopPatchWatcher?.();
      stopPatchWatcher = undefined;
      try {
        await pluginWatcher.whenIdle();
      } catch {
        // watcher drain failures must not block server shutdown
      }
      try {
        await patchWatcher?.whenIdle();
      } catch {
        // watcher drain failures must not block server shutdown
      }
      for (const dispose of patchPromptDisposers.splice(0)) {
        try {
          dispose();
        } catch {
          void 0;
        }
      }
      // Nothing new starts once the doors and watchers are closed; what an
      // unawaited dispatch had already begun ends here, bounded, while the
      // services and plugins it uses are still up.
      try {
        const idle = await bus.whenIdle(EVENT_BUS_IDLE_WAIT_MS);
        if (!idle) {
          log.warn("Event handlers were still running when the server stopped", {
            pending: bus.pendingDispatches(),
          });
        }
      } catch (error: unknown) {
        log.warn("Failed to wait for running event handlers at shutdown", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      const stopDeadline = Date.now() + PLUGIN_STOP_BUDGET_MS;
      try {
        await loader.stopAllForShutdown(PLUGIN_STOP_BUDGET_MS);
      } catch (error) {
        log.error(
          "Failed to unwind plugins during shutdown",
          asHarnessError(error, "Failed to unwind plugins", "PluginUnloadError")
        );
      }
      while (unwinders.length) {
        const remaining = stopDeadline - Date.now();
        if (remaining <= 0) {
          // Out of the one plugin stop budget: start what is left detached
          // so no collector drops it, but do not wait past the budget.
          for (const disposer of unwinders.splice(0)) {
            try {
              void Promise.resolve()
                .then(() => disposer())
                .catch((error: unknown) => {
                  try {
                    const detail = redactSecrets(describeError(error));
                    log.error(
                      `Harness bundle effect failed after detach: ${detail}`,
                      new HarnessError(
                        `Bundle unwind failed after detach: ${detail}`,
                        "BundleUnloadError"
                      )
                    );
                  } catch {
                    // Diagnostic failures must never stop shutdown.
                  }
                });
            } catch {
              // A synchronous throw from a detached disposer is ignored too.
            }
          }
          log.error(
            "Harness bundle stop budget exhausted",
            new HarnessError(
              "Bundle unwind exceeded the plugin stop budget",
              "BundleUnloadError"
            )
          );
          break;
        }
        try {
          await disposeBundleEffect(unwinders.pop()!, remaining);
        } catch (error) {
          try {
            const detail = redactSecrets(describeError(error));
            log.error(
              "Failed to unwind a harness bundle effect",
              new HarnessError(
                `Bundle unwind failed: ${detail}`,
                "BundleUnloadError"
              )
            );
          } catch {
            // Diagnostic failures must never abort the remaining bundle unwinds.
          }
        }
      }
      unregisterTaskSource();
      unregisterNoticeSource();
      unregisterSessionSource();
      unregisterWorkflowRunSource();
      unregisterAgenticRunSource();
      unregisterBoardSource();
      unregisterAgentConversationSource();
      unregisterWorkspaceChecksSource();
      unregisterProjectSource();
      unregisterBudgetSource();
      unregisterWorkflowsSource();
      stopCardEvents();
      stopWorkflowSchedule();
      stopWorkflowTriggers();
      stopTeamInUse();
      stopTeamSkills();
      stopAutoArchiveKeep();
      stopPullRequestFollow();
      stopTaskFlow();
      stopColumnCatalog();
      stopColumns();
      updateSources.stop();
      while (coreSeamCleanups.length) {
        try {
          coreSeamCleanups.pop()!();
        } catch (error) {
          log.error(
            "Failed to clean up a core seam",
            asHarnessError(error, "Failed to clean up a core seam", "SeamCleanupError")
          );
        }
      }
      try {
        registry.clearSeams();
      } catch {
        // Registry teardown must not abort server close.
      }
      try {
        contributions.dispose();
      } catch (error) {
        log.error(
          "Failed to dispose the plugin contribution catalog",
          asHarnessError(
            error,
            "Contribution catalog dispose failed",
            "PluginUnloadError"
          )
        );
      }
      const bound = setTimeout(
        () => app.getHttpServer().closeAllConnections(),
        CLOSE_GRACE_MS
      );
      try {
        await app.close();
      } finally {
        clearTimeout(bound);
      }
      log.info("Harness server stopped");
    },
  };

  return server;
}

/**
 * @description Boot the harness server and start listening
 * @param {HarnessBootstrapOptions} [options] - bootstrap overrides.
 * @return {Promise<HarnessServer>} the listening server.
 * @function startHarnessServer
 * @category Server
 */
export async function startHarnessServer(
  options: HarnessBootstrapOptions = {}
): Promise<HarnessServer> {
  const server = await bootstrapHarnessServer(options);
  return server.listen();
}

/**
 * @description Awaits one harness bundle disposer within the shared stop budget
 * @summary Races the bundle `EffectDisposer` against the remaining plugin stop
 * budget and clears the timer when the disposer settles. A timeout rejects with
 * an `Error` that `HarnessServer.close()` secret-redacts and logs before
 * continuing with the remaining bundle unwinds.
 * @param {EffectDisposer} disposer - Sync or async bundle disposer to await.
 * @param {number} timeoutMs - Remaining milliseconds from the one plugin stop budget.
 * @return {Promise<void>} Resolves when the disposer settles; rejects on disposer error or timeout.
 * @function disposeBundleEffect
 * @category Server
 */
async function disposeBundleEffect(
  disposer: EffectDisposer,
  timeoutMs: number
): Promise<void> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("Disposer timed out: plugin stop budget exhausted");
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => disposer()),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(`Disposer timed out after ${timeoutMs}ms`)
            ),
          timeoutMs
        );
        (timer as { unref?: () => void }).unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * @description Registers one harness bundle and collects its effect disposers
 * @summary Runs `bundle.register` against a context whose `effect` collector
 * captures sync or async disposers into a local list (ignoring optional effect
 * diagnostics metadata), then appends them to the shared `unwinders` stack only
 * after registration succeeds. On server close the stack is popped in reverse
 * registration order and each disposer is awaited through
 * {@link disposeBundleEffect}; failures are secret-redacted and logged safely
 * without aborting the remaining unwinds.
 * @param {HarnessBundle} bundle - Bundle to register.
 * @param {BundleContext} base - Context surface provided by the server.
 * @param {Array<EffectDisposer>} unwinders - Shared stack that receives the bundle's disposers.
 * @return {Promise<void>} Resolves once registration completes.
 * @function registerBundle
 * @category Server
 */
async function registerBundle(
  bundle: HarnessBundle,
  base: BundleContext,
  unwinders: Array<EffectDisposer>
): Promise<void> {
  const disposers: Array<EffectDisposer> = [];
  const collector: BundleContext = {
    ...base,
    effect: (disposer: EffectDisposer) => disposers.push(disposer),
  };
  await bundle.register(collector);
  unwinders.push(...disposers);
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/**
 * @description Discover built plugin packages to load from compiled source in place
 * @summary Scans a folder whose children are plugin packages (the harness
 * `plugins/*` build output) and returns the children that declare a
 * `decaf.plugin` manifest with an already-built entrypoint, except the ones
 * marked `reference` (examples to copy). This is the
 * compiled-source loading path and is deliberately named for plugin packages,
 * not "workspaces": a harness workspace is a folder on disk that an agent can
 * browse, and it has nothing to do with npm workspaces or this discovery.
 * @param {string} root - folder containing built plugin package folders.
 * @return {Promise<string[]>} directories that can load in place.
 */
export async function compiledSourcePluginDirs(root: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const directories: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const directory = join(root, entry.name);
    try {
      const manifest = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8")
      ) as Record<string, any>;
      const plugin = manifest?.decaf?.plugin;
      if (!plugin || typeof plugin !== "object") continue;
      if (plugin.reference === true) continue;
      const declared = Array.isArray(plugin.bundles)
        ? plugin.bundles.filter((value: unknown) => typeof value === "string")
        : [];
      const candidates: string[] = declared.length
        ? declared
        : [plugin.entry ?? manifest.main].filter(
            (value: unknown): value is string => typeof value === "string"
          );
      if (!candidates.length) continue;
      let built = false;
      for (const candidate of candidates) {
        try {
          await stat(join(directory, candidate));
          built = true;
          break;
        } catch {
          // keep probing the remaining declared entrypoints
        }
      }
      if (built) directories.push(directory);
    } catch {
      // a package without a readable manifest is not a local plugin build
    }
  }
  return directories;
}
