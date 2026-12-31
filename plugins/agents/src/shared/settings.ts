/**
 * @module harness-agents/shared/settings
 * @description The bounds, defaults and operator ceilings of the agents plugin settings, and the
 * agent rules it shares with the core.
 * @summary They have one home, `@decaf-ts/harness-plugin-sdk/shared` (given out by
 * `src/shared/agents`), because a built plugin reads them and a plugin build does not resolve
 * the harness. This module re-exports them under the plugin's shared entry.
 */
export {
  AGENT_APPROVAL_MODE_PRESETS,
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_NAME,
  AGENT_ASK_USER_RULE_TEXT,
  AGENT_RULES_LIMITS,
  AGENTS_QUESTION_CARD_FIELD,
  EMPTY_AGENT_RULE_CHOICE,
  acceptsAgentsSettingField,
  agentRuleChoiceOf,
  agentsSettingFieldRule,
  isAgentRuleActive,
  resolveAgentRules,
  AGENT_DELEGATION_TOOL_PREFIXES,
  AGENTS_SETTINGS_CHOICES,
  AGENTS_SETTINGS_FIELDS,
  AGENTS_SETTINGS_ID,
  AGENTS_SETTINGS_LIMITS,
  DEFAULT_AGENTS_SETTINGS,
  DEFAULT_LEAD_INSTRUCTIONS,
  DEFAULT_REVIEWER_INSTRUCTIONS,
  DEFAULT_WORKER_INSTRUCTIONS,
  TEAM_PHASES,
  TEAM_ROLE_PHASES,
  acceptsAgentChoice,
  acceptsAgentSetting,
  agentsSettingCeiling,
  agentsSettingRule,
  effectiveAgentsChoices,
  effectiveAgentSetting,
  effectiveAgentsSettings,
  isAgentDelegationToolName,
  storedAgentsChoice,
} from "@decaf-ts/harness-plugin-sdk/shared";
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
} from "@decaf-ts/harness-plugin-sdk/shared";
