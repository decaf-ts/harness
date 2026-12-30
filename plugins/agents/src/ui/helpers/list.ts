/**
 * @module harness-agents/ui/helpers/list
 * @description How the agent list is grouped, ordered and searched.
 */
import type { AgentProfileView } from "@decaf-ts/harness/shared";

/** One department of the list: its agents, by name. An empty `department` is the group of those with none, shown last. */
export interface AgentGroup {
  readonly department: string;
  readonly agents: readonly AgentProfileView[];
}

/** Text an agent matches for the search: its name, role, description and department. */
function searchable(agent: AgentProfileView): string {
  return [agent.name, agent.role, agent.description, agent.department]
    .filter((part): part is string => typeof part === "string" && part.trim() !== "")
    .join("\n")
    .toLowerCase();
}

/**
 * @description Filter the agents by what is typed in the search
 * @summary Looks at name, role, description and department, without case.
 * @param {readonly AgentProfileView[]} agents - the agents.
 * @param {string} query - what the person typed.
 * @return {readonly AgentProfileView[]} the agents that match, in the order given.
 * @function searchAgents
 */
export function searchAgents(agents: readonly AgentProfileView[], query: string): readonly AgentProfileView[] {
  const text = query.trim().toLowerCase();
  if (!text) return agents;
  return agents.filter((agent) => searchable(agent).includes(text));
}

/** Compare two names in the order of the screen, without case, then by code point. */
function byName(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: "base" }) || left.localeCompare(right);
}

/**
 * @description Group the agents by department and order them
 * @summary Groups are ordered by department, alphabetically and without case; the agents with no
 * department come last. Inside a group the agents go by name.
 * @param {readonly AgentProfileView[]} agents - the agents to group.
 * @return {readonly AgentGroup[]} the groups in the order of the list.
 * @function groupAgents
 */
export function groupAgents(agents: readonly AgentProfileView[]): readonly AgentGroup[] {
  const groups = new Map<string, AgentProfileView[]>();
  for (const agent of agents) {
    const department = (agent.department ?? "").trim();
    groups.set(department, [...(groups.get(department) ?? []), agent]);
  }
  const names = [...groups.keys()].sort((left, right) => {
    if (!left) return 1;
    if (!right) return -1;
    return byName(left, right);
  });
  return names.map((department) => ({
    department,
    agents: [...(groups.get(department) ?? [])].sort((left, right) => byName(left.name, right.name)),
  }));
}
