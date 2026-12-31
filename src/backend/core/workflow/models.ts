import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { version } from "@decaf-ts/db-decorators";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type { LockOwner } from "../persistence/lockOwner";
import type { WorkflowAgentSelection } from "./executor";
import type {
  WorkflowBlockResult,
  WorkflowBlockStatus,
  WorkflowBlockCost,
  WorkflowDocument,
  WorkflowEdge,
  WorkflowRunCause,
  WorkflowRunEventView,
  WorkflowRunStatus,
  WorkflowRunState,
  WorkflowGateState,
} from "./types";

/**
 * @description Persisted workflow definition.
 * @summary Stores the editable document, its current revision, and the last
 * published revision/hash. Editing bumps `revision`; publishing copies the
 * document into a {@link WorkflowVersion} and records `publishedRevision`.
 * @class Workflow
 * @extends Model
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@table("harness_workflows")
@model()
export class Workflow extends Model {
  constructor(data?: ModelArg<Workflow>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  name!: string;

  @column()
  description?: string;

  @column("project_id")
  projectId?: string;

  @required()
  @column("document")
  document!: WorkflowDocument;

  @required()
  @column("revision")
  revision!: number;

  @column("published_revision")
  publishedRevision?: number;

  @column("content_hash")
  contentHash?: string;

  @column("created_at")
  createdAt!: number;

  @column("updated_at")
  updatedAt!: number;

  @column("published_at")
  publishedAt?: number;
}

/**
 * @description Immutable published snapshot of a workflow.
 * @summary Created by {@link WorkflowService.publish}; `id` is
 * `${workflowId}:v${revision}` and `edgesSnapshot` preserves the edge list for
 * historical comparison.
 * @class WorkflowVersion
 * @extends Model
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@table("harness_workflow_versions")
@model()
export class WorkflowVersion extends Model {
  constructor(data?: ModelArg<WorkflowVersion>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column("workflow_id")
  workflowId!: string;

  @required()
  @column("revision")
  revision!: number;

  @required()
  @column("content_hash")
  contentHash!: string;

  @required()
  @column("document")
  document!: WorkflowDocument;

  @required()
  @list(() => Object)
  @column("edges_snapshot")
  edgesSnapshot!: WorkflowEdge[];

  @column("created_at")
  createdAt!: number;
}

/**
 * @description Persisted workflow run, including its resume state and costs.
 * @summary Keeps the document revision that was executed, the current
 * {@link WorkflowRunStatus}, the per-block results, and aggregated cost/token
 * totals. A run paused at a human gate stores `pendingNodeId`/`pendingOptions`
 * (and `pendingNodeIds`, every gate that waits, in the order of the document)
 * and is resumed via {@link WorkflowService.resume}. `version` is the
 * optimistic-concurrency token the resume claim compares, and `claimedAt` is the
 * lease timestamp that lets a later resume reclaim a run orphaned by a crashed
 * claim.
 * @class WorkflowRun
 * @extends Model
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@table("harness_workflow_runs")
@model()
export class WorkflowRun extends Model {
  constructor(data?: ModelArg<WorkflowRun>) {
    super(data);
  }

  @pk()
  id!: string;

  /**
   * @description Optimistic-concurrency token for the run row.
   * @summary Normal run updates bump this through the `@version()` decorator.
   * {@link WorkflowService.resume} instead reads the current value before
   * claiming and supplies `observedVersion + 1` explicitly to the harness
   * `updateIfVersion` helper, which compares the passed-in expected version
   * against authoritative state under the adapter lock. A resume that observed a
   * stale version is therefore rejected rather than letting two callers execute
   * the same gate.
   */
  @column("version")
  @version()
  version!: number;

  /**
   * @description Lease timestamp recorded when a resume wins the human-gate claim.
   * @summary Set to `Date.now()` when {@link WorkflowService.resume} transitions
   * the run from `awaiting_human` to `running`. If the process crashes between
   * the claim write and the terminal update, a later resume can reclaim the
   * orphaned `running` run once the lease (`RESUME_LEASE_MS`, 30 minutes) has
   * elapsed, using the same version compare-and-swap guard.
   */
  @column("claimed_at")
  claimedAt?: number;

  @required()
  @column("workflow_id")
  workflowId!: string;

  @required()
  @column("workflow_revision")
  workflowRevision!: number;

  @required()
  @column()
  status!: WorkflowRunStatus;

  /** What started the run; absent on an old row, which reads as started by a person. */
  @prop()
  cause?: WorkflowRunCause;

  /** Whether the run executed the draft rather than a published version. */
  @prop()
  draft?: boolean;

  /** Whether a person approved the start of this run, so its wide agents need no second check. */
  @prop()
  approved?: boolean;

  /** A call had no known price while a cap of a block or of the run was set. */
  @prop()
  capUnknown?: boolean;

  /** Workspace the agents of the run work in. */
  @prop()
  workspaceId?: string;

  /**
   * @description The server that ran the row while its status is `running`.
   * @summary Cleared at every end and at a gate; a later start fails the run
   * whose owner is proven dead.
   */
  @prop()
  owner?: LockOwner;

  @column("input")
  input!: string;

  @column("output")
  output?: string;

  @column("pending_node_id")
  pendingNodeId?: string;

  @list(() => String)
  @column("pending_options")
  pendingOptions?: string[];

  /** Every gate that still waits, in the order of the document. */
  @list(() => String)
  @column("pending_node_ids")
  pendingNodeIds?: string[];

  @column("error")
  error?: string;

  @column("document")
  document!: WorkflowDocument;

  @column("state")
  state!: {
    variables: Record<string, any>;
    lastOutput?: string;
    results: Record<string, WorkflowBlockResult>;
    takenEdges: string[];
    gates?: Record<string, WorkflowGateState>;
  };

  /**
   * @description What each agent of the document was when the run started, by id.
   * @summary Kept while the run waits, so its next blocks run the same agents;
   * not part of the public view.
   */
  @column("agents")
  agents?: Record<string, WorkflowAgentSelection>;

  @list(() => Object)
  @column("block_results")
  blockResults?: Array<{
    nodeId: string;
    kind: string;
    status: WorkflowBlockStatus;
    output?: string;
    branch?: string;
    error?: string;
    attempts?: number;
    routed?: boolean;
    cards?: { id: string; title: string }[];
  }>;

  @column("cost_by_block")
  costByBlock?: Record<string, WorkflowBlockCost>;

  @column("total_cost")
  totalCost!: number;

  @column("total_tokens")
  totalTokens!: number;

  @column("currency")
  currency!: string;

  @column("project_id")
  projectId?: string;

  @column("agent_profile_id")
  agentProfileId?: string;

  @column("provider")
  provider?: string;

  @column("model")
  model?: string;

  @column("started_at")
  startedAt!: number;

  @column("updated_at")
  updatedAt!: number;

  @column("finished_at")
  finishedAt?: number;
}

