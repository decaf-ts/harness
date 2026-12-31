/**
 * @module core/agent/agentRulesSection
 * @description The prompt section that renders the rules which hold for the turn
 * @summary Registered by the built-in bundle at the order the fixed ask-user section had; it
 * asks the one core rule owner for the texts of the conversation (no agent means the Global
 * rules) and leaves the built-in question rule out while the question tool is not offered.
 */
import { Service } from "@decaf-ts/core";
import { ASK_USER_TOOL_NAME } from "../interaction/tools";
import type { PromptAssemblyContext } from "../prompt/SystemPromptService";
import { AgentRulesService } from "./AgentRulesService";

// Imported as a value so the `@service` decorator registers the service when this module loads.
void AgentRulesService;

/** Name of the prompt section that carries the agent rules. */
export const AGENT_RULES_SECTION_NAME = "harness:agent-rules";

/** Order of the prompt section, where the fixed ask-user section stood. */
export const AGENT_RULES_SECTION_ORDER = -880;

/**
 * @description Text of the agent rules section for one prompt assembly
 * @summary Reads the offered tool names of the context to know whether the question rule
 * holds, asks the core rule owner (`harness-agent-rules`) for the texts, and joins them with a
 * blank line. Empty when no owner is registered or no rule holds.
 * @param {PromptAssemblyContext} context - assembly metadata (`toolNames`, `rules`).
 * @return {string} the section text.
 * @function agentRulesSectionText
 * @category Agent
 */
export function agentRulesSectionText(context: PromptAssemblyContext): string {
  const offered = context.toolNames;
  const askUserOffered =
    !offered ||
    offered.some(
      (name) => name === ASK_USER_TOOL_NAME || name === "ask_user_question"
    );
  let owner: AgentRulesService | undefined;
  try {
    owner = Service.get<AgentRulesService>("harness-agent-rules");
  } catch {
    owner = undefined;
  }
  if (!owner || typeof owner.textsFor !== "function") return "";
  return owner.textsFor(context.rules, { askUserOffered }).join("\n\n");
}
