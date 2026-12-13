/**
 * @description One agent reference supplied while creating a hierarchy.
 * @summary `parentAgentProfileId` is omitted for the root node (the root is
 * always the hierarchy's `rootAgentId`). Any other value must name an agent
 * profile already present earlier in the same `nodes` list, so the tree can be
 * built without knowing node ids up front. `instructions` is an optional
 * per-node override that augments the agent profile's persona at run time.
 * @interface AgentHierarchyNodeInput
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface AgentHierarchyNodeInput {
  agentProfileId: string;
  parentAgentProfileId?: string;
  instructions?: string;
  label?: string;
  order?: number;
}

/**
 * @description Request body to create an agent hierarchy.
 * @summary The root node is implicit: it is created from `rootAgentId` at depth
 * 0. `nodes` optionally adds descendants in parent-before-child order. Depth and
 * node ceilings default to the service defaults and are clamped to the hard
 * limits; `namespace`/`ownerId` scope the tree.
 * @interface CreateAgentHierarchyRequest
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface CreateAgentHierarchyRequest {
  name: string;
  description?: string;
  rootAgentId: string;
  maxDepth?: number;
  maxNodes?: number;
  namespace?: string;
  ownerId?: string;
  nodes?: AgentHierarchyNodeInput[];
}

/**
 * @description Request body to patch an agent hierarchy; every field is
 * optional.
 * @summary Changing `rootAgentId` re-points the existing root node to the new
 * agent profile and is rejected if the tree would then be invalid. Lowering
 * `maxDepth`/`maxNodes` below the current tree is rejected.
 * @interface UpdateAgentHierarchyRequest
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface UpdateAgentHierarchyRequest {
  name?: string;
  description?: string;
  rootAgentId?: string;
  maxDepth?: number;
  maxNodes?: number;
  namespace?: string;
  ownerId?: string;
}

/**
 * @description Serialised hierarchy node returned by the service and API.
 * @interface AgentHierarchyNodeView
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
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
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Serialised hierarchy returned by the service and API.
 * @summary `nodes` is ordered by depth then sibling order (a stable
 * pre-order), which is what the studio tree editor consumes.
 * @interface AgentHierarchyView
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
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
  revision: number;
  nodeCount: number;
  createdAt: number;
  updatedAt: number;
  nodes: AgentHierarchyNodeView[];
}

/**
 * @description Request body to append a child node to a hierarchy.
 * @summary Omit `parentAgentProfileId` to attach to the root orchestrator.
 * @interface AddAgentHierarchyNodeRequest
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface AddAgentHierarchyNodeRequest {
  agentProfileId: string;
  parentAgentProfileId?: string;
  instructions?: string;
  label?: string;
  order?: number;
}

/**
 * @description Request body to patch a hierarchy node.
 * @summary Moving a node under another parent re-computes the depths of its
 * whole subtree and re-validates the tree. Omitted fields keep their value.
 * @interface UpdateAgentHierarchyNodeRequest
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface UpdateAgentHierarchyNodeRequest {
  parentAgentProfileId?: string | null;
  instructions?: string;
  label?: string;
  order?: number;
}

/**
 * @description Request body to reorder the siblings under one parent.
 * @summary Every supplied node id must already be a child of `parentNodeId`
 * (or a root-level node when omitted); the list is applied as the new
 * contiguous order, and any siblings not listed keep their relative order after
 * it.
 * @interface ReorderAgentHierarchyRequest
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface ReorderAgentHierarchyRequest {
  parentNodeId?: string;
  nodeIds: string[];
}

/**
 * @description One fully resolved agent node, ready to run.
 * @summary Combines the persisted node metadata with the referenced
 * {@link AgentProfileView}. `instructions` is the per-node override that the
 * agentic runtime appends to the profile persona.
 * @interface ResolvedAgentHierarchyNode
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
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
  settings?: Record<string, any>;
  instructions?: string;
  label?: string;
  depth: number;
  order: number;
  children: ResolvedAgentHierarchyNode[];
}

/**
 * @description A hierarchy resolved for one agentic run.
 * @summary `root` is the orchestrator node with its nested children. The runtime
 * uses `maxDepth` to bound delegation and can flatten the tree by
 * `agentProfileId`.
 * @interface ResolvedAgentHierarchy
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export interface ResolvedAgentHierarchy {
  hierarchyId: string;
  name: string;
  rootAgentId: string;
  maxDepth: number;
  maxNodes: number;
  namespace?: string;
  ownerId?: string;
  root: ResolvedAgentHierarchyNode;
}