/**
 * @description Append-only durable log of a workflow run's lifecycle events.
 * @summary One row per emitted `workflow/*` event, keyed by
 * `${runId}:${seq}`. The row preserves the event exactly as it was streamed so
 * {@link WorkflowService.streamRun} can replay a run after a reconnect without
 * loss or duplication. Rows are never updated or deleted.
 * @class WorkflowRunEvent
 * @extends Model
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@table("harness_workflow_run_events")
@model()
export class WorkflowRunEvent extends Model {
  constructor(data?: ModelArg<WorkflowRunEvent>) {
    super(data);
  }

  /**
   * @description Stable primary key of the form `${runId}:${seq}`.
   * @summary Deterministic per run and sequence, so replaying the same event
   * idempotently re-addresses the same row.
   */
  @pk()
  id!: string;

  /**
   * @description Id of the run that produced the event.
   * @summary Scopes the append-only log; {@link WorkflowService.listRunEvents}
   * and {@link WorkflowService.streamRun} filter on it.
   */
  @required()
  @column("run_id")
  runId!: string;

  /**
   * @description Id of the workflow the run executed.
   * @summary Denormalised from the run so a replayed event is self-describing
   * without a second lookup.
   */
  @required()
  @column("workflow_id")
  workflowId!: string;

  /**
   * @description Monotonic per-run event sequence.
   * @summary The replay cursor: a client resumes after its last seen `seq`, and
   * the `${runId}:${seq}` key keeps persisted rows ordered and de-duplicated.
   */
  @required()
  @column("seq")
  seq!: number;

  /**
   * @description The `workflow/*` event type (one of {@link WORKFLOW_EVENT_TYPES}).
   * @summary Identifies the lifecycle transition the row records.
   */
  @required()
  @column("type")
  type!: string;

  /**
   * @description Id of the block the event concerns, when block-scoped.
   * @summary Lifted from the payload's `blockId`/`nodeId` so the log can be
   * indexed by block without parsing the payload.
   */
  @column("block_id")
  blockId?: string;

  /**
   * @description Lifecycle status carried by the event, when present.
   * @summary Lifted from the payload so the log can be filtered by status.
   */
  @column("status")
  status?: string;

  /**
   * @description Full event envelope preserved exactly as streamed.
   * @summary Lets {@link WorkflowService.streamRun} replay the event without
   * loss or reconstruction; the row's identity columns mirror it.
   */
  @required()
  @column("event")
  event!: WorkflowRunEventView;

  /**
   * @description Event timestamp in epoch milliseconds.
   * @summary Copied from the event's `ts` so persisted rows sort chronologically.
   */
  @column("created_at")
  createdAt!: number;
}

