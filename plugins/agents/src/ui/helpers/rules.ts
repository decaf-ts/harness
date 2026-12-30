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
 * @summary A Global rule goes into `declined` when refused and leaves it when taken again; a
 * rule that is not Global goes into `selected` when taken and leaves it when refused. The
 * other list is left as it was; ids of deleted rules are kept untouched.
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
  const declined = [...(choice?.declined ?? [])];
  const selected = [...(choice?.selected ?? [])];
  const add = (list: string[], id: string): void => {
    if (!list.includes(id)) list.push(id);
  };
  const drop = (list: string[], id: string): string[] => list.filter((entry) => entry !== id);
  if (rule.global) {
    if (active) return { declined: drop(declined, rule.id), selected };
    add(declined, rule.id);
    return { declined, selected };
  }
  if (active) {
    add(selected, rule.id);
    return { declined, selected };
  }
  return { declined, selected: drop(selected, rule.id) };
}
