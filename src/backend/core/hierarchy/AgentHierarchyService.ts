import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import { AgentProfileService } from "../studio/AgentProfileService";
import {
  TEAM_PHASES,
  TEAM_ROLE_PHASES,
  type AgentRuntime,
  type TeamPhase,
  type TeamPhaseName,
  type TeamPhases,
  type TeamPosition,
} from "../../../shared/agents";
import { AgentHierarchy, AgentHierarchyNode } from "./models";
import {
  HierarchyError,
  HierarchyNotFoundError,
  HierarchyValidationError,
} from "./errors";
import type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyNodeInput,
  AgentHierarchyNodeView,
  AgentHierarchyView,
  CreateAgentHierarchyRequest,
  ReorderAgentHierarchyRequest,
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
  TeamAtWork,
  TeamRules,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
} from "./types";

function envLimit(name: string, fallback: number): number {
  if (typeof process === "undefined" || !process.env) return fallback;
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const HARD_MAX_DEPTH = envLimit("HARNESS__HIERARCHY__MAX_DEPTH", 8);
const HARD_MAX_NODES = envLimit("HARNESS__HIERARCHY__MAX_NODES", 200);
const DEFAULT_MAX_DEPTH = 3;
const DEFAULT_MAX_NODES = 32;
const MAX_NAME = 160;
const MAX_DESCRIPTION = 5000;
const MAX_NAMESPACE = 120;
const MAX_OWNER = 120;
const MAX_LABEL = 160;
const MAX_INSTRUCTIONS = 20000;
const MAX_RULES = 20000;
const MAX_REVIEW_CRITERIA = 20000;
const MIN_REVIEW_ROUNDS = 0;
const MAX_REVIEW_ROUNDS = 5;
const MIN_TASKS_AT_ONCE = 1;
const MAX_TASKS_AT_ONCE = 12;
const MIN_LEAD_CHECK_MINUTES = 5;
const MAX_LEAD_CHECK_MINUTES = 240;
const MAX_PHASE_INSTRUCTIONS = 20000;
const MAX_PHASE_SKILLS = 20;
const PHASE_SKILL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PHASE_KEYS = ["instructions", "skills"] as const;

const APPROVE_SUBTASKS = ["reviewer", "person"] as const;
const APPROVE_MAIN = ["person", "reviewer"] as const;
const DELIVERY = ["merge", "pull-request"] as const;
const ON_FAILURE = ["requester", "person"] as const;

const ROOT_DEPTH = 0;

function optionalText(
  value: unknown,
  field: string,
  max: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new HierarchyError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new HierarchyError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function requiredText(value: unknown, field: string, max: number): string {
  const trimmed = optionalText(value, field, max);
  if (!trimmed) throw new HierarchyError(`${field} must be a non-empty string`);
  return trimmed;
}

function boundedInt(
  value: unknown,
  field: string,
  fallback: number,
  hardMax: number
): number {
  if (value === undefined || value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new HierarchyError(`${field} must be a positive integer`);
  }
  return Math.min(parsed, hardMax);
}

function optionalInt(
  value: unknown,
  field: string,
  hardMax: number
): number | undefined {
  if (value === undefined || value === null) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new HierarchyError(`${field} must be a non-negative integer`);
  }
  return Math.min(parsed, hardMax);
}

function optionalChoice<T extends string>(
  value: unknown,
  field: string,
  values: readonly T[]
): T | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !values.includes(value as T)) {
    throw new HierarchyError(`${field} must be one of ${values.join(", ")}`);
  }
  return value as T;
}

function optionalRangedNumber(
  value: unknown,
  field: string,
  min: number,
  max: number
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new HierarchyError(
      `${field} must be a whole number from ${min} to ${max}`
    );
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @description Validate the phases a team adds to its work
 * @summary The whole object of the phases, never one phase: a plain object whose names are
 * the phases of {@link TEAM_PHASES}, each holding only `instructions` (at most 20,000
 * characters, trimmed) and `skills` (at most 20 kebab-case names, repeated ones once). A
 * phase with neither goes away; no phase left answers `undefined`.
 * @param {unknown} value - the value offered for `phases`.
 * @param {string} [field] - the field name a refusal gives; `phases` by default.
 * @return {TeamPhases|undefined} the phases to store, or `undefined` when none says anything.
 * @throws {HierarchyError} `400` naming the refused field.
 * @function parsePhases
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export function parsePhases(
  value: unknown,
  field = "phases"
): TeamPhases | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) {
    throw new HierarchyError(`${field} must be an object`);
  }
  const phases: TeamPhases = {};
  for (const [name, raw] of Object.entries(value)) {
    if (!(TEAM_PHASES as readonly string[]).includes(name)) {
      throw new HierarchyError(
        `${field}.${name} must be one of ${TEAM_PHASES.join(", ")}`
      );
    }
    if (!isRecord(raw)) {
      throw new HierarchyError(`${field}.${name} must be an object`);
    }
    for (const key of Object.keys(raw)) {
      if (!(PHASE_KEYS as readonly string[]).includes(key)) {
        throw new HierarchyError(`${field}.${name}.${key} is not a known key`);
      }
    }
    let instructions: string | undefined;
    if (raw.instructions !== undefined && raw.instructions !== null) {
      if (typeof raw.instructions !== "string") {
        throw new HierarchyError(
          `${field}.${name}.instructions must be a string`
        );
      }
      const trimmed = raw.instructions.trim();
      if (trimmed.length > MAX_PHASE_INSTRUCTIONS) {
        throw new HierarchyError(
          `${field}.${name}.instructions must be at most ${MAX_PHASE_INSTRUCTIONS} characters`
        );
      }
      if (trimmed.length) instructions = trimmed;
    }
    const skills: string[] = [];
    if (raw.skills !== undefined && raw.skills !== null) {
      if (!Array.isArray(raw.skills)) {
        throw new HierarchyError(`${field}.${name}.skills must be a list`);
      }
      if (raw.skills.length > MAX_PHASE_SKILLS) {
        throw new HierarchyError(
          `${field}.${name}.skills must contain at most ${MAX_PHASE_SKILLS} names`
        );
      }
      for (const skill of raw.skills) {
        if (typeof skill !== "string" || !PHASE_SKILL.test(skill)) {
          throw new HierarchyError(
            `${field}.${name}.skills must be kebab-case names`
          );
        }
        if (!skills.includes(skill)) skills.push(skill);
      }
    }
    if (!instructions && !skills.length) continue;
    const phase: TeamPhase = {};
    if (instructions) phase.instructions = instructions;
    if (skills.length) phase.skills = skills;
    phases[name as TeamPhaseName] = phase;
  }
  return Object.keys(phases).length ? phases : undefined;
}

function compareSiblings(
  left: AgentHierarchyNode,
  right: AgentHierarchyNode
): number {
  if (left.order !== right.order) return left.order - right.order;
  if (left.createdAt !== right.createdAt) return left.createdAt - right.createdAt;
  return left.id.localeCompare(right.id);
}

function sameNode(
  previous: AgentHierarchyNode,
  next: AgentHierarchyNode
): boolean {
  return (
    previous.agentProfileId === next.agentProfileId &&
    previous.parentNodeId === next.parentNodeId &&
    previous.depth === next.depth &&
    previous.order === next.order &&
    previous.instructions === next.instructions &&
    previous.label === next.label &&
    previous.reviewerAgentId === next.reviewerAgentId &&
    previous.onFailure === next.onFailure
  );
}

interface NormalizedTree {
  nodes: AgentHierarchyNode[];
  root: AgentHierarchyNode;
  byId: Map<string, AgentHierarchyNode>;
  byAgent: Map<string, AgentHierarchyNode>;
}

