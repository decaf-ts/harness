/**
 * @module harness-agents/backend/contracts
 * @description Service keys, the approval-mode presets and the small shapes the backend uses of the core.
 * @summary Written here because a built plugin cannot import the core: the plugin reaches the core
 * services by key through `Service.get` and declares only the few members it calls.
 */
import { InternalError } from "@decaf-ts/db-decorators";
import {
  remoteVisitorIsLimited,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchRequest,
  AgentTestBenchResult,
  CreateAgentProfileRequest,
  UpdateAgentProfileRequest,
} from "@decaf-ts/harness/shared";

/** Service key of the agent profiles (`AgentProfileService` in the core). */
export const AGENT_PROFILE_SERVICE_KEY = "harness-agent-profiles";

/** Service key of the team runs (`AgenticRunService` in the core). */
export const AGENTIC_RUN_SERVICE_KEY = "harness-agentic-runs";

/** Service key of the tool registry (`ToolRegistry` in the core). */
export const TOOL_REGISTRY_SERVICE_KEY = "harness-tools";

/** Service key of the approval presets (`PermissionPresetService` in the core). */
export const PERMISSION_PRESET_SERVICE_KEY = "harness-permissions";

/** Service key of the settings of this plugin. */
export const AGENTS_SETTINGS_SERVICE_KEY = "harness-agents-settings";

/**
 * @description Approval preset of each mode an agent may carry
 * @summary Mirror of `PERMISSION_MODE_PRESETS` of the core, which a built plugin cannot import.
 * @const AGENT_APPROVAL_MODE_PRESETS
 * @category Plugins
 */
export const AGENT_APPROVAL_MODE_PRESETS = {
  agent: "ask",
  edits: "workspace-write",
  auto: "auto",
  full: "danger-full-access",
} as const;

/**
 * @description Name prefixes of the tools that delegate to another conversation
 * @summary The delegates of a team run are offered by the run itself, never by the roster a screen
 * lists. Mirror of the list of `AgentLoopService` in the core, which a built plugin cannot import.
 * @const AGENT_DELEGATION_TOOL_PREFIXES
 * @category Plugins
 */
export const AGENT_DELEGATION_TOOL_PREFIXES = [
  "subagent_",
  "pstack_",
  "team_",
  "agent_delegate_",
] as const;

/**
 * @description Whether a tool delegates to another conversation
 * @param {string} name - the canonical tool name.
 * @return {boolean} true when the name has a delegation prefix.
 * @function isAgentDelegationTool
 * @category Plugins
 */
export function isAgentDelegationTool(name: string): boolean {
  return AGENT_DELEGATION_TOOL_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/**
 * @description Refuse a route of the plugin to a limited remote device
 * @summary A limited device is refused in plain words, independently of the route list, as the
 * general settings do for a write: these routes stay on the computer.
 * @param {ApprovalAccessHeaders} [headers] - the request headers; carry the admitted visitor.
 * @return {void}
 * @throws {InternalError} `403` `ComputerOnlyError` for a limited device.
 * @function assertAgentsComputerOnly
 * @category Plugins
 */
export function assertAgentsComputerOnly(
  headers?: ApprovalAccessHeaders
): void {
  const visitor = remoteVisitorOf({
    headers: (headers ?? {}) as Record<string | symbol, unknown>,
  });
  if (remoteVisitorIsLimited(visitor)) {
    throw new InternalError(
      "This route is not open to a remote device",
      "ComputerOnlyError",
      403
    );
  }
}

/**
 * @description What the agents controller calls of the agent profile service
 * @interface AgentProfileServiceLike
 * @category Plugins
 */
export interface AgentProfileServiceLike {
  list(...args: unknown[]): Promise<AgentProfileView[]>;
  getStored(id: string, ...args: unknown[]): Promise<AgentProfileView>;
  create(
    body: CreateAgentProfileRequest,
    ...args: unknown[]
  ): Promise<AgentProfileView>;
  update(
    id: string,
    body: UpdateAgentProfileRequest,
    ...args: unknown[]
  ): Promise<AgentProfileView>;
  remove(id: string, ...args: unknown[]): Promise<void>;
  publish(id: string, ...args: unknown[]): Promise<AgentProfileVersionView>;
  versionsOf(
    id: string,
    ...args: unknown[]
  ): Promise<AgentProfileVersionView[]>;
  getVersion(
    id: string,
    revision: number,
    ...args: unknown[]
  ): Promise<AgentProfileVersionView>;
  restore(
    id: string,
    revision: number,
    ...args: unknown[]
  ): Promise<AgentProfileView>;
  testBench(
    id: string,
    body: AgentTestBenchRequest,
    overrides: Record<string, unknown>,
    ...args: unknown[]
  ): Promise<AgentTestBenchResult>;
  configureTestBenchLimits(limits: {
    windowMs?: number;
    maxCalls?: number;
    maxSpend?: number;
  }): void;
}

/**
 * @description What the plugin calls of the approval presets service
 * @interface PermissionPresetServiceLike
 * @category Plugins
 */
export interface PermissionPresetServiceLike {
  assertPresetAllowedForDevice(preset: string, device?: boolean): void;
  widerThanDefault(preset: string): boolean;
}

/**
 * @description What the plugin calls of the human approval access service
 * @interface ApprovalAccessServiceLike
 * @category Plugins
 */
export interface ApprovalAccessServiceLike {
  verify(headers?: ApprovalAccessHeaders): Promise<unknown>;
}

/**
 * @description One tool definition the roster lists
 * @interface AgentToolDefinition
 * @category Plugins
 */
export interface AgentToolDefinition {
  name: string;
  description: string;
}

/**
 * @description What the plugin calls of the tool registry
 * @interface ToolRegistryLike
 * @category Plugins
 */
export interface ToolRegistryLike {
  list(...args: unknown[]): AgentToolDefinition[];
}

/**
 * @description Limits the plugin sends to the team runs
 * @interface AgenticRunLimits
 * @category Plugins
 */
export interface AgenticRunLimits {
  maxDepth?: number;
  maxChildren?: number;
  maxSteps?: number;
  maxTokens?: number;
  maxOutputTokens?: number;
}

/**
 * @description What the plugin calls of the team run service
 * @interface AgenticRunServiceLike
 * @category Plugins
 */
export interface AgenticRunServiceLike {
  initialize(deps: AgenticRunLimits, ...args: unknown[]): () => void;
}