/**
 * @description The trigger state of one workflow
 * @summary One row for each workflow whose trigger was turned on. `on` is the
 * wish of the person, `paused` the reason it stopped by itself, `accepted` what
 * the person accepted when turning it on (`command`, and `<agent id>:<mode>` of
 * each wider agent), `revision` the published version it follows, and `onAt`
 * the moment the limit of the hour counts from. It has no generated route.
 * @class WorkflowTriggerRow
 * @extends Model
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@table("harness_workflow_triggers")
@model()
export class WorkflowTriggerRow extends Model {
  constructor(data?: ModelArg<WorkflowTriggerRow>) {
    super(data);
  }

  /** Id of the workflow. */
  @pk()
  id!: string;

  @prop()
  on!: boolean;

  /** Why it stopped by itself. */
  @prop()
  paused?: string;

  @prop()
  atOnce!: number;

  @prop()
  perHour!: number;

  /** When a person turned it on; the limit of the hour counts from here. */
  @prop()
  onAt?: number;

  /** What the person accepted: `command`, and `<agent id>:<mode>` of each wider agent, in order. */
  @prop()
  @list(() => String)
  accepted?: string[];

  /** Published version a person turned on, or that followed it by itself. */
  @prop()
  revision!: number;

  @prop()
  updatedAt!: number;
}

/**
 * @description One event a trigger received
 * @summary The row is named `trg-<first 32 hex of sha256("<workflowId>:<event id>")>`,
 * so the same event stored twice is the same row, and the run it starts has
 * the id of the row. It has no generated route.
 * @class WorkflowTriggerEvent
 * @extends Model
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
@table("harness_workflow_trigger_events")
@model()
export class WorkflowTriggerEvent extends Model {
  constructor(data?: ModelArg<WorkflowTriggerEvent>) {
    super(data);
  }

  @pk()
  id!: string;

  @prop()
  workflowId!: string;

  @prop()
  kind!: string;

  @prop()
  eventId!: string;

  @prop()
  text!: string;

  @prop()
  data!: Record<string, unknown>;

  @prop()
  outcome!: "waiting" | "started" | "skipped" | "failed";

  @prop()
  why?: string;

  @prop()
  runId?: string;

  @prop()
  createdAt!: number;
}

/**
 * @description Normalise a run's persisted state into a complete
 * {@link WorkflowRunState}.
 * @summary Fills missing collections with empty defaults so callers can read
 * `variables`, `results`, and `takenEdges` without null checks.
 * @param {WorkflowRun} run - the run row.
 * @returns {WorkflowRunState} the normalised run state.
 * @function runStateOf
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function runStateOf(run: WorkflowRun): WorkflowRunState {
  const state = run.state ?? ({} as WorkflowRunState);
  return {
    variables: state.variables ?? {},
    lastOutput: state.lastOutput,
    results: state.results ?? {},
    takenEdges: Array.isArray(state.takenEdges) ? state.takenEdges : [],
    ...(state.gates && Object.keys(state.gates).length
      ? { gates: state.gates }
      : {}),
  };
}
