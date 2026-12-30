/**
 * @module harness-agents/ui/testing/teams-transport
 * @description In-memory transport for the Teams tab specs: agents, teams and the mutations of the service.
 */
import type {
  AgentHierarchyNodeView,
  AgentHierarchyView,
  ResolvedAgentHierarchyNode,
} from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { vi } from "vitest";

/** An agent row of the fake. */
export function teamAgent(id: string, name: string, more: Partial<AgentProfileView> = {}): AgentProfileView {
  return { id, name, persona: "", model: "", tools: [], revision: 1, createdAt: 0, updatedAt: 0, ...more };
}

/** A place of a team of the fake. */
export function teamNode(
  id: string,
  agentProfileId: string,
  parentNodeId: string | undefined,
  order: number,
  depth: number,
  more: Partial<AgentHierarchyNodeView> = {}
): AgentHierarchyNodeView {
  return { id, hierarchyId: "t1", agentProfileId, parentNodeId, depth, order, createdAt: 0, updatedAt: 0, ...more };
}

const TEAM_RULES_FIELDS = [
  "reviewerAgentId",
  "approveSubtasks",
  "approveMain",
  "reviewRounds",
  "tasksAtOnce",
  "delivery",
  "rules",
  "reviewCriteria",
  "unlimitedReview",
  "phases",
  "leadCheckMinutes",
] as const;
const PLACE_RULES_FIELDS = ["label", "instructions", "reviewerAgentId", "onFailure"] as const;

/** Applies a request field as the server does: `null` clears, absent keeps. */
function applyField(target: object, field: string, value: unknown): void {
  if (value === undefined) return;
  const record = target as Record<string, unknown>;
  if (value === null) delete record[field];
  else record[field] = value;
}