/**
 * @description Persisted agent hierarchy service.
 * @summary CRUD and resolution for the `harness_agent_hierarchies` /
 * `harness_agent_hierarchy_nodes` tables. Every mutation validates the tree
 * (single root pinned to `rootAgentId`, unique agent profiles, resolvable
 * parents, no cycles, bounded depth and node count) and re-computes depths and
 * contiguous sibling order before persisting. `resolve` expands the tree with
 * the referenced {@link AgentProfile}s so the agentic runtime can delegate to
 * each child with its own instructions.
 * @class AgentHierarchyService
 * @extends Service
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
@service("harness-agent-hierarchies")
export class AgentHierarchyService extends Service {
  @service("harness-agent-profiles")
  protected injectedProfiles!: AgentProfileService;

  private hierarchyRepo?: ModelService<AgentHierarchy>;
  private nodeRepo?: ModelService<AgentHierarchyNode>;
  private profilesRef?: AgentProfileService;
  private teamDefaults = { reviewRounds: 2, tasksAtOnce: 3 };
  private inUseCheck?:
    | ((
        teamId: string,
        ...args: MaybeContextualArg<any>
      ) => Promise<TeamAtWork | undefined>)
    | undefined;

  constructor() {
    super();
  }

  /**
   * @description Inject the collaborators the service resolves on demand.
   * @summary The only collaborator is the {@link AgentProfileService} used to
   * validate that every referenced `agentProfileId` exists and to expand a tree
   * during resolution. When omitted, the service falls back to the registered
   * `harness-agent-profiles` service, so this override exists mainly for tests
   * and for wiring a specific profile service instance.
   * @param {object} [deps] - optional collaborator overrides.
   * @param {AgentProfileService} [deps.profiles] - the profile service to use.
   * @param {...MaybeContextualArg<any>} [_args] - contextual arguments (unused).
   * @returns {void}
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  initialize(
    deps: { profiles?: AgentProfileService } = {},
    ..._args: MaybeContextualArg<any>
  ): void {
    if (deps.profiles) this.profilesRef = deps.profiles;
  }

  private hierarchies(): ModelService<AgentHierarchy> {
    if (!this.hierarchyRepo) {
      this.hierarchyRepo = ModelService.forModel<
        AgentHierarchy,
        ModelService<AgentHierarchy>
      >(AgentHierarchy);
    }
    return this.hierarchyRepo;
  }

  private nodes(): ModelService<AgentHierarchyNode> {
    if (!this.nodeRepo) {
      this.nodeRepo = ModelService.forModel<
        AgentHierarchyNode,
        ModelService<AgentHierarchyNode>
      >(AgentHierarchyNode);
    }
    return this.nodeRepo;
  }

  private get profiles(): AgentProfileService {
    return (
      this.profilesRef ??
      this.injectedProfiles ??
      Service.get<AgentProfileService>("harness-agent-profiles")
    );
  }

  /**
   * @description List persisted hierarchies, newest-independent and sorted by
   * name.
   * @summary Reads every hierarchy row, applies the optional
   * `namespace`/`ownerId`/`rootAgentId` filters in memory, sorts by `name`, and
   * then loads and attaches each hierarchy's nodes. Every returned node list is
   * the stable pre-order the studio tree editor consumes.
   * @param {object} [filter] - optional filters applied before loading nodes.
   * @param {string} [filter.namespace] - only hierarchies in this namespace.
   * @param {string} [filter.ownerId] - only hierarchies owned by this id.
   * @param {string} [filter.rootAgentId] - only hierarchies rooted at this agent.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView[]>} the matching hierarchy views.
   * @throws {HierarchyError} when a filter value is not a string or is too long.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async list(
    filter: { namespace?: string; ownerId?: string; rootAgentId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView[]> {
    const rows = (await this.hierarchies().select().execute(...args)) as AgentHierarchy[];
    const namespace = optionalText(filter.namespace, "namespace", MAX_NAMESPACE);
    const ownerId = optionalText(filter.ownerId, "ownerId", MAX_OWNER);
    const rootAgentId = optionalText(filter.rootAgentId, "rootAgentId", MAX_OWNER);
    const filtered = rows.filter((row) => {
      if (namespace !== undefined && row.namespace !== namespace) return false;
      if (ownerId !== undefined && row.ownerId !== ownerId) return false;
      if (rootAgentId !== undefined && row.rootAgentId !== rootAgentId) return false;
      return true;
    });
    filtered.sort((left, right) => left.name.localeCompare(right.name));
    const views: AgentHierarchyView[] = [];
    for (const row of filtered) {
      const nodes = await this.nodesOf(row.id, ...args);
      views.push(this.view(row, nodes));
    }
    return views;
  }

  /**
   * @description Fetch one hierarchy by id, with its serialised node list.
   * @param {string} id - the hierarchy id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the hierarchy view and its nodes.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async get(id: string, ...args: MaybeContextualArg<any>): Promise<AgentHierarchyView> {
    const hierarchy = await this.row(id, ...args);
    return this.view(hierarchy, await this.nodesOf(hierarchy.id, ...args));
  }

  /**
   * @description Create a hierarchy together with its implicit root node and
   * any supplied descendants.
   * @summary The root node is created from `rootAgentId` at depth 0; every entry
   * in `nodes` is attached to a parent named earlier in the list, so callers do
   * not need node ids up front. Depth and node ceilings default to the service
   * defaults and are clamped to the hard limits, and each referenced agent must
   * exist as an {@link AgentProfile}. The full tree is validated before the
   * hierarchy row is written; if node persistence fails, the hierarchy row is
   * removed again so no partial tree is left behind.
   * @param {CreateAgentHierarchyRequest} request - the create payload.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the created hierarchy view.
   * @throws {HierarchyError} when a field is missing, malformed, or too long.
   * @throws {HierarchyValidationError} when the supplied tree is structurally
   * invalid (duplicate agent, unknown parent, depth/node overrun, or a profile
   * that does not exist).
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async create(
    request: CreateAgentHierarchyRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    if (!request || typeof request !== "object") {
      throw new HierarchyError("A hierarchy create request is required");
    }
    const name = requiredText(request.name, "name", MAX_NAME);
    const rootAgentId = requiredText(request.rootAgentId, "rootAgentId", MAX_OWNER);
    const maxDepth = boundedInt(request.maxDepth, "maxDepth", DEFAULT_MAX_DEPTH, HARD_MAX_DEPTH);
    const maxNodes = boundedInt(request.maxNodes, "maxNodes", DEFAULT_MAX_NODES, HARD_MAX_NODES);
    const now = Date.now();
    const team = await this.parseTeamRules(request, ...args);
    const hierarchy = new AgentHierarchy({
      id: randomUUID(),
      name,
      description: optionalText(request.description, "description", MAX_DESCRIPTION),
      rootAgentId,
      maxDepth,
      maxNodes,
      namespace: optionalText(request.namespace, "namespace", MAX_NAMESPACE),
      ownerId: optionalText(request.ownerId, "ownerId", MAX_OWNER),
      ...team,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    await this.assertProfile(rootAgentId, "rootAgentId", ...args);

    const created: AgentHierarchyNode[] = [
      new AgentHierarchyNode({
        id: randomUUID(),
        hierarchyId: hierarchy.id,
        agentProfileId: rootAgentId,
        depth: ROOT_DEPTH,
        order: 0,
        createdAt: now,
        updatedAt: now,
      }),
    ];
    const byAgent = new Map<string, AgentHierarchyNode>([
      [rootAgentId, created[0]],
    ]);

    for (const input of this.nodeInputs(request.nodes)) {
      const parentAgentProfileId = optionalText(
        input.parentAgentProfileId,
        "parentAgentProfileId",
        MAX_OWNER
      );
      if (!parentAgentProfileId) {
        throw new HierarchyValidationError(
          `Only "${rootAgentId}" may be the root of a hierarchy`,
          [{ code: "root", message: "the root agent is implicit and cannot be repeated" }]
        );
      }
      const parent = byAgent.get(parentAgentProfileId);
      if (!parent) {
        throw new HierarchyValidationError(
          `Parent "${parentAgentProfileId}" must be created before its children`,
          [{ code: "parent", message: `unknown parent "${parentAgentProfileId}"` }]
        );
      }
      const agentProfileId = requiredText(input.agentProfileId, "agentProfileId", MAX_OWNER);
      if (byAgent.has(agentProfileId)) {
        throw new HierarchyValidationError(
          `Agent "${agentProfileId}" appears more than once in this hierarchy`,
          [{ code: "duplicate", message: `duplicate agent "${agentProfileId}"` }]
        );
      }
      await this.assertProfile(agentProfileId, "agentProfileId", ...args);
      const place = await this.parsePlaceRules(input, agentProfileId, ...args);
      const node = new AgentHierarchyNode({
        id: randomUUID(),
        hierarchyId: hierarchy.id,
        agentProfileId,
        parentNodeId: parent.id,
        depth: parent.depth + 1,
        order: optionalInt(input.order, "order", HARD_MAX_NODES) ?? 0,
        instructions: optionalText(input.instructions, "instructions", MAX_INSTRUCTIONS),
        label: optionalText(input.label, "label", MAX_LABEL),
        ...place,
        createdAt: now,
        updatedAt: now,
      });
      byAgent.set(agentProfileId, node);
      created.push(node);
    }

    const tree = this.normalize(hierarchy, created);
    await this.hierarchies().create(hierarchy, ...args);
    try {
      await this.persist([], tree.nodes, ...args);
    } catch (error: unknown) {
      await this.hierarchies().delete(hierarchy.id, ...args).catch(() => undefined);
      throw error;
    }
    return this.view(hierarchy, tree.nodes);
  }

  /**
   * @description Copy a hierarchy with every rule, phase, place and limit of the original
   * @summary Reads the hierarchy and creates another through {@link create}, with every field of
   * {@link CreateAgentHierarchyRequest} and its places, a parent always before its children. The
   * name is `<name> (copy)`, then `<name> (copy 2)`, `<name> (copy 3)`, the first one no
   * hierarchy has, cut so the whole has at most {@link MAX_NAME} characters. The agents are the
   * same ones; the original does not change.
   * @param {string} id - the hierarchy id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the created copy.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyValidationError} when an agent of the original is gone.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async copy(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    const source = await this.get(id, ...args);
    const taken = new Set((await this.list({}, ...args)).map((team) => team.name));
    let name: string;
    for (let count = 1; ; count += 1) {
      const suffix = count === 1 ? " (copy)" : ` (copy ${count})`;
      name = `${source.name.slice(0, MAX_NAME - suffix.length)}${suffix}`;
      if (!taken.has(name)) break;
    }
    const request: CreateAgentHierarchyRequest = {
      name,
      description: source.description,
      rootAgentId: source.rootAgentId,
      maxDepth: source.maxDepth,
      maxNodes: source.maxNodes,
      namespace: source.namespace,
      ownerId: source.ownerId,
      reviewerAgentId: source.reviewerAgentId,
      approveSubtasks: source.approveSubtasks,
      approveMain: source.approveMain,
      reviewRounds: source.reviewRounds,
      tasksAtOnce: source.tasksAtOnce,
      delivery: source.delivery,
      rules: source.rules,
      reviewCriteria: source.reviewCriteria,
      unlimitedReview: source.unlimitedReview,
      phases: source.phases,
      leadCheckMinutes: source.leadCheckMinutes,
      nodes: source.nodes
        .filter((node) => node.parentAgentProfileId)
        .map((node) => ({
          agentProfileId: node.agentProfileId,
          parentAgentProfileId: node.parentAgentProfileId,
          instructions: node.instructions,
          label: node.label,
          order: node.order,
          reviewerAgentId: node.reviewerAgentId,
          onFailure: node.onFailure,
        })),
    };
    return this.create(request, ...args);
  }

  /**
   * @description Patch hierarchy metadata and/or re-point the root agent.
   * @summary Omitted fields keep their current value. Changing `rootAgentId`
   * re-points the existing root node to the new profile and is rejected when the
   * new agent is already a node or the tree would become invalid. Lowering
   * `maxDepth`/`maxNodes` below the current tree is rejected by validation.
   * @param {string} id - the hierarchy id.
   * @param {UpdateAgentHierarchyRequest} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyError} when a supplied field is malformed or too long.
   * @throws {HierarchyError} (409) while the team is at work, when the main agent changes.
   * @throws {HierarchyValidationError} when the resulting tree is invalid.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async update(
    id: string,
    patch: UpdateAgentHierarchyRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    if (!patch || typeof patch !== "object") {
      throw new HierarchyError("A hierarchy update request is required");
    }
    const rootAgentId =
      patch.rootAgentId === undefined
        ? hierarchy.rootAgentId
        : requiredText(patch.rootAgentId, "rootAgentId", MAX_OWNER);
    let candidate = nodes;
    if (rootAgentId !== hierarchy.rootAgentId) {
      await this.assertNotAtWork(hierarchy.id, "any", ...args);
      await this.assertProfile(rootAgentId, "rootAgentId", ...args);
      const root = nodes.find((node) => !node.parentNodeId);
      if (!root) {
        throw new HierarchyValidationError(
          `Hierarchy "${hierarchy.id}" has no root node`,
          [{ code: "root", message: "missing root node" }]
        );
      }
      if (
        nodes.some(
          (node) => node.agentProfileId === rootAgentId && node.id !== root.id
        )
      ) {
        throw new HierarchyValidationError(
          `Agent "${rootAgentId}" is already a node in this hierarchy`,
          [{ code: "duplicate", message: "root agent already present" }]
        );
      }
      const now = Date.now();
      candidate = nodes.map((node) =>
        node.id === root.id
          ? new AgentHierarchyNode({
              ...node,
              agentProfileId: rootAgentId,
              updatedAt: now,
            })
          : node
      );
    }
    const team = await this.updateTeamRules(hierarchy, patch, ...args);
    const next = new AgentHierarchy({
      ...hierarchy,
      name:
        patch.name === undefined
          ? hierarchy.name
          : requiredText(patch.name, "name", MAX_NAME),
      description:
        patch.description === undefined
          ? hierarchy.description
          : optionalText(patch.description, "description", MAX_DESCRIPTION),
      rootAgentId,
      maxDepth:
        patch.maxDepth === undefined
          ? hierarchy.maxDepth
          : boundedInt(patch.maxDepth, "maxDepth", hierarchy.maxDepth, HARD_MAX_DEPTH),
      maxNodes:
        patch.maxNodes === undefined
          ? hierarchy.maxNodes
          : boundedInt(patch.maxNodes, "maxNodes", hierarchy.maxNodes, HARD_MAX_NODES),
      namespace:
        patch.namespace === undefined
          ? hierarchy.namespace
          : optionalText(patch.namespace, "namespace", MAX_NAMESPACE),
      ownerId:
        patch.ownerId === undefined
          ? hierarchy.ownerId
          : optionalText(patch.ownerId, "ownerId", MAX_OWNER),
      revision: hierarchy.revision + 1,
      updatedAt: Date.now(),
    });
    // `Model` skips an `undefined` given to the constructor, and storage clears only on an
    // explicit `null`: a field the patch cleared is written as `null` here.
    for (const [key, value] of Object.entries(team)) {
      (next as unknown as Record<string, unknown>)[key] =
        value === undefined ? null : value;
    }
    const tree = this.normalize(next, candidate);
    await this.persist(nodes, tree.nodes, ...args);
    await this.hierarchies().update(next, ...args);
    return this.view(next, tree.nodes);
  }

  /**
   * @description Delete a hierarchy and every node it owns.
   * @summary Removes each node row first, then the hierarchy row; the root and
   * all descendants go with it.
   * @param {string} id - the hierarchy id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>}
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyError} (409) while the team is at work.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    await this.assertNotAtWork(hierarchy.id, "any", ...args);
    for (const node of nodes) {
      await this.nodes().delete(node.id, ...args);
    }
    await this.hierarchies().delete(hierarchy.id, ...args);
  }

  /**
   * @description Append one child node to an existing hierarchy.
   * @summary Omitting `parentAgentProfileId` attaches the new node under the
   * root orchestrator; otherwise the parent must already be in the tree. A
   * profile may appear at most once per hierarchy. When `order` is omitted the
   * node is placed after its current siblings, and the whole tree is re-validated
   * before anything is persisted.
   * @param {string} id - the hierarchy id.
   * @param {AddAgentHierarchyNodeRequest} request - the node to add.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyValidationError} when the parent is unknown, the agent is a
   * duplicate, the profile does not exist, or the tree would overrun its limits.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async addNode(
    id: string,
    request: AddAgentHierarchyNodeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    if (!request || typeof request !== "object") {
      throw new HierarchyError("A hierarchy node request is required");
    }
    const agentProfileId = requiredText(
      request.agentProfileId,
      "agentProfileId",
      MAX_OWNER
    );
    if (nodes.some((node) => node.agentProfileId === agentProfileId)) {
      throw new HierarchyValidationError(
        `Agent "${agentProfileId}" appears more than once in this hierarchy`,
        [{ code: "duplicate", message: `duplicate agent "${agentProfileId}"` }]
      );
    }
    const parentAgentProfileId =
      optionalText(request.parentAgentProfileId, "parentAgentProfileId", MAX_OWNER) ??
      hierarchy.rootAgentId;
    const parent = nodes.find((node) => node.agentProfileId === parentAgentProfileId);
    if (!parent) {
      throw new HierarchyValidationError(
        `Parent "${parentAgentProfileId}" is not part of hierarchy "${hierarchy.id}"`,
        [{ code: "parent", message: `unknown parent "${parentAgentProfileId}"` }]
      );
    }
    await this.assertProfile(agentProfileId, "agentProfileId", ...args);
    const place = await this.parsePlaceRules(request, agentProfileId, ...args);
    const now = Date.now();
    const siblings = nodes.filter((node) => node.parentNodeId === parent.id);
    const order =
      optionalInt(request.order, "order", HARD_MAX_NODES) ??
      siblings.reduce((max, node) => Math.max(max, node.order), -1) + 1;
    const node = new AgentHierarchyNode({
      id: randomUUID(),
      hierarchyId: hierarchy.id,
      agentProfileId,
      parentNodeId: parent.id,
      depth: parent.depth + 1,
      order,
      instructions: optionalText(request.instructions, "instructions", MAX_INSTRUCTIONS),
      label: optionalText(request.label, "label", MAX_LABEL),
      ...place,
      createdAt: now,
      updatedAt: now,
    });
    const tree = this.normalize(hierarchy, [...nodes, node]);
    await this.persist(nodes, tree.nodes, ...args);
    const next = await this.touch(hierarchy, ...args);
    return this.view(next, tree.nodes);
  }

  /**
   * @description Patch one hierarchy node's parent, instructions, label, or
   * order.
   * @summary Moving a node under another parent re-computes the depths of its
   * whole subtree and re-validates the tree. The root node cannot be re-parented
   * (change `rootAgentId` instead) and a node cannot become its own parent.
   * Passing `null` for `instructions`/`label` clears the override.
   * @param {string} id - the hierarchy id.
   * @param {string} nodeId - the node to patch.
   * @param {UpdateAgentHierarchyNodeRequest} patch - the fields to change.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @throws {HierarchyNotFoundError} when the hierarchy or node does not exist.
   * @throws {HierarchyError} (409) while the team is at work, when a place whose agent has an open task is moved.
   * @throws {HierarchyValidationError} when the move would create a cycle, point
   * at an unknown parent, or break a structural invariant.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async updateNode(
    id: string,
    nodeId: string,
    patch: UpdateAgentHierarchyNodeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    const node = this.findNode(nodes, nodeId, hierarchy.id);
    if (!patch || typeof patch !== "object") {
      throw new HierarchyError("A hierarchy node update request is required");
    }
    const now = Date.now();
    const nextNode = new AgentHierarchyNode({ ...node, updatedAt: now });
    if (patch.parentAgentProfileId !== undefined) {
      if (!node.parentNodeId) {
        throw new HierarchyValidationError(
          `The root node of hierarchy "${hierarchy.id}" cannot be re-parented; change rootAgentId instead`,
          [{ code: "root", message: "cannot re-parent the root node" }]
        );
      }
      if (patch.parentAgentProfileId === null) {
        throw new HierarchyValidationError(
          `A hierarchy has a single root; to attach under the root use "${hierarchy.rootAgentId}"`,
          [{ code: "parent", message: "null parent is not allowed" }]
        );
      }
      const parentAgentProfileId = requiredText(
        patch.parentAgentProfileId,
        "parentAgentProfileId",
        MAX_OWNER
      );
      const parent = nodes.find(
        (entry) => entry.agentProfileId === parentAgentProfileId
      );
      if (!parent) {
        throw new HierarchyValidationError(
          `Parent "${parentAgentProfileId}" is not part of hierarchy "${hierarchy.id}"`,
          [{ code: "parent", message: `unknown parent "${parentAgentProfileId}"` }]
        );
      }
      if (parent.id === node.id) {
        throw new HierarchyValidationError(
          "A node cannot be its own parent",
          [{ code: "cycle", message: "self-parent" }]
        );
      }
      nextNode.parentNodeId = parent.id;
    }
    if (patch.instructions !== undefined) {
      nextNode.instructions = (
        patch.instructions === null
          ? null
          : optionalText(patch.instructions, "instructions", MAX_INSTRUCTIONS)
      ) as unknown as string | undefined;
    }
    if (patch.label !== undefined) {
      nextNode.label = (
        patch.label === null
          ? null
          : optionalText(patch.label, "label", MAX_LABEL)
      ) as unknown as string | undefined;
    }
    if (patch.order !== undefined) {
      nextNode.order =
        optionalInt(patch.order, "order", HARD_MAX_NODES) ?? nextNode.order;
    }
    if (patch.reviewerAgentId !== undefined) {
      if (patch.reviewerAgentId === null) {
        nextNode.reviewerAgentId = null as unknown as string | undefined;
      } else {
        const reviewerAgentId = optionalText(
          patch.reviewerAgentId,
          "reviewerAgentId",
          MAX_OWNER
        );
        if (reviewerAgentId !== undefined) {
          await this.assertReviewer(
            reviewerAgentId,
            "reviewerAgentId",
            node.agentProfileId,
            ...args
          );
        }
        nextNode.reviewerAgentId = reviewerAgentId ?? (null as unknown as string | undefined);
      }
    }
    if (patch.onFailure !== undefined) {
      nextNode.onFailure =
        patch.onFailure === null
          ? (null as unknown as "requester" | "person" | undefined)
          : optionalChoice(patch.onFailure, "onFailure", ON_FAILURE);
    }
    const candidate = nodes.map((entry) =>
      entry.id === node.id ? nextNode : entry
    );
    if (nextNode.parentNodeId !== node.parentNodeId) {
      await this.assertNotAtWork(hierarchy.id, [node.agentProfileId], ...args);
    }
    const tree = this.normalize(hierarchy, candidate);
    await this.persist(nodes, tree.nodes, ...args);
    const next = await this.touch(hierarchy, ...args);
    return this.view(next, tree.nodes);
  }

  /**
   * @description Remove a node and its entire subtree from a hierarchy.
   * @summary The root node cannot be removed; delete the hierarchy or change
   * `rootAgentId` instead. Every descendant of the target node is deleted with
   * it, then the remaining sibling order is normalised.
   * @param {string} id - the hierarchy id.
   * @param {string} nodeId - the node to remove.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @throws {HierarchyNotFoundError} when the hierarchy or node does not exist.
   * @throws {HierarchyError} (409) while the team is at work, when a place whose agent has an open task is removed.
   * @throws {HierarchyValidationError} when the target is the root node.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async removeNode(
    id: string,
    nodeId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    const node = this.findNode(nodes, nodeId, hierarchy.id);
    if (!node.parentNodeId) {
      throw new HierarchyValidationError(
        `The root node of hierarchy "${hierarchy.id}" cannot be removed; delete the hierarchy or change rootAgentId`,
        [{ code: "root", message: "cannot remove the root node" }]
      );
    }
    const doomed = new Set<string>([node.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const entry of nodes) {
        if (
          entry.parentNodeId &&
          doomed.has(entry.parentNodeId) &&
          !doomed.has(entry.id)
        ) {
          doomed.add(entry.id);
          grew = true;
        }
      }
    }
    await this.assertNotAtWork(
      hierarchy.id,
      nodes
        .filter((entry) => doomed.has(entry.id))
        .map((entry) => entry.agentProfileId),
      ...args
    );
    for (const entry of nodes) {
      if (doomed.has(entry.id)) await this.nodes().delete(entry.id, ...args);
    }
    const remaining = nodes.filter((entry) => !doomed.has(entry.id));
    const tree = this.normalize(hierarchy, remaining);
    await this.persist(nodes, tree.nodes, ...args);
    const next = await this.touch(hierarchy, ...args);
    return this.view(next, tree.nodes);
  }

  /**
   * @description Apply a new sibling order under one parent.
   * @summary Every supplied node id must already be a child of `parentNodeId`
   * (or a root-level node when the parent is omitted); the list becomes the new
   * contiguous order, duplicate ids are rejected, and any siblings not listed
   * keep their relative order after the selected ones.
   * @param {string} id - the hierarchy id.
   * @param {ReorderAgentHierarchyRequest} request - the parent and ordered ids.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentHierarchyView>} the updated hierarchy view.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyError} when `nodeIds` is empty or not an array.
   * @throws {HierarchyValidationError} when the parent is unknown or a listed
   * node is not a sibling under that parent.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async reorder(
    id: string,
    request: ReorderAgentHierarchyRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyView> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    if (!request || !Array.isArray(request.nodeIds) || !request.nodeIds.length) {
      throw new HierarchyError("nodeIds must be a non-empty array");
    }
    const parentNodeId =
      optionalText(request.parentNodeId, "parentNodeId", MAX_OWNER) ??
      nodes.find((node) => !node.parentNodeId)?.id;
    const parent = parentNodeId
      ? nodes.find((node) => node.id === parentNodeId)
      : undefined;
    if (!parent) {
      throw new HierarchyValidationError(
        `Parent node "${String(request.parentNodeId)}" is not part of hierarchy "${hierarchy.id}"`,
        [{ code: "parent", message: "unknown parent node" }]
      );
    }
    const siblings = nodes
      .filter((node) => node.parentNodeId === parent.id)
      .sort(compareSiblings);
    const ids = request.nodeIds.map((rawId) =>
      requiredText(rawId, "nodeIds", MAX_OWNER)
    );
    const selected = new Map<string, AgentHierarchyNode>();
    for (const key of ids) {
      if (selected.has(key)) {
        throw new HierarchyValidationError(
          `Node "${key}" was listed more than once`,
          [{ code: "duplicate", message: "duplicate node id" }]
        );
      }
      const sibling = siblings.find((node) => node.id === key);
      if (!sibling) {
        throw new HierarchyValidationError(
          `Node "${key}" is not a child of "${parent.id}"`,
          [{ code: "parent", message: "node is not a sibling under the target parent" }]
        );
      }
      selected.set(key, sibling);
    }
    const ordered = [
      ...ids.map((key) => selected.get(key)!),
      ...siblings.filter((node) => !selected.has(node.id)),
    ];
    const desired = new Map<string, number>();
    ordered.forEach((node, index) => desired.set(node.id, index));
    const now = Date.now();
    const candidate = nodes.map((entry) => {
      const order = desired.get(entry.id);
      if (order === undefined || order === entry.order) return entry;
      return new AgentHierarchyNode({ ...entry, order, updatedAt: now });
    });
    const tree = this.normalize(hierarchy, candidate);
    await this.persist(nodes, tree.nodes, ...args);
    const next = await this.touch(hierarchy, ...args);
    return this.view(next, tree.nodes);
  }

  /**
   * @description Resolve a hierarchy into a fully expanded, ready-to-run tree.
   * @summary Re-validates the persisted rows, normalises depths and sibling
   * order, then expands every node with its referenced {@link AgentProfile} so
   * the agentic runtime can delegate to each child with its own persona,
   * model, tools, and per-node `instructions` override. This is the contract
   * {@link AgenticRunService.start} consumes through `hierarchyId` or
   * `resolveByRoot`.
   * @param {string} id - the hierarchy id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<ResolvedAgentHierarchy>} the expanded tree.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyValidationError} when the persisted tree is invalid or a
   * referenced agent profile no longer exists.
   * @mermaid
   * sequenceDiagram
   *   autonumber
   *   participant C as Client
   *   participant HC as AgentHierarchyService
   *   participant AP as AgentProfileService
   *   participant AR as AgenticRunService
   *   C->>HC: create({ rootAgentId, nodes })
   *   activate HC
   *   HC->>AP: runtimeOf(agentProfileId) for each referenced agent
   *   activate AP
   *   AP-->>HC: AgentRuntime
   *   deactivate AP
   *   HC-->>C: AgentHierarchyView
   *   deactivate HC
   *   C->>HC: resolve(hierarchyId)
   *   activate HC
   *   HC->>AP: runtimeOf(agentProfileId) per node
   *   activate AP
   *   AP-->>HC: AgentRuntime
   *   deactivate AP
   *   HC-->>C: ResolvedAgentHierarchy
   *   deactivate HC
   *   C->>AR: start({ rootAgentId, hierarchyId, prompt })
   *   activate AR
   *   AR->>HC: resolve(hierarchyId) / resolveByRoot(rootAgentId)
   *   activate HC
   *   HC-->>AR: ResolvedAgentHierarchy
   *   deactivate HC
   *   AR-->>C: AgenticRunView
   *   deactivate AR
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async resolve(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<ResolvedAgentHierarchy> {
    const hierarchy = await this.row(id, ...args);
    const nodes = await this.nodesOf(hierarchy.id, ...args);
    const tree = this.normalize(hierarchy, nodes);
    return this.expand(hierarchy, tree, ...args);
  }

  /**
   * @description Resolve the newest hierarchy rooted at a given agent.
   * @summary Looks up every hierarchy whose `rootAgentId` matches, scoped by the
   * optional namespace/owner filter, picks the most recently updated one, and
   * resolves it. Returns `undefined` when the agent has no hierarchy, which lets
   * the agentic runtime fall back to `childAgentIds`/`settings.delegates`.
   * @param {string} rootAgentId - the root agent profile id.
   * @param {object} [filter] - optional namespace/owner scoping.
   * @param {string} [filter.namespace] - only hierarchies in this namespace.
   * @param {string} [filter.ownerId] - only hierarchies owned by this id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<ResolvedAgentHierarchy|undefined>} the newest resolved
   * tree, or `undefined` when none matches.
   * @throws {HierarchyError} when `rootAgentId` is missing or malformed.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async resolveByRoot(
    rootAgentId: string,
    filter: { namespace?: string; ownerId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ResolvedAgentHierarchy | undefined> {
    const root = requiredText(rootAgentId, "rootAgentId", MAX_OWNER);
    const rows = await this.list({ ...filter, rootAgentId: root }, ...args);
    if (!rows.length) return undefined;
    rows.sort((left, right) => right.updatedAt - left.updatedAt);
    return this.resolve(rows[0].id, ...args);
  }

  /**
   * @description Configure the defaults a team uses for the fields it does not store.
   * @summary The agents settings row pushes them at the start and after every save, so a
   * new value reaches the teams with no restart. Before anybody configures them, the
   * defaults are 2 review rounds and 3 tasks at once.
   * @param {object} defaults - the defaults to apply.
   * @param {number} defaults.reviewRounds - review rounds of a team that sets none.
   * @param {number} defaults.tasksAtOnce - tasks at once of a team that sets none.
   * @param {...MaybeContextualArg<any>} _args - contextual arguments (unused).
   * @returns {void}
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  configureTeamDefaults(
    defaults: { reviewRounds: number; tasksAtOnce: number },
    ..._args: MaybeContextualArg<any>
  ): void {
    if (
      typeof defaults?.reviewRounds === "number" &&
      Number.isFinite(defaults.reviewRounds)
    ) {
      this.teamDefaults.reviewRounds = defaults.reviewRounds;
    }
    if (
      typeof defaults?.tasksAtOnce === "number" &&
      Number.isFinite(defaults.tasksAtOnce)
    ) {
      this.teamDefaults.tasksAtOnce = defaults.tasksAtOnce;
    }
  }

  /**
   * @description Give the service the owner that answers whether a team is at work
   * @summary One check at a time: a new one replaces the previous. While the check
   * answers a team at work, deleting it, changing its main agent or taking out a place
   * whose agent has an open task is refused with `409` naming the task.
   * @param {function(string, ...MaybeContextualArg<any>): Promise<TeamAtWork | undefined>} check - answers the open work of the team, or `undefined`.
   * @returns {function(): void} stops the check.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  useInUse(
    check: (
      teamId: string,
      ...args: MaybeContextualArg<any>
    ) => Promise<TeamAtWork | undefined>
  ): () => void {
    this.inUseCheck = check;
    return () => {
      if (this.inUseCheck === check) this.inUseCheck = undefined;
    };
  }

  /**
   * @description The defaults a team uses for the fields it does not store
   * @summary A copy of the defaults pushed by the agents settings row (2 review
   * rounds and 3 tasks at once before anybody configures them).
   * @returns {{ reviewRounds: number; tasksAtOnce: number }} the defaults.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  defaults(): { reviewRounds: number; tasksAtOnce: number } {
    return { ...this.teamDefaults };
  }

  /**
   * @description Refuse a change while the team has open work
   * @param {string} teamId - the team.
   * @param {readonly string[] | "any"} scope - the agents that leave the team, or `any` for a change that makes the team rest first.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>}
   * @throws {HierarchyError} `409` naming the title of the open main task.
   * @private
   */
  private async assertNotAtWork(
    teamId: string,
    scope: readonly string[] | "any",
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!this.inUseCheck) return;
    const atWork = await this.inUseCheck(teamId, ...args);
    if (!atWork) return;
    const blocked =
      scope === "any" ||
      scope.some((agentId) => atWork.agents.includes(agentId));
    if (!blocked) return;
    throw new HierarchyError(
      `The team is at work on "${atWork.title}". Finish or cancel it first.`,
      409
    );
  }

  /**
   * @description The rules of a team, as they apply to each agent of its tree.
   * @summary Resolves the tree once and fills every field the team or its places do
   * not store with its default: review rounds and tasks at once with the defaults
   * of the agents settings (2 and 3 before anybody configures them), subtask
   * approval with the reviewer, main approval with the person, delivery with a
   * merge, rules with an empty text and failure notice with the requester. The
   * reviewer of a place wins over the reviewer of the team, and an agent never
   * reviews its own work.
   * @param {string} teamId - the hierarchy id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<TeamRules>} the rules that hold for the team.
   * @throws {HierarchyNotFoundError} when no hierarchy has that id.
   * @throws {HierarchyValidationError} when the persisted tree is invalid.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  async rulesOf(
    teamId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamRules> {
    const resolved = await this.resolve(teamId, ...args);
    const nodes = new Map<string, ResolvedAgentHierarchyNode>();
    const parentOf = new Map<string, string | undefined>();
    const childrenOf = new Map<string, string[]>();
    const walk = (
      node: ResolvedAgentHierarchyNode,
      parent: string | undefined
    ): void => {
      nodes.set(node.agentProfileId, node);
      parentOf.set(node.agentProfileId, parent);
      childrenOf.set(
        node.agentProfileId,
        node.children.map((child) => child.agentProfileId)
      );
      for (const child of node.children) walk(child, node.agentProfileId);
    };
    walk(resolved.root, undefined);
    const defaults = { ...this.teamDefaults };
    return {
      teamId: resolved.hierarchyId,
      leadAgentId: resolved.root.agentProfileId,
      reviewerOf: (agentId) => {
        const reviewer =
          nodes.get(agentId)?.reviewerAgentId ?? resolved.reviewerAgentId;
        return reviewer && reviewer !== agentId ? reviewer : undefined;
      },
      onFailureOf: (agentId) =>
        nodes.get(agentId)?.onFailure ?? "requester",
      approveSubtasks: resolved.approveSubtasks ?? "reviewer",
      approveMain: resolved.approveMain ?? "person",
      reviewRounds: resolved.unlimitedReview
        ? Number.POSITIVE_INFINITY
        : resolved.reviewRounds ?? defaults.reviewRounds,
      reviewCriteria: resolved.reviewCriteria ?? "",
      leadCheckMinutes: resolved.leadCheckMinutes,
      tasksAtOnce: resolved.tasksAtOnce ?? defaults.tasksAtOnce,
      delivery: resolved.delivery ?? "merge",
      rules: resolved.rules ?? "",
      under: (agentId) => {
        const out: string[] = [];
        const visit = (id: string): void => {
          for (const child of childrenOf.get(id) ?? []) {
            out.push(child);
            visit(child);
          }
        };
        visit(agentId);
        return out;
      },
      above: (agentId) => parentOf.get(agentId),
      members: () => [...nodes.keys()],
      instructionsOf: (agentId) => nodes.get(agentId)?.instructions,
      positionOf: (agentId) => {
        if (agentId === resolved.root.agentProfileId) return "lead";
        if (nodes.has(agentId) && (childrenOf.get(agentId)?.length ?? 0) > 0) {
          return "middle";
        }
        return "worker";
      },
      phasesOf: (position: TeamPosition) => {
        const phases = resolved.phases ?? {};
        const out: Array<{
          name: TeamPhaseName;
          instructions?: string;
          skills: string[];
        }> = [];
        for (const name of TEAM_ROLE_PHASES[position] ?? []) {
          const phase = phases[name];
          if (!phase) continue;
          const instructions = phase.instructions?.trim();
          const skills = phase.skills ?? [];
          if (!instructions && !skills.length) continue;
          out.push({
            name,
            ...(instructions ? { instructions } : {}),
            skills: [...skills],
          });
        }
        return out;
      },
    };
  }

  private async parseTeamRules(
    source: CreateAgentHierarchyRequest,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{
    reviewerAgentId?: string;
    approveSubtasks?: "reviewer" | "person";
    approveMain?: "person" | "reviewer";
    reviewRounds?: number;
    tasksAtOnce?: number;
    delivery?: "merge" | "pull-request";
    rules?: string;
    reviewCriteria?: string;
    unlimitedReview?: boolean;
    phases?: TeamPhases;
    leadCheckMinutes?: number;
  }> {
    const reviewerAgentId = optionalText(
      source.reviewerAgentId,
      "reviewerAgentId",
      MAX_OWNER
    );
    if (reviewerAgentId !== undefined) {
      await this.assertReviewer(
        reviewerAgentId,
        "reviewerAgentId",
        undefined,
        ...args
      );
    }
    let unlimitedReview: boolean | undefined;
    if (source.unlimitedReview !== undefined && source.unlimitedReview !== null) {
      if (typeof source.unlimitedReview !== "boolean") {
        throw new HierarchyError("unlimitedReview must be true or false");
      }
      unlimitedReview = source.unlimitedReview ? true : undefined;
    }
    return {
      reviewerAgentId,
      approveSubtasks: optionalChoice(
        source.approveSubtasks,
        "approveSubtasks",
        APPROVE_SUBTASKS
      ),
      approveMain: optionalChoice(source.approveMain, "approveMain", APPROVE_MAIN),
      reviewRounds: optionalRangedNumber(
        source.reviewRounds,
        "reviewRounds",
        MIN_REVIEW_ROUNDS,
        MAX_REVIEW_ROUNDS
      ),
      tasksAtOnce: optionalRangedNumber(
        source.tasksAtOnce,
        "tasksAtOnce",
        MIN_TASKS_AT_ONCE,
        MAX_TASKS_AT_ONCE
      ),
      delivery: optionalChoice(source.delivery, "delivery", DELIVERY),
      rules: optionalText(source.rules, "rules", MAX_RULES),
      reviewCriteria: optionalText(
        source.reviewCriteria,
        "reviewCriteria",
        MAX_REVIEW_CRITERIA
      ),
      unlimitedReview,
      phases: parsePhases(source.phases, "phases"),
      leadCheckMinutes: optionalRangedNumber(
        source.leadCheckMinutes,
        "leadCheckMinutes",
        MIN_LEAD_CHECK_MINUTES,
        MAX_LEAD_CHECK_MINUTES
      ),
    };
  }

  private async updateTeamRules(
    hierarchy: AgentHierarchy,
    patch: UpdateAgentHierarchyRequest,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{
    reviewerAgentId?: string;
    approveSubtasks?: "reviewer" | "person";
    approveMain?: "person" | "reviewer";
    reviewRounds?: number;
    tasksAtOnce?: number;
    delivery?: "merge" | "pull-request";
    rules?: string;
    reviewCriteria?: string;
    unlimitedReview?: boolean;
    phases?: TeamPhases;
    leadCheckMinutes?: number;
  }> {
    let reviewerAgentId = hierarchy.reviewerAgentId;
    if (patch.reviewerAgentId === null) {
      reviewerAgentId = undefined;
    } else if (patch.reviewerAgentId !== undefined) {
      reviewerAgentId = optionalText(
        patch.reviewerAgentId,
        "reviewerAgentId",
        MAX_OWNER
      );
      if (reviewerAgentId !== undefined) {
        await this.assertReviewer(
          reviewerAgentId,
          "reviewerAgentId",
          undefined,
          ...args
        );
      }
    }
    const choice = <T extends string>(
      field: keyof UpdateAgentHierarchyRequest,
      values: readonly T[]
    ): T | undefined => {
      const value = patch[field];
      if (value === undefined) {
        return hierarchy[field as keyof AgentHierarchy] as T | undefined;
      }
      if (value === null) return undefined;
      return optionalChoice(value, field, values);
    };
    const number = (
      field: "reviewRounds" | "tasksAtOnce" | "leadCheckMinutes",
      min: number,
      max: number
    ): number | undefined => {
      const value = patch[field];
      if (value === undefined) return hierarchy[field];
      if (value === null) return undefined;
      return optionalRangedNumber(value, field, min, max);
    };
    let unlimitedReview: boolean | undefined = hierarchy.unlimitedReview;
    if (patch.unlimitedReview !== undefined) {
      if (patch.unlimitedReview === null) {
        unlimitedReview = undefined;
      } else if (typeof patch.unlimitedReview !== "boolean") {
        throw new HierarchyError("unlimitedReview must be true or false");
      } else {
        unlimitedReview = patch.unlimitedReview ? true : undefined;
      }
    }
    const phases =
      patch.phases === undefined
        ? hierarchy.phases
        : patch.phases === null
          ? undefined
          : parsePhases(patch.phases, "phases");
    return {
      reviewerAgentId,
      approveSubtasks: choice("approveSubtasks", APPROVE_SUBTASKS),
      approveMain: choice("approveMain", APPROVE_MAIN),
      reviewRounds: number("reviewRounds", MIN_REVIEW_ROUNDS, MAX_REVIEW_ROUNDS),
      tasksAtOnce: number("tasksAtOnce", MIN_TASKS_AT_ONCE, MAX_TASKS_AT_ONCE),
      delivery: choice("delivery", DELIVERY),
      rules:
        patch.rules === undefined
          ? hierarchy.rules
          : patch.rules === null
            ? undefined
            : optionalText(patch.rules, "rules", MAX_RULES),
      reviewCriteria:
        patch.reviewCriteria === undefined
          ? hierarchy.reviewCriteria
          : patch.reviewCriteria === null
            ? undefined
            : optionalText(
                patch.reviewCriteria,
                "reviewCriteria",
                MAX_REVIEW_CRITERIA
              ),
      unlimitedReview,
      phases,
      leadCheckMinutes: number(
        "leadCheckMinutes",
        MIN_LEAD_CHECK_MINUTES,
        MAX_LEAD_CHECK_MINUTES
      ),
    };
  }

  private async parsePlaceRules(
    source: { reviewerAgentId?: unknown; onFailure?: unknown },
    agentProfileId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{
    reviewerAgentId?: string;
    onFailure?: "requester" | "person";
  }> {
    const reviewerAgentId = optionalText(
      source.reviewerAgentId,
      "reviewerAgentId",
      MAX_OWNER
    );
    if (reviewerAgentId !== undefined) {
      await this.assertReviewer(
        reviewerAgentId,
        "reviewerAgentId",
        agentProfileId,
        ...args
      );
    }
    return {
      reviewerAgentId,
      onFailure: optionalChoice(source.onFailure, "onFailure", ON_FAILURE),
    };
  }

  private async assertReviewer(
    reviewerAgentId: string,
    field: string,
    selfAgentId: string | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    if (selfAgentId !== undefined && reviewerAgentId === selfAgentId) {
      throw new HierarchyError("An agent cannot review its own work");
    }
    try {
      await this.profiles.getStored(reviewerAgentId, ...args);
    } catch (error: unknown) {
      if (error instanceof HarnessError && error.code === 404) {
        throw new HierarchyError(
          `${field} "${reviewerAgentId}" does not name an agent profile`
        );
      }
      throw error instanceof HarnessError ? error : new HierarchyError(error);
    }
  }

  private nodeInputs(value: unknown): AgentHierarchyNodeInput[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      throw new HierarchyError("nodes must be an array");
    }
    if (value.length > HARD_MAX_NODES) {
      throw new HierarchyError(`nodes must contain at most ${HARD_MAX_NODES} entries`);
    }
    const inputs: AgentHierarchyNodeInput[] = [];
    for (let index = 0; index < value.length; index++) {
      const entry = value[index];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new HierarchyValidationError(
          `nodes[${index}] must be an object`,
          [{ code: "nodes", message: `nodes[${index}] must be an object` }]
        );
      }
      inputs.push(entry as AgentHierarchyNodeInput);
    }
    return inputs;
  }

  private async assertProfile(
    agentProfileId: string,
    field: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuntime> {
    try {
      return await this.profiles.runtimeOf(agentProfileId, undefined, undefined, ...args);
    } catch (error: unknown) {
      if (error instanceof HarnessError && error.code === 404) {
        throw new HierarchyValidationError(
          `${field} "${agentProfileId}" does not name an agent profile`,
          [{ code: "profile", message: `agent profile "${agentProfileId}" was not found` }]
        );
      }
      throw error instanceof HarnessError ? error : new HierarchyError(error);
    }
  }

  private findNode(
    nodes: AgentHierarchyNode[],
    nodeId: string,
    hierarchyId: string
  ): AgentHierarchyNode {
    const key = requiredText(nodeId, "nodeId", MAX_OWNER);
    const node = nodes.find((entry) => entry.id === key);
    if (!node) {
      throw new HierarchyNotFoundError(
        `Hierarchy node "${key}" was not found in "${hierarchyId}"`
      );
    }
    return node;
  }

  private normalize(
    hierarchy: AgentHierarchy,
    input: AgentHierarchyNode[]
  ): NormalizedTree {
    const issues: Array<{ code: string; message: string }> = [];
    if (hierarchy.maxDepth > HARD_MAX_DEPTH) {
      issues.push({
        code: "maxDepth",
        message: `maxDepth cannot exceed ${HARD_MAX_DEPTH}`,
      });
    }
    if (hierarchy.maxNodes > HARD_MAX_NODES) {
      issues.push({
        code: "maxNodes",
        message: `maxNodes cannot exceed ${HARD_MAX_NODES}`,
      });
    }
    if (input.length > HARD_MAX_NODES) {
      issues.push({
        code: "maxNodes",
        message: `a hierarchy cannot contain more than ${HARD_MAX_NODES} nodes`,
      });
    } else if (input.length > hierarchy.maxNodes) {
      issues.push({
        code: "maxNodes",
        message: `this hierarchy is limited to ${hierarchy.maxNodes} nodes`,
      });
    }

    const byId = new Map<string, AgentHierarchyNode>();
    const byAgent = new Map<string, AgentHierarchyNode>();
    for (const node of input) {
      if (byId.has(node.id)) {
        issues.push({ code: "duplicate", message: `duplicate node "${node.id}"` });
        continue;
      }
      byId.set(node.id, node);
      const existing = byAgent.get(node.agentProfileId);
      if (existing) {
        issues.push({
          code: "duplicate",
          message: `agent "${node.agentProfileId}" appears more than once`,
        });
      } else {
        byAgent.set(node.agentProfileId, node);
      }
    }
    for (const node of input) {
      if (!node.parentNodeId) continue;
      if (node.parentNodeId === node.id) {
        issues.push({ code: "cycle", message: `node "${node.id}" is its own parent` });
      } else if (!byId.has(node.parentNodeId)) {
        issues.push({
          code: "parent",
          message: `node "${node.id}" references parent "${node.parentNodeId}" outside this hierarchy`,
        });
      }
    }

    const roots = input.filter((node) => !node.parentNodeId);
    if (roots.length !== 1) {
      issues.push({
        code: "root",
        message: `a hierarchy must have exactly one root node (found ${roots.length})`,
      });
    }
    const root = roots[0];
    if (root && root.agentProfileId !== hierarchy.rootAgentId) {
      issues.push({
        code: "root",
        message: `root node must reference rootAgentId "${hierarchy.rootAgentId}"`,
      });
    }

    const depths = new Map<string, number>();
    if (root) {
      depths.set(root.id, ROOT_DEPTH);
      const queue: AgentHierarchyNode[] = [root];
      while (queue.length) {
        const current = queue.shift()!;
        const depth = depths.get(current.id)!;
        for (const child of input) {
          if (child.parentNodeId !== current.id) continue;
          if (depths.has(child.id)) continue;
          if (depth + 1 > hierarchy.maxDepth || depth + 1 > HARD_MAX_DEPTH) {
            issues.push({
              code: "maxDepth",
              message: `node "${child.agentProfileId}" exceeds the maximum delegation depth`,
            });
            continue;
          }
          depths.set(child.id, depth + 1);
          queue.push(child);
        }
      }
      if (depths.size !== input.length) {
        issues.push({
          code: "cycle",
          message: "one or more nodes are unreachable from the root (cycle or orphan)",
        });
      }
    }

    if (issues.length) {
      throw new HierarchyValidationError(
        `Hierarchy "${hierarchy.id}" is invalid`,
        issues
      );
    }

    const now = Date.now();
    const normalized = input.map((node) => {
      const next = new AgentHierarchyNode({ ...node });
      const depth = depths.get(node.id) ?? node.depth;
      if (next.depth !== depth) {
        next.depth = depth;
        next.updatedAt = now;
      }
      return next;
    });

    const groups = new Map<string, AgentHierarchyNode[]>();
    for (const node of normalized) {
      const key = node.parentNodeId ?? "__root__";
      const group = groups.get(key) ?? [];
      group.push(node);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      group.sort(compareSiblings);
      group.forEach((node, index) => {
        if (node.order !== index) {
          node.order = index;
          node.updatedAt = now;
        }
      });
    }

    const normalizedById = new Map(normalized.map((node) => [node.id, node]));
    const normalizedByAgent = new Map(
      normalized.map((node) => [node.agentProfileId, node])
    );
    const normalizedRoot = normalized.find((node) => !node.parentNodeId)!;
    return {
      nodes: normalized,
      root: normalizedRoot,
      byId: normalizedById,
      byAgent: normalizedByAgent,
    };
  }

  private async persist(
    originals: AgentHierarchyNode[],
    nodes: AgentHierarchyNode[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const previous = new Map(originals.map((node) => [node.id, node]));
    for (const node of nodes) {
      const before = previous.get(node.id);
      if (!before) {
        await this.nodes().create(node, ...args);
      } else if (!sameNode(before, node)) {
        await this.nodes().update(node, ...args);
      }
    }
  }

  private async touch(
    hierarchy: AgentHierarchy,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchy> {
    const next = new AgentHierarchy({
      ...hierarchy,
      revision: hierarchy.revision + 1,
      updatedAt: Date.now(),
    });
    return this.hierarchies().update(next, ...args);
  }

  private async expand(
    hierarchy: AgentHierarchy,
    tree: NormalizedTree,
    ...args: MaybeContextualArg<any>
  ): Promise<ResolvedAgentHierarchy> {
    const childrenOf = new Map<string, AgentHierarchyNode[]>();
    for (const node of tree.nodes) {
      const key = node.parentNodeId ?? "";
      const group = childrenOf.get(key) ?? [];
      group.push(node);
      childrenOf.set(key, group);
    }
    for (const group of childrenOf.values()) group.sort(compareSiblings);

    const cache = new Map<string, AgentRuntime>();
    const profileOf = async (agentProfileId: string): Promise<AgentRuntime> => {
      const cached = cache.get(agentProfileId);
      if (cached) return cached;
      const profile = await this.assertProfile(
        agentProfileId,
        "agentProfileId",
        ...args
      );
      cache.set(agentProfileId, profile);
      return profile;
    };

    const build = async (
      node: AgentHierarchyNode
    ): Promise<ResolvedAgentHierarchyNode> => {
      const profile = await profileOf(node.agentProfileId);
      const children = await Promise.all(
        (childrenOf.get(node.id) ?? []).map((child) => build(child))
      );
      return {
        nodeId: node.id,
        agentProfileId: profile.agentId,
        name: profile.name ?? profile.agentId,
        description: profile.description,
        persona: profile.persona ?? profile.systemPrompt,
        provider: profile.route.provider || undefined,
        model: profile.route.model ?? "",
        cheapModel: profile.reserves[0]?.model,
        fallbackModel: profile.reserves[1]?.model,
        tools: [...profile.tools],
        memory: profile.memory,
        handoff: profile.handoff,
        settings: profile.settings,
        instructions: node.instructions ?? undefined,
        label: node.label ?? undefined,
        reviewerAgentId: node.reviewerAgentId ?? undefined,
        onFailure: node.onFailure ?? undefined,
        depth: node.depth,
        order: node.order,
        children,
      };
    };

    return {
      hierarchyId: hierarchy.id,
      name: hierarchy.name,
      rootAgentId: hierarchy.rootAgentId,
      maxDepth: hierarchy.maxDepth,
      maxNodes: hierarchy.maxNodes,
      namespace: hierarchy.namespace,
      ownerId: hierarchy.ownerId,
      reviewerAgentId: hierarchy.reviewerAgentId ?? undefined,
      approveSubtasks: hierarchy.approveSubtasks ?? undefined,
      approveMain: hierarchy.approveMain ?? undefined,
      reviewRounds: hierarchy.reviewRounds ?? undefined,
      tasksAtOnce: hierarchy.tasksAtOnce ?? undefined,
      delivery: hierarchy.delivery ?? undefined,
      rules: hierarchy.rules ?? undefined,
      reviewCriteria: hierarchy.reviewCriteria ?? undefined,
      unlimitedReview: hierarchy.unlimitedReview ?? undefined,
      phases: hierarchy.phases ?? undefined,
      leadCheckMinutes: hierarchy.leadCheckMinutes ?? undefined,
      root: await build(tree.root),
    };
  }

  private view(
    hierarchy: AgentHierarchy,
    nodes: AgentHierarchyNode[]
  ): AgentHierarchyView {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const ordered = this.preorder(nodes);
    return {
      id: hierarchy.id,
      name: hierarchy.name,
      description: hierarchy.description,
      rootAgentId: hierarchy.rootAgentId,
      maxDepth: hierarchy.maxDepth,
      maxNodes: hierarchy.maxNodes,
      namespace: hierarchy.namespace,
      ownerId: hierarchy.ownerId,
      reviewerAgentId: hierarchy.reviewerAgentId ?? undefined,
      approveSubtasks: hierarchy.approveSubtasks ?? undefined,
      approveMain: hierarchy.approveMain ?? undefined,
      reviewRounds: hierarchy.reviewRounds ?? undefined,
      tasksAtOnce: hierarchy.tasksAtOnce ?? undefined,
      delivery: hierarchy.delivery ?? undefined,
      rules: hierarchy.rules ?? undefined,
      reviewCriteria: hierarchy.reviewCriteria ?? undefined,
      unlimitedReview: hierarchy.unlimitedReview ?? undefined,
      phases: hierarchy.phases ?? undefined,
      leadCheckMinutes: hierarchy.leadCheckMinutes ?? undefined,
      revision: hierarchy.revision,
      nodeCount: nodes.length,
      createdAt: hierarchy.createdAt,
      updatedAt: hierarchy.updatedAt,
      nodes: ordered.map((node) => this.nodeView(node, byId)),
    };
  }

  private nodeView(
    node: AgentHierarchyNode,
    byId: Map<string, AgentHierarchyNode>
  ): AgentHierarchyNodeView {
    const parent = node.parentNodeId ? byId.get(node.parentNodeId) : undefined;
    return {
      id: node.id,
      hierarchyId: node.hierarchyId,
      agentProfileId: node.agentProfileId,
      parentNodeId: node.parentNodeId,
      parentAgentProfileId: parent?.agentProfileId,
      depth: node.depth,
      order: node.order,
      instructions: node.instructions ?? undefined,
      label: node.label ?? undefined,
      reviewerAgentId: node.reviewerAgentId ?? undefined,
      onFailure: node.onFailure ?? undefined,
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    };
  }

  private preorder(nodes: AgentHierarchyNode[]): AgentHierarchyNode[] {
    const byParent = new Map<string, AgentHierarchyNode[]>();
    for (const node of nodes) {
      const key = node.parentNodeId ?? "";
      const group = byParent.get(key) ?? [];
      group.push(node);
      byParent.set(key, group);
    }
    for (const group of byParent.values()) group.sort(compareSiblings);
    const out: AgentHierarchyNode[] = [];
    const root = nodes.find((node) => !node.parentNodeId);
    const walk = (node: AgentHierarchyNode) => {
      out.push(node);
      for (const child of byParent.get(node.id) ?? []) walk(child);
    };
    if (root) walk(root);
    return out;
  }

  private async nodesOf(
    hierarchyId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchyNode[]> {
    const rows = (await this.nodes().select().execute(...args)) as AgentHierarchyNode[];
    return rows.filter((node) => node.hierarchyId === hierarchyId);
  }

  private async row(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentHierarchy> {
    const key = optionalText(id, "hierarchyId", MAX_OWNER);
    if (!key) throw new HierarchyNotFoundError("A hierarchy id is required");
    try {
      return await this.hierarchies().read(key, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new HierarchyNotFoundError(`Hierarchy "${key}" was not found`);
      }
      throw error instanceof HarnessError ? error : new HierarchyError(error);
    }
  }
}
