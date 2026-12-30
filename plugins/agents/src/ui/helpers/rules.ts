/**
 * @module harness-agents/ui/helpers/rules
 * @description Size of the rules a prompt receives, in characters and approximate tokens.
 */
import {
  estimateContent,
  isAgentRuleActive,
  type AgentRuleChoice,
  type AgentRuleSnapshot,
} from "@decaf-ts/harness/shared";

/** Size of a group of rule texts. */
export interface AgentRulesSize {
  /** Characters of the trimmed texts. */
  readonly chars: number;
  /** Approximate tokens, by the estimate the repository already uses. */
  readonly tokens: number;
}

/**
 * @description Size of a list of rule texts
 * @param {readonly string[]} texts - the texts that enter the prompt.
 * @return {AgentRulesSize} the characters and approximate tokens.
 * @function rulesSizeOf
 */
export function rulesSizeOf(texts: readonly string[]): AgentRulesSize {
  let chars = 0;
  let tokens = 0;
  for (const text of texts) {
    const trimmed = typeof text === "string" ? text.trim() : "";
    chars += trimmed.length;
    tokens += estimateContent(trimmed);
  }
  return { chars, tokens };
}

/**
 * @description What the Rules tab shows: the texts of the rules that are on and Global
 * @param {readonly AgentRuleSnapshot[]} rules - every stored rule.
 * @return {AgentRulesSize} the size of those texts.
 * @function globalRulesSize
 */
export function globalRulesSize(rules: readonly AgentRuleSnapshot[]): AgentRulesSize {
  return rulesSizeOf(
    rules.filter((rule) => rule.on === true && rule.global === true).map((rule) => rule.text)
  );
}

/**
 * @description What the agent editor shows: the total of the ticked rules of one agent
 * @param {readonly AgentRuleSnapshot[]} rules - the stored rules.
 * @param {AgentRuleChoice} [choice] - the choice the agent stores; none means the defaults.
 * @return {AgentRulesSize} the size of the texts that hold for that agent.
 * @function chosenRulesSize
 */
export function chosenRulesSize(
  rules: readonly AgentRuleSnapshot[],
  choice?: AgentRuleChoice
): AgentRulesSize {
  return rulesSizeOf(
    rules.filter((rule) => isAgentRuleActive(rule, choice)).map((rule) => rule.text)
  );
}

/**
 * @description Change the choice of an agent for one rule
 * @summary The rule id is dropped from both lists before applying the new value, so a Global
 * flag change never leaves the id in both lists and only what differs from the default is
 * stored: a Global rule goes into `declined` when refused and nowhere when taken; a rule that
 * is not Global goes into `selected` when taken and nowhere when refused. Other ids are kept
 * untouched, including ids of deleted rules.
 * @param {AgentRuleChoice} [choice] - the choice the agent stores now.
 * @param {AgentRuleSnapshot} rule - the rule that changed.
 * @param {boolean} active - whether the rule must hold for the agent now.
 * @return {AgentRuleChoice} the choice to store.
 * @function toggleAgentRule
 */
export function toggleAgentRule(
  choice: AgentRuleChoice | undefined,
  rule: AgentRuleSnapshot,
  active: boolean
): AgentRuleChoice {
  const without = (list: readonly string[]): string[] => list.filter((entry) => entry !== rule.id);
  const declined = without(choice?.declined ?? []);
  const selected = without(choice?.selected ?? []);
  if (rule.global) {
    return active ? { declined, selected } : { declined: [...declined, rule.id], selected };
  }
  return active ? { declined, selected: [...selected, rule.id] } : { declined, selected };
}
