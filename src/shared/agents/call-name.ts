/**
 * @module shared/agents/call-name
 * @description Call name of an agent, used to call it by name from a conversation.
 * @summary Pure: lower-case letters without accents, runs of other characters turned into
 * one `-`; equal names keep the base for the older agent and add the first four characters
 * of the newer agent's id to the others. Also holds the one rule that finds `@agent:<call name>`
 * calls in text, shared by the server and the screen.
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

/**
 * @description One `@agent:<call name>` call found in text
 * @interface AgentCallMention
 * @category Agents
 */
export interface AgentCallMention {
  /** Call name written after `@agent:`. */
  readonly callName: string;
  /** Exact spelling of the call, from `@` to the end of the call name. */
  readonly raw: string;
  /** Inclusive start offset in the text. */
  readonly start: number;
  /** Exclusive end offset in the text. */
  readonly end: number;
}

/**
 * @description Find every agent call in text, wherever it is written
 * @summary The one rule shared by the server mark and the screen: a call starts with `@agent:`,
 * followed by a lower-case call name of letters, digits and single hyphens. It matches in
 * parentheses, quotes, bold markers or before an apostrophe; a pasted marker between `@` and
 * `agent:` keeps a call plain.
 * @param {string} text - message or draft text.
 * @return {AgentCallMention[]} calls in source order.
 * @function scanAgentCalls
 * @category Agents
 */
export function scanAgentCalls(text: string): AgentCallMention[] {
  const out: AgentCallMention[] = [];
  if (!text) return out;
  for (const match of text.matchAll(
    /@agent:([a-z0-9]+(?:-[a-z0-9]+)*)(?![a-z0-9-])/g
  )) {
    const callName = match[1];
    if (!callName) continue;
    const raw = match[0];
    const start = match.index ?? 0;
    out.push({ callName, raw, start, end: start + raw.length });
  }
  return out;
}
