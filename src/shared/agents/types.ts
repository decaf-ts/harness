/**
 * @module shared/agents/types
 * @description Contracts of the agent roster shared by the server, plugins and the frontend.
 * @summary Pure TypeScript only: no `node:*`, Nest or Angular imports. Holds the view,
 * request and runtime types of an agent profile plus the snapshot frozen in each published
 * version.
 */
import type { AgentRuleChoice } from "@decaf-ts/harness-plugin-sdk/shared/agents";

/**
 * @description Reply style of an agent
 * @summary `conversational` adds the paragraph of {@link AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT}
 * to the system text; absent means no special style.
 * @typedef {("conversational")} AgentReplyStyle
 * @category Agents
 */
export type AgentReplyStyle = "conversational";

/**
 * @description How the `tools` list of an agent is read
 * @summary `all` offers every registered tool, `except` every one but the listed, `only`
 * the listed ones. A row stored before this field reads `only`.
 * @typedef {("all"|"except"|"only")} AgentToolsMode
 * @category Agents
 */
export type AgentToolsMode = "all" | "except" | "only";

/**
 * @description Approval mode applied to a conversation of the agent
 * @summary Same names as the composer modes (`agent`, `edits`, `auto`, `full`); absent
 * follows the default of the server.
 * @typedef {("agent"|"edits"|"auto"|"full")} AgentApprovalMode
 * @category Agents
 */
export type AgentApprovalMode = "agent" | "edits" | "auto" | "full";

/**
 * @description Publication state of an agent profile
 * @summary `draft` when nothing was published, `published` when the draft equals the
 * published version and `changed` when the draft differs from it.
 * @typedef {("draft"|"changed"|"published")} AgentProfileState
 * @category Agents
 */
export type AgentProfileState = "draft" | "changed" | "published";

/**
 * @description Why and since when a person paused an agent
 * @interface AgentPause
 * @category Agents
 */
export interface AgentPause {
  /** Up to 500 characters; may be empty. */
  reason: string;
  /** Epoch ms. */
  since: number;
}

/**
 * @description One provider and model pair that can serve a call
 * @interface AgentModelRoute
 * @category Agents
 */
export interface AgentModelRoute {
  /** Provider id. */
  provider: string;
  /** Model id. */
  model: string;
}

/**
 * @description Frozen content of an agent profile
 * @summary Captured on publish and stored on an {@link AgentProfileVersion}. Missing
 * fields are filled by `fillAgentProfile` before the content is compared.
 * @interface AgentProfileSnapshot
 * @category Agents
 */
export interface AgentProfileSnapshot {
  name: string;
  role?: string;
  description?: string;
  persona: string;
  replyStyle?: AgentReplyStyle;
  provider?: string;
  model: string;
  cheapProvider?: string;
  cheapModel?: string;
  fallbackProvider?: string;
  fallbackModel?: string;
  reasoningEffort?: string;
  maxTokens?: number;
  toolsMode?: AgentToolsMode;
  tools: string[];
  skills?: string[];
  approvalMode?: AgentApprovalMode;
  useMemory?: boolean;
  projectInstructions?: boolean;
  /** Whether the agent may ask for a change of code with `task_code`; absent falls back to the team rules. */
  askCode?: boolean;
  /** Absolute folder read for the instructions of the agent; absent reads none. */
  instructionsFolder?: string;
  /** File of the folder read after the persona; absent reads `AGENTS.md`. */
  instructionsFile?: string;
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  /** What differs from the default rules: the Global rules refused and the other rules taken; absent reads the defaults. */
  rules?: AgentRuleChoice;
}

/**
 * @description Loose shape accepted by `fillAgentProfile`
 * @summary A stored row, a version snapshot or a request before validation: every field
 * optional so older rows without the newer columns can be read.
 * @interface AgentProfileFillInput
 * @category Agents
 */
