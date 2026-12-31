/**
 * @module shared/agents/limits
 * @description Field limits and fixed constants of an agent profile.
 * @summary The one table of the limits of each stored field, plus the approval modes,
 * tool modes and reply styles accepted and the text of the conversational reply style.
 */
import type {
  AgentApprovalMode,
  AgentReplyStyle,
  AgentToolsMode,
} from "./types";
import {
  AGENT_APPROVAL_MODE_PRESETS,
  AGENT_DEFAULT_MAX_OUTPUT_TOKENS,
  AGENT_OUTPUT_TOKENS_CEILING_ENV,
  AGENT_DELEGATION_TOOL_PREFIXES,
  AGENTS_SETTINGS_CHOICES,
  AGENTS_SETTINGS_FIELDS,
  AGENTS_SETTINGS_ID,
  AGENTS_SETTINGS_LIMITS,
  AGENTS_QUESTION_CARD_FIELD,
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_NAME,
  AGENT_ASK_USER_RULE_TEXT,
  AGENT_RULES_LIMITS,
  DEFAULT_AGENTS_SETTINGS,
  DEFAULT_LEAD_INSTRUCTIONS,
  DEFAULT_REVIEWER_INSTRUCTIONS,
  DEFAULT_WORKER_INSTRUCTIONS,
  EMPTY_AGENT_RULE_CHOICE,
  TEAM_PHASES,
  TEAM_ROLE_PHASES,
  acceptsAgentChoice,
  acceptsAgentSetting,
  acceptsAgentsSettingField,
  agentRuleChoiceOf,
  agentsSettingCeiling,
  agentsSettingFieldRule,
  agentsSettingRule,
  effectiveAgentsChoices,
  effectiveAgentSetting,
  effectiveAgentsSettings,
  isAgentDelegationToolName,
  isAgentRuleActive,
  resolveAgentRules,
  storedAgentsChoice,
  type AgentApprovalModeName,
  type AgentRuleChoice,
  type AgentRuleResolveOptions,
  type AgentRuleSnapshot,
  type AgentSettingLimit,
  type AgentsSettingChoice,
  type AgentsSettingField,
  type AgentsSettingsChoices,
  type AgentsSettingsValues,
  type TeamPhase,
  type TeamPhaseName,
  type TeamPhases,
  type TeamPosition,
} from "@decaf-ts/harness-plugin-sdk/shared/agents";

export {
  AGENT_APPROVAL_MODE_PRESETS,
  AGENT_DEFAULT_MAX_OUTPUT_TOKENS,
  AGENT_OUTPUT_TOKENS_CEILING_ENV,
  AGENT_DELEGATION_TOOL_PREFIXES,
  AGENTS_SETTINGS_CHOICES,
  AGENTS_SETTINGS_FIELDS,
  AGENTS_SETTINGS_ID,
  AGENTS_SETTINGS_LIMITS,
  AGENTS_QUESTION_CARD_FIELD,
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_NAME,
  AGENT_ASK_USER_RULE_TEXT,
  AGENT_RULES_LIMITS,
  DEFAULT_AGENTS_SETTINGS,
  DEFAULT_LEAD_INSTRUCTIONS,
  DEFAULT_REVIEWER_INSTRUCTIONS,
  DEFAULT_WORKER_INSTRUCTIONS,
  EMPTY_AGENT_RULE_CHOICE,
  TEAM_PHASES,
  TEAM_ROLE_PHASES,
  acceptsAgentChoice,
  acceptsAgentSetting,
  acceptsAgentsSettingField,
  agentRuleChoiceOf,
  agentsSettingCeiling,
  agentsSettingFieldRule,
  agentsSettingRule,
  effectiveAgentsChoices,
  effectiveAgentSetting,
  effectiveAgentsSettings,
  isAgentDelegationToolName,
  isAgentRuleActive,
  resolveAgentRules,
  storedAgentsChoice,
};
export type {
  AgentApprovalModeName,
  AgentRuleChoice,
  AgentRuleResolveOptions,
  AgentRuleSnapshot,
  AgentSettingLimit,
  AgentsSettingChoice,
  AgentsSettingField,
  AgentsSettingsChoices,
  AgentsSettingsValues,
  TeamPhase,
  TeamPhaseName,
  TeamPhases,
  TeamPosition,
};

