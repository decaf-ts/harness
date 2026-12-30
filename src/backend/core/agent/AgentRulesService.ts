/**
 * @module core/agent/AgentRulesService
 * @description The one core owner that answers which rules hold in an initial prompt
 * @summary The agents plugin stores the rules and hands their snapshot here; every builder of an
 * initial prompt asks this service, given the choice of an agent or none, so a change of a rule or
 * of an agent's choice holds from the next message without a restart. The resolution itself is the
 * pure `resolveAgentRules` of the shared agents package.
 */
import "reflect-metadata";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  resolveAgentRules,
  type AgentRuleChoice,
  type AgentRuleResolveOptions,
  type AgentRuleSnapshot,
} from "../../../shared/agents";
import { withHarnessContext } from "../context";

function cleanRule(value: unknown): AgentRuleSnapshot | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id.trim()) return undefined;
  if (typeof record.text !== "string") return undefined;
  return {
    id: record.id.trim(),
    ...(typeof record.name === "string" ? { name: record.name } : {}),
    text: record.text,
    on: record.on === true,
    global: record.global === true,
    ...(record.builtin === true ? { builtin: true } : {}),
  };
}

/**
 * @description Core owner of the rule texts that hold in a prompt
 * @summary Holds the snapshot of rules the agents plugin hands over at the start and after every
 * change. `textsFor` answers, in order, the texts that hold for a conversation with no agent
 * (every on Global rule) or for the choice an agent stores, and leaves the built-in question rule
 * out while the question tool is not offered. Nothing of a rule is persisted here: the plugin is
 * the one owner of the records.
 * @class AgentRulesService
 * @extends Service
 * @category Agent
 */
@service("harness-agent-rules")
export class AgentRulesService extends Service {
  private rules: AgentRuleSnapshot[] = [];

  constructor() {
    super();
  }

  /**
   * @description Replace the snapshot of rules in its order
   * @summary Called by the agents plugin at the start and after every change of a rule. A
   * malformed entry is left out; the list may be empty.
   * @param {readonly AgentRuleSnapshot[]} rules - the stored rules, in the order they enter a prompt.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {void}
   * @method configure
   */
  configure(
    rules: readonly AgentRuleSnapshot[],
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.configure);
    this.rules = (Array.isArray(rules) ? rules : [])
      .map((rule) => cleanRule(rule))
      .filter((rule): rule is AgentRuleSnapshot => rule !== undefined);
    log.debug(`Stored ${this.rules.length} agent rule(s)`);
  }

  /**
   * @description The ordered rule texts that hold for an agent, or for a conversation with none
   * @param {AgentRuleChoice} [choice] - the choice the agent stores; none means a conversation with no agent.
   * @param {AgentRuleResolveOptions} [options] - whether the question tool is offered to the turn.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {string[]} the texts, in the order of the rules.
   * @method textsFor
   */
  textsFor(
    choice?: AgentRuleChoice,
    options: AgentRuleResolveOptions = {},
    ...args: MaybeContextualArg<any>
  ): string[] {
    const { log } = this.logCtx(withHarnessContext(args), this.textsFor);
    const texts = resolveAgentRules(this.rules, choice, options);
    log.debug(`Resolved ${texts.length} agent rule(s) for the prompt`);
    return texts;
  }

  /**
   * @description The rule texts as one prompt section
   * @summary Joins {@link textsFor} with a blank line; empty when no rule holds.
   * @param {AgentRuleChoice} [choice] - the choice the agent stores; none means a conversation with no agent.
   * @param {AgentRuleResolveOptions} [options] - whether the question tool is offered to the turn.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @return {string} the section text.
   * @method promptFor
   */
  promptFor(
    choice?: AgentRuleChoice,
    options: AgentRuleResolveOptions = {},
    ...args: MaybeContextualArg<any>
  ): string {
    return this.textsFor(choice, options, ...args).join("\n\n");
  }
}
