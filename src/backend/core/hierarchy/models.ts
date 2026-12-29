import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import type { TeamPhases } from "../../../shared/agents";

/**
 * @description Persisted agent hierarchy (team tree).
 * @summary One row in `harness_agent_hierarchies`. A hierarchy names a tree of
 * {@link AgentProfile} references, pins the orchestrator as `rootAgentId`, and
 * carries the depth/node ceilings that are enforced on every mutation and read.
 * It also holds the rules of the team: its reviewer, who approves subtasks and
 * the main task, review rounds, whether the review has no limit, the criteria of
 * the review, how often the lead looks at the progress, tasks at once, delivery,
 * the rules text and what the team adds to each phase. `namespace`/`ownerId`
 * partition hierarchies so a run or a studio can resolve only the trees it owns.
 * `maxDepth`/`maxNodes` are lower bounds on the runtime budget: the agentic run
 * further caps them with its own hard limits.
 * @class AgentHierarchy
 * @extends Model
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
@table("harness_agent_hierarchies")
@model()
export class AgentHierarchy extends Model {
  /**
   * @description Build an agent hierarchy model instance.
   * @param {ModelArg<AgentHierarchy>} [data] - initial property values.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  constructor(data?: ModelArg<AgentHierarchy>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  name!: string;

  @column()
  description?: string;

  @required()
  @column("root_agent_id")
  rootAgentId!: string;

  @required()
  @column("max_depth")
  maxDepth!: number;

  @required()
  @column("max_nodes")
  maxNodes!: number;

  @column("namespace")
  namespace?: string;

  @column("owner_id")
  ownerId?: string;

  @required()
  @column("revision")
  revision!: number;

  @required()
  @column("created_at")
  createdAt!: number;

  @required()
  @column("updated_at")
  updatedAt!: number;

  @column("reviewer_agent_id")
  reviewerAgentId?: string;

  @column("approve_subtasks")
  approveSubtasks?: "reviewer" | "person";

  @column("approve_main")
  approveMain?: "person" | "reviewer";

  @column("review_rounds")
  reviewRounds?: number;

  @column("tasks_at_once")
  tasksAtOnce?: number;

  @column("delivery")
  delivery?: "merge" | "pull-request";

  @column("rules")
  rules?: string;

  /** What the reviewer checks after the criteria of each task. */
  @column("review_criteria")
  reviewCriteria?: string;

  /** The review has no limit of rounds; it wins over `reviewRounds`. */
  @column("unlimited_review")
  unlimitedReview?: boolean;

  /** What the team adds to each phase: instructions and skills. */
  @prop()
  phases?: TeamPhases;

  /** Minutes between two checks of the lead; absent is off. */
  @column("lead_check_minutes")
  leadCheckMinutes?: number;
}

/**
 * @description Persisted node of an {@link AgentHierarchy}.
 * @summary One row in `harness_agent_hierarchy_nodes`. Nodes reference an
 * {@link AgentProfile} by `agentProfileId`, point at their parent node with
 * `parentNodeId` (absent for the single root), and carry a contiguous sibling
 * `order`, the computed `depth`, an optional `instructions` override and the
 * place rules: its own reviewer and who is told after repeated failures. A
 * profile may appear at most once inside a hierarchy; cycles, orphans and
 * depth overruns are rejected by the service before any row is persisted.
 * @class AgentHierarchyNode
 * @extends Model
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
@table("harness_agent_hierarchy_nodes")
@model()
export class AgentHierarchyNode extends Model {
  /**
   * @description Build an agent hierarchy node model instance.
   * @param {ModelArg<AgentHierarchyNode>} [data] - initial property values.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  constructor(data?: ModelArg<AgentHierarchyNode>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column("hierarchy_id")
  hierarchyId!: string;

  @required()
  @column("agent_profile_id")
  agentProfileId!: string;

  @column("parent_node_id")
  parentNodeId?: string;

  @required()
  @column("depth")
  depth!: number;

  @required()
  @column("order")
  order!: number;

  @column("instructions")
  instructions?: string;

  @column("label")
  label?: string;

  @required()
  @column("created_at")
  createdAt!: number;

  @required()
  @column("updated_at")
  updatedAt!: number;

  @column("reviewer_agent_id")
  reviewerAgentId?: string;

  @column("on_failure")
  onFailure?: "requester" | "person";
}