/** In-memory teams transport with spies for the mutations. */
export function fakeTeamsTransport(
  teams: AgentHierarchyView[],
  agents: AgentProfileView[] = [teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator", { model: "gpt-5" })]
) {
  const rows: AgentHierarchyView[] = teams.map((team) => ({ ...team, nodes: team.nodes.map((node) => ({ ...node })) }));
  const find = (id: string): AgentHierarchyView => {
    const team = rows.find((entry) => entry.id === id);
    if (!team) throw new Error(`No team ${id}`);
    return team;
  };
  const resolve = (team: AgentHierarchyView) => {
    const build = (parent: string | undefined): ResolvedAgentHierarchyNode[] =>
      team.nodes
        .filter((node) => node.parentNodeId === parent)
        .sort((left, right) => left.order - right.order)
        .map((node) => {
          const agent = agents.find((entry) => entry.id === node.agentProfileId);
          return {
            nodeId: node.id,
            agentProfileId: node.agentProfileId,
            name: agent?.name ?? node.agentProfileId,
            persona: agent?.persona ?? "",
            provider: agent?.provider,
            model: agent?.model ?? "",
            tools: agent?.tools ?? [],
            instructions: node.instructions ?? undefined,
            label: node.label ?? undefined,
            reviewerAgentId: node.reviewerAgentId ?? undefined,
            onFailure: node.onFailure ?? undefined,
            depth: node.depth,
            order: node.order,
            children: build(node.id),
          } as ResolvedAgentHierarchyNode;
        });
    const [root] = build(undefined);
    return {
      hierarchyId: team.id,
      name: team.name,
      rootAgentId: team.rootAgentId,
      maxDepth: team.maxDepth,
      maxNodes: team.maxNodes,
      reviewerAgentId: team.reviewerAgentId ?? undefined,
      approveSubtasks: team.approveSubtasks ?? undefined,
      approveMain: team.approveMain ?? undefined,
      reviewRounds: team.reviewRounds ?? undefined,
      tasksAtOnce: team.tasksAtOnce ?? undefined,
      delivery: team.delivery ?? undefined,
      rules: team.rules ?? undefined,
      reviewCriteria: team.reviewCriteria ?? undefined,
      unlimitedReview: team.unlimitedReview ?? undefined,
      phases: team.phases ?? undefined,
      leadCheckMinutes: team.leadCheckMinutes ?? undefined,
      root: root ?? {
        nodeId: "root",
        agentProfileId: team.rootAgentId,
        name: "",
        persona: "",
        model: "",
        tools: [],
        depth: 0,
        order: 0,
        children: [],
      },
    };
  };
  const transport = {
    list: vi.fn(async () => agents),
    hierarchies: vi.fn(async () => rows.map((team) => ({ ...team, nodes: team.nodes }))),
    hierarchy: vi.fn(async (id: string) => ({ ...find(id) })),
    resolveHierarchy: vi.fn(async (id: string) => resolve(find(id))),
    createHierarchy: vi.fn(async (body: { name: string; rootAgentId: string; maxDepth?: number; maxNodes?: number }) => {
      const created: AgentHierarchyView = {
        id: `t${rows.length + 1}`,
        name: body.name,
        description: "",
        rootAgentId: body.rootAgentId,
        maxDepth: body.maxDepth ?? 3,
        maxNodes: body.maxNodes ?? 32,
        revision: 1,
        nodeCount: 1,
        createdAt: 0,
        updatedAt: 0,
        nodes: [teamNode(`n${rows.length + 1}-root`, body.rootAgentId, undefined, 0, 0, { hierarchyId: `t${rows.length + 1}` })],
      };
      rows.push(created);
      return created;
    }),
    copyHierarchy: vi.fn(async (id: string) => {
      const source = find(id);
      const names = new Set(rows.map((team) => team.name));
      let name = `${source.name} (copy)`;
      let count = 2;
      while (names.has(name)) name = `${source.name} (copy ${count++})`;
      const copyId = `t${rows.length + 1}`;
      const ids = new Map(source.nodes.map((node) => [node.id, `${node.id}-copy`]));
      const copy: AgentHierarchyView = {
        ...source,
        id: copyId,
        name,
        nodes: source.nodes.map((node) => ({
          ...node,
          id: ids.get(node.id)!,
          hierarchyId: copyId,
          parentNodeId: node.parentNodeId ? ids.get(node.parentNodeId) : undefined,
        })),
      };
      rows.push(copy);
      return { ...copy };
    }),
    updateHierarchy: vi.fn(async (id: string, body: Partial<AgentHierarchyView>) => {
      const team = find(id);
      Object.assign(team, { name: body.name ?? team.name, description: body.description, maxDepth: body.maxDepth ?? team.maxDepth, maxNodes: body.maxNodes ?? team.maxNodes });
      const patch = body as Record<string, unknown>;
      for (const field of TEAM_RULES_FIELDS) applyField(team, field, patch[field]);
      return { ...team };
    }),
    deleteHierarchy: vi.fn(async (id: string) => {
      const index = rows.findIndex((entry) => entry.id === id);
      if (index !== -1) rows.splice(index, 1);
      return { id, deleted: true };
    }),
    addHierarchyNode: vi.fn(async (id: string, body: { agentProfileId: string; parentAgentProfileId?: string }) => {
      const team = find(id);
      const node = teamNode(`${team.id}-n${team.nodes.length + 1}`, body.agentProfileId, team.nodes[0]?.id, team.nodes.length, 1);
      team.nodes.push(node);
      team.nodeCount = team.nodes.length;
      return { ...team };
    }),
    updateHierarchyNode: vi.fn(async (id: string, nodeId: string, body: Record<string, unknown>) => {
      const team = find(id);
      const node = team.nodes.find((entry) => entry.id === nodeId)!;
      for (const field of PLACE_RULES_FIELDS) applyField(node, field, body[field]);
      return { ...team };
    }),
    reorderHierarchyNodes: vi.fn(async (id: string) => ({ ...find(id) })),
    removeHierarchyNode: vi.fn(async (id: string, nodeId: string) => {
      const team = find(id);
      team.nodes = team.nodes.filter((node) => node.id !== nodeId);
      team.nodeCount = team.nodes.length;
      return { ...team };
    }),
  };
  return { transport, rows, agents };
}

/** One team of two places: the main agent and one child. */
export function sampleTeam(): AgentHierarchyView {
  return {
    id: "t1",
    name: "Time de entrega",
    description: "Do desenho ao texto final.",
    rootAgentId: "a1",
    maxDepth: 3,
    maxNodes: 32,
    revision: 1,
    nodeCount: 2,
    createdAt: 0,
    updatedAt: 0,
    nodes: [
      teamNode("n-root", "a1", undefined, 0, 0),
      teamNode("n-child", "a2", "n-root", 0, 1, { instructions: "Escreva a nota." }),
    ],
  };
}
