/**
 * @module shared/agents/pause
 * @description Text of the pause of an agent, shared by the server and the screens.
 * @summary Pure: the one wording of `<name> is paused` with its reason when there is one.
 */
import type { AgentPause } from "./types";

/**
 * @description The text that says an agent is paused
 * @summary `<name> is paused`, with `: <reason>` when the pause carries one.
 * @param {string} name - the name of the agent.
 * @param {AgentPause} pause - the pause of the agent.
 * @return {string} the text.
 * @function agentPausedText
 * @category Agents
 */
export function agentPausedText(name: string, pause: AgentPause): string {
  const reason =
    typeof pause?.reason === "string" ? pause.reason.trim() : "";
  return reason ? `${name} is paused: ${reason}` : `${name} is paused`;
}
