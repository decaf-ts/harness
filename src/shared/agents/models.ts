import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import type {
  AgentApprovalMode,
  AgentPause,
  AgentReplyStyle,
  AgentToolsMode,
} from "./types";
import type { AgentRuleChoice } from "@decaf-ts/harness-plugin-sdk/shared/agents";

/**
 * @description Persisted, editable agent profile
 * @summary The one record of an agent, shared by the server, the plugins and the frontend.
 * Holds the identity, the persona and notes, the primary and reserve model pairs, the tools
 * and skills it may use, the approval mode and its publication bookkeeping. Publishing
 * validates the profile, freezes its runtime content in an `AgentProfileVersion` and
 * records `publishedRevision`/`contentHash`.
 * @class AgentProfile
 * @extends Model
 * @category Agents
 */
@table("harness_agent_profiles")
@model()
export class AgentProfile extends Model {
  constructor(data?: ModelArg<AgentProfile>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  name!: string;

  @column()
  role?: string;

  @column()
  description?: string;

  @column()
  department?: string;

  /** Hidden face of the agent; always empty until its feature exists. */
  @column()
  avatar?: Record<string, unknown>;

  @column()
  persona!: string;

  @column("reply_style")
  replyStyle?: AgentReplyStyle;

  @column()
  provider?: string;

  @column()
  model!: string;

  @column("cheap_provider")
  cheapProvider?: string;

  @column("cheap_model")
  cheapModel?: string;

  @column("fallback_provider")
  fallbackProvider?: string;

  @column("fallback_model")
  fallbackModel?: string;

  @column("reasoning_effort")
  reasoningEffort?: string;

  @column("max_tokens")
  maxTokens?: number;

  @column("tools_mode")
  toolsMode?: AgentToolsMode;

  @list(() => String)
  @column("tools")
  tools!: string[];

  @list(() => String)
  @column("skills")
  skills?: string[];

  @column("approval_mode")
  approvalMode?: AgentApprovalMode;

  @column("use_memory")
  useMemory?: boolean;

  @column("ask_code")
  askCode?: boolean;

  @column("project_instructions")
  projectInstructions?: boolean;

  @column("instructions_folder")
  instructionsFolder?: string;

  @column("instructions_file")
  instructionsFile?: string;

  @column("memory")
  memory?: string;

  @column("handoff")
  handoff?: string;

  @column("settings")
  settings?: Record<string, any>;

  /** Why and since when a person paused the agent; null while it is not paused. */
  @column("paused")
  paused?: AgentPause | null;

  /** What differs from the default rules: the Global rules refused and the other rules taken. */
  @column("rules")
  rules?: AgentRuleChoice;

  @required()
  @column("revision")
  revision!: number;

  @column("published_revision")
  publishedRevision?: number;

  @column("content_hash")
  contentHash?: string;

  @column("created_at")
  createdAt!: number;

  @column("updated_at")
  updatedAt!: number;

  @column("published_at")
  publishedAt?: number;
}