export interface AgentProfileFillInput {
  name?: string;
  role?: string;
  description?: string;
  persona?: string;
  replyStyle?: string;
  provider?: string;
  model?: string;
  cheapProvider?: string;
  cheapModel?: string;
  fallbackProvider?: string;
  fallbackModel?: string;
  reasoningEffort?: string;
  maxTokens?: number;
  toolsMode?: string;
  tools?: string[];
  skills?: string[];
  approvalMode?: string;
  useMemory?: boolean;
  projectInstructions?: boolean;
  /** Whether the agent may ask for a change of code with `task_code`; absent falls back to the team rules. */
  askCode?: boolean;
  /** Absolute folder read for the instructions of the agent; absent reads none. */
  instructionsFolder?: string;
  /** File of the folder read after the persona; absent reads `AGENTS.md`. */
  instructionsFile?: string;
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  rules?: unknown;
}

/**
 * @description What an agent is when it runs
 * @summary The one answer callers ask for from `AgentProfileService.runtimeOf`: the
 * published version, or the draft when there is none, with an empty route resolved to the
 * default of the application at that moment.
 * @interface AgentRuntime
 * @category Agents
 */
export interface AgentRuntime {
  agentId: string;
  /** Name of the agent, for a roster of the agents another agent may call. */
  name?: string;
  /** Role of the agent, for a roster of the agents another agent may call. */
  role?: string;
  /** Description of the agent, for a roster of the agents another agent may call. */
  description?: string;
  /** Raw persona text, for a place in a team that shows the agent parts. */
  persona?: string;
  /** Raw notes text, for a place in a team that shows the agent parts. */
  memory?: string;
  /** Raw handoff text, for a place in a team that shows the agent parts. */
  handoff?: string;
  /** Stored agent settings, for the delegation defaults of an older row. */
  settings?: Record<string, any>;
  /** The choice of rules the prompt asks the rule owner for. */
  rules: AgentRuleChoice;
  revision?: number;
  systemPrompt: string;
  route: AgentModelRoute;
  reserves: AgentModelRoute[];
  effort?: string;
  maxTokens?: number;
  toolsMode: AgentToolsMode;
  tools: string[];
  skills: string[];
  approvalMode?: AgentApprovalMode;
  useMemory: boolean;
  projectInstructions: boolean;
  /** Whether the agent may ask for a change of code; absent means the team rules decide. */
  askCode?: boolean;
  /** Absolute folder read for the instructions of the agent; absent reads none. */
  instructionsFolder?: string;
  /** File of the folder read after the persona; absent reads `AGENTS.md`. */
  instructionsFile?: string;
}

/**
 * @description Request body for creating an agent profile
 * @summary `name` is required; every other field is optional. Provider and model are
 * stored in pairs (both or neither); an empty pair means the default of the application
 * at run time. `avatar` is not accepted.
 * @interface CreateAgentProfileRequest
 * @category Agents
 */
export interface CreateAgentProfileRequest {
  name: string;
  role?: string;
  description?: string;
  department?: string;
  persona?: string;
  replyStyle?: AgentReplyStyle;
  provider?: string;
  model?: string;
  cheapProvider?: string;
  cheapModel?: string;
  fallbackProvider?: string;
  fallbackModel?: string;
  reasoningEffort?: string;
  maxTokens?: number;
  toolsMode?: AgentToolsMode;
  tools?: string[];
  skills?: string[];
  approvalMode?: AgentApprovalMode;
  useMemory?: boolean;
  projectInstructions?: boolean;
  /** Whether the agent may ask for a change of code with `task_code`; absent falls back to the team rules; `null` clears it. */
  askCode?: boolean | null;
  /** Absolute folder read for the instructions of the agent; `null` clears it. */
  instructionsFolder?: string | null;
  /** File of the folder read after the persona; `null` clears it. */
  instructionsFile?: string | null;
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  rules?: AgentRuleChoice;
}

/**
 * @description Request body for patching an agent profile
 * @summary Every field is optional; omitted fields keep their stored value. Same
 * validation and pairs as {@link CreateAgentProfileRequest}.
 * @interface UpdateAgentProfileRequest
 * @category Agents
 */
