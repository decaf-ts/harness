/**
 * @module shared/agents/call-name
 * @description Call name of an agent, used to call it by name from a conversation.
 * @summary Pure: lower-case letters without accents, runs of other characters turned into
 * one `-`; equal names keep the base for the older agent and add the first four characters
 * of the newer agent's id to the others.
 */

/**
 * @description Normalise one agent name into its call name
 * @summary Lower-case, accents removed, every run of characters other than `a-z` and
 * `0-9` turned into one `-` (and trimmed); an empty result gives `agent`.
 * @param {string | undefined | null} name - the agent name.
 * @return {string} the call name.
 * @function agentCallName
 * @category Agents
 */
export function agentCallName(name: string | undefined | null): string {
  const normalized = (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "agent";
}

/**
 * @description One agent considered when call names collide
 * @interface AgentCallNameHolder
 * @category Agents
 */
export interface AgentCallNameHolder {
  id: string;
  name?: string;
  createdAt?: number;
}

/**
 * @description Compute the unique call name of each agent
 * @summary Equal call names keep the base with the older agent (`createdAt`, then id);
 * the others get `-` followed by the first four characters of their id.
 * @param {AgentCallNameHolder[]} agents - the agents to name.
 * @return {Map<string, string>} call name by agent id.
 * @function agentCallNames
 * @category Agents
 */
export function agentCallNames(
  agents: readonly AgentCallNameHolder[]
): Map<string, string> {
  const ordered = [...agents].sort((left, right) => {
    const byAge = (left.createdAt ?? 0) - (right.createdAt ?? 0);
    if (byAge !== 0) return byAge;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const agent of ordered) {
    const base = agentCallName(agent.name);
    let callName = base;
    if (used.has(callName)) {
      const suffix = agent.id.slice(0, 4);
      callName = `${base}-${suffix}`;
      let attempt = 1;
      while (used.has(callName)) {
        callName = `${base}-${suffix}${attempt}`;
        attempt += 1;
      }
    }
    used.add(callName);
    names.set(agent.id, callName);
  }
  return names;
}