/**
 * @description Limits of each text and list field of an agent profile
 * @summary Counted on the trimmed value. `min` is 1 where the field is required.
 * @const AGENT_PROFILE_LIMITS
 * @category Agents
 */
export const AGENT_PROFILE_LIMITS = {
  name: { min: 1, max: 160 },
  role: { max: 80 },
  description: { max: 160 },
  department: { max: 40 },
  persona: { max: 50_000 },
  memory: { max: 20_000 },
  handoff: { max: 20_000 },
  instructionsFolder: { max: 4_096 },
  instructionsFile: { max: 255 },
  provider: { max: 120 },
  model: { max: 200 },
  reasoningEffort: { max: 64 },
  maxTokens: { min: 1, max: 4096 },
  tools: { max: 500 },
  skills: { max: 200 },
  rules: { max: 500 },
} as const;

/**
 * @description Approval modes accepted on an agent profile
 * @summary The keys of {@link AGENT_APPROVAL_MODE_PRESETS}, in their order.
 * @const AGENT_APPROVAL_MODES
 * @category Agents
 */
export const AGENT_APPROVAL_MODES: readonly AgentApprovalMode[] = Object.keys(
  AGENT_APPROVAL_MODE_PRESETS
) as AgentApprovalMode[];

/**
 * @description Ways of reading the `tools` list of an agent
 * @const AGENT_TOOLS_MODES
 * @category Agents
 */
export const AGENT_TOOLS_MODES: readonly AgentToolsMode[] = [
  "all",
  "except",
  "only",
];

/**
 * @description Reply styles accepted on an agent profile
 * @const AGENT_REPLY_STYLES
 * @category Agents
 */
export const AGENT_REPLY_STYLES: readonly AgentReplyStyle[] = ["conversational"];

/**
 * @description Paragraph added to the system text for the `conversational` reply style
 * @const AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT
 * @category Agents
 */
export const AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT =
  "Reply style: conversational. Talk like a person in a chat. Keep replies short unless the person asks for detail. Use plain text with no headings, bullet lists, tables or bold unless the person asks for them or the content truly needs them; code always goes in a fenced code block. When it helps, end with one brief follow-up question. Match the person's language.";

/**
 * @description Output-token ceiling of the server for one call
 * @summary The one reader of the ceiling of `maxOutputTokens` of the agents settings
 * ({@link AGENT_OUTPUT_TOKENS_CEILING_ENV}): a positive number from the environment, else
 * the maximum of {@link AGENT_PROFILE_LIMITS.maxTokens}.
 * @return {number} the ceiling of output tokens for one call.
 * @function agentOutputTokensCeiling
 * @category Agents
 */
export function agentOutputTokensCeiling(): number {
  return agentsSettingCeiling("maxOutputTokens");
}

/**
 * @description Output limit sent in one call of an agent
 * @summary The smallest between the agent's `maxTokens` (or the fallback when it
 * sets none) and {@link agentOutputTokensCeiling}.
 * @param {number} [agentMaxTokens] - the agent's output limit.
 * @param {number} [fallback] - limit used when the agent sets none; defaults to
 * {@link AGENT_DEFAULT_MAX_OUTPUT_TOKENS}.
 * @return {number} the output limit of the call.
 * @function agentOutputLimit
 * @category Agents
 */
export function agentOutputLimit(
  agentMaxTokens?: number,
  fallback: number = AGENT_DEFAULT_MAX_OUTPUT_TOKENS
): number {
  return Math.min(agentMaxTokens ?? fallback, agentOutputTokensCeiling());
}