export interface UpdateAgentProfileRequest {
  name?: string;
  role?: string;
  description?: string;
  department?: string;
  persona?: string;
  replyStyle?: AgentReplyStyle;
  provider?: string;
  model?: string;
  cheapProvider?: string;
  cheapModel?: string;
  fallbackProvider?: string;
  fallbackModel?: string;
  reasoningEffort?: string;
  maxTokens?: number;
  toolsMode?: AgentToolsMode;
  tools?: string[];
  skills?: string[];
  approvalMode?: AgentApprovalMode;
  useMemory?: boolean;
  projectInstructions?: boolean;
  /** Whether the agent may ask for a change of code with `task_code`; absent falls back to the team rules; `null` clears it. */
  askCode?: boolean | null;
  /** Absolute folder read for the instructions of the agent; `null` clears it. */
  instructionsFolder?: string | null;
  /** File of the folder read after the persona; `null` clears it. */
  instructionsFile?: string | null;
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  rules?: AgentRuleChoice;
}

/**
 * @description Serialised agent profile returned by the service and the API
 * @summary Projection of an `AgentProfile` row with its publication state, call name and
 * revision bookkeeping. Fields added after the first version are optional so existing
 * callers that build a view literal keep compiling; the service always sets them.
 * @interface AgentProfileView
 * @category Agents
 */
export interface AgentProfileView {
  id: string;
  name: string;
  role?: string;
  description?: string;
  department?: string;
  avatar?: Record<string, unknown>;
  persona: string;
  replyStyle?: AgentReplyStyle;
  provider?: string;
  model: string;
  cheapProvider?: string;
  cheapModel?: string;
  fallbackProvider?: string;
  fallbackModel?: string;
  reasoningEffort?: string;
  maxTokens?: number;
  toolsMode?: AgentToolsMode;
  tools: string[];
  skills?: string[];
  approvalMode?: AgentApprovalMode;
  useMemory?: boolean;
  projectInstructions?: boolean;
  /** Whether the agent may ask for a change of code with `task_code`; absent falls back to the team rules. */
  askCode?: boolean;
  /** Absolute folder read for the instructions of the agent; absent reads none. */
  instructionsFolder?: string;
  /** File of the folder read after the persona; absent reads `AGENTS.md`. */
  instructionsFile?: string;
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
  /** The pause of the agent, when a person paused it. */
  paused?: AgentPause;
  rules?: AgentRuleChoice;
  revision: number;
  publishedRevision?: number;
  state?: AgentProfileState;
  callName?: string;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

/**
 * @description Serialised published agent profile version
 * @summary Immutable snapshot identified by `revision` and `contentHash`.
 * @interface AgentProfileVersionView
 * @category Agents
 */
export interface AgentProfileVersionView {
  id: string;
  agentProfileId: string;
  revision: number;
  contentHash: string;
  snapshot: AgentProfileSnapshot;
  createdAt: number;
}

/**
 * @description Request body for a single test-bench invocation
 * @interface AgentTestBenchRequest
 * @category Agents
 */
export interface AgentTestBenchRequest {
  input: string;
}

/**
 * @description Result of a test-bench invocation
 * @summary Reports the provider and model that answered, the streamed output, token
 * usage, and the recorded cost for the call.
 * @interface AgentTestBenchResult
 * @category Agents
 */
export interface AgentTestBenchResult {
  agentProfileId: string;
  provider: string;
  model: string;
  output: string;
  inputTokens: number;
  outputTokens: number;
  totalCost: number;
  currency: string;
}

/**
 * @description What an agent does now in one workspace
 * @typedef {("works"|"waits"|"rests")} AgentActivity
 * @category Agents
 */
export type AgentActivity = "works" | "waits" | "rests";

/**
 * @description One agent, seen from one workspace
 * @interface AgentConversationRow
 * @category Agents
 */
export interface AgentConversationRow {
  agentId: string;
  callName: string;
  name: string;
  role?: string;
  state: AgentActivity;
  /** Title of the task, or name of the other agent, it is busy with. */
  on?: string;
  /** Its main conversation in this workspace, when there is one that is not archived. */
  sessionId?: string;
  /** The pause of the agent, when a person paused it. */
  paused?: AgentPause;
}
