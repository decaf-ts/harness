/**
 * @module shared/agents/prompt
 * @description System text of an agent, built in the one order every caller uses.
 * @summary Pure: persona, reply style, place in the team, notes and handoff; an empty
 * part leaves no heading.
 */
import { AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT } from "./limits";
import type { AgentReplyStyle } from "./types";

/**
 * @description Parts that compose the system text of an agent
 * @interface AgentSystemPromptInput
 * @category Agents
 */
export interface AgentSystemPromptInput {
  persona?: string;
  replyStyle?: AgentReplyStyle | string;
  placeInstructions?: string;
  memory?: string;
  handoff?: string;
}

function part(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
}

/**
 * @description Build the one system text of an agent
 * @summary Joins, in this order and separated by a blank line: the persona, the reply
 * style paragraph when it is `conversational`, the instructions of the place in the team,
 * the notes under `Memory:` and the handoff under `Handoff:`. Empty parts are left out
 * with their heading.
 * @param {AgentSystemPromptInput} input - the parts of the agent.
 * @return {string} the system text, empty when every part is empty.
 * @function composeAgentSystemPrompt
 * @category Agents
 */
export function composeAgentSystemPrompt(
  input: AgentSystemPromptInput
): string {
  const parts: string[] = [];
  const persona = part(input.persona);
  if (persona) parts.push(persona);
  if (input.replyStyle === "conversational") {
    parts.push(AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT);
  }
  const place = part(input.placeInstructions);
  if (place) parts.push(`Instructions:\n${place}`);
  const memory = part(input.memory);
  if (memory) parts.push(`Memory:\n${memory}`);
  const handoff = part(input.handoff);
  if (handoff) parts.push(`Handoff:\n${handoff}`);
  return parts.join("\n\n");
}
