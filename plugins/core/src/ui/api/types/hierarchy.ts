import type { TeamPhases } from "@decaf-ts/harness/shared";

/**
 * @description One node in a persisted agent hierarchy, as returned by the API.
 * @summary Nodes reference an agent profile by `agentProfileId`, point at their
 * parent node (`parentNodeId` is absent for the single root), and carry the
 * persisted `depth`, contiguous sibling `order`, and an optional per-node
 * `instructions` override plus display `label`.
 * @interface AgentHierarchyNodeView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyNodeView {
  id: string;
  hierarchyId: string;
  agentProfileId: string;
  parentNodeId?: string;
  parentAgentProfileId?: string;
  depth: number;
  order: number;
  instructions?: string;
  label?: string;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Serialised agent hierarchy returned by the API.
 * @summary `nodes` is the stable pre-order list the studio tree editor renders;
 * `nodeCount` is the persisted node count. `reviewCriteria`, `unlimitedReview`,
 * `phases` and `leadCheckMinutes` are answered only when stored.
 * @interface AgentHierarchyView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyView {
  id: string;
  name: string;
  description?: string;
  rootAgentId: string;
  maxDepth: number;
  maxNodes: number;
  namespace?: string;
  ownerId?: string;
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
  revision: number;
  nodeCount: number;
  createdAt: number;
  updatedAt: number;
  nodes: AgentHierarchyNodeView[];
}

/**
 * @description One agent reference supplied while creating a hierarchy.
 * @summary `parentAgentProfileId` is omitted for the root; every other value
 * must name a profile already present earlier in the same `nodes` list.
 * @interface AgentHierarchyNodeInput
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyNodeInput {
  agentProfileId: string;
  parentAgentProfileId?: string;
  instructions?: string;
  label?: string;
  order?: number;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
}

/**
 * @description Request body to create an agent hierarchy.
 * @interface CreateAgentHierarchyRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateAgentHierarchyRequest {
  name: string;
  description?: string;
  rootAgentId: string;
  maxDepth?: number;
  maxNodes?: number;
  namespace?: string;
  ownerId?: string;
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
  nodes?: AgentHierarchyNodeInput[];
}

/**
 * @description Request body to patch an agent hierarchy; every field optional.
 * @interface UpdateAgentHierarchyRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateAgentHierarchyRequest {
  name?: string;
  description?: string;
  rootAgentId?: string;
  maxDepth?: number;
  maxNodes?: number;
  namespace?: string;
  ownerId?: string;
  reviewerAgentId?: string | null;
  approveSubtasks?: "reviewer" | "person" | null;
  approveMain?: "person" | "reviewer" | null;
  reviewRounds?: number | null;
  tasksAtOnce?: number | null;
  delivery?: "merge" | "pull-request" | null;
  rules?: string | null;
  reviewCriteria?: string | null;
  unlimitedReview?: boolean | null;
  phases?: TeamPhases | null;
  leadCheckMinutes?: number | null;
}

/**
 * @description Request body to append a child node to a hierarchy.
 * @summary Omit `parentAgentProfileId` to attach to the root orchestrator.
 * @interface AddAgentHierarchyNodeRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AddAgentHierarchyNodeRequest {
  agentProfileId: string;
  parentAgentProfileId?: string;
  instructions?: string;
  label?: string;
  order?: number;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
}

/**
 * @description Request body to patch one hierarchy node.
 * @interface UpdateAgentHierarchyNodeRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateAgentHierarchyNodeRequest {
  parentAgentProfileId?: string | null;
  instructions?: string | null;
  label?: string | null;
  order?: number;
  reviewerAgentId?: string | null;
  onFailure?: "requester" | "person" | null;
}

/**
 * @description Request body to apply a new sibling order under one parent.
 * @interface ReorderAgentHierarchyRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ReorderAgentHierarchyRequest {
  parentNodeId?: string;
  nodeIds: string[];
}

/**
 * @description One structurally invalid item returned by the hierarchy API.
 * @interface AgentHierarchyValidationIssue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface AgentHierarchyValidationIssue {
  code: string;
  message: string;
}

/**
 * @description One fully resolved agent node, ready to run.
 * @interface ResolvedAgentHierarchyNode
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ResolvedAgentHierarchyNode {
  nodeId: string;
  agentProfileId: string;
  name: string;
  description?: string;
  persona: string;
  provider?: string;
  model: string;
  cheapModel?: string;
  fallbackModel?: string;
  tools: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, unknown>;
  instructions?: string;
  label?: string;
  reviewerAgentId?: string;
  onFailure?: "requester" | "person";
  depth: number;
  order: number;
  children: ResolvedAgentHierarchyNode[];
}

/**
 * @description A hierarchy resolved for one agentic run.
 * @interface ResolvedAgentHierarchy
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ResolvedAgentHierarchy {
  hierarchyId: string;
  name: string;
  rootAgentId: string;
  maxDepth: number;
  maxNodes: number;
  namespace?: string;
  ownerId?: string;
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
  root: ResolvedAgentHierarchyNode;
}
