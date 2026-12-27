/**
 * @module harness-agents/ui/transport/chat-agents
 * @description The agents the chat may mention, read from the agents transport.
 */
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import type {
  HarnessChatAgent,
  HarnessChatAgentLoader,
} from "@decaf-ts/harness-chat/ui/shell";
import type { AgentsTransport } from "./agents.transport";

/**
 * @description Project the agent views to the small rows the chat menu and messages read
 * @summary Agents without a call name or display name are left out; the description travels
 * when present.
 * @param {readonly AgentProfileView[]} profiles - Agent profiles returned by `GET /agents`.
 * @returns {HarnessChatAgent[]} Callable agents in profile order.
 * @function chatAgentsOf
 */
export function chatAgentsOf(
  profiles: readonly AgentProfileView[]
): HarnessChatAgent[] {
  const out: HarnessChatAgent[] = [];
  for (const profile of profiles) {
    const callName =
      typeof profile.callName === "string" ? profile.callName.trim() : "";
    const name = typeof profile.name === "string" ? profile.name.trim() : "";
    if (!callName || !name) continue;
    out.push({
      callName,
      name,
      ...(typeof profile.description === "string" && profile.description.length > 0
        ? { description: profile.description }
        : {}),
    });
  }
  return out;
}

/**
 * @description Build the loader the chat binds to its agent source
 * @param {Pick<AgentsTransport, "list">} transport - The agents transport.
 * @returns {HarnessChatAgentLoader} Loader of the current callable agents.
 * @function chatAgentLoaderOf
 */
export function chatAgentLoaderOf(
  transport: Pick<AgentsTransport, "list">
): HarnessChatAgentLoader {
  return async () => chatAgentsOf(await transport.list());
}
