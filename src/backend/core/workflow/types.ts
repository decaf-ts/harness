import type { LlmUsage } from "../llm/interfaces";
import type { WorkflowTrigger } from "./triggers";

/**
 * @description Ordered list of every valid workflow block kind.
 * @summary The single source of truth for block kinds used by validation,
 * the palette, and the executor. Order is the canonical palette order; the
 * value is reused as the `kind` discriminator across the workflow document.
 * @const BLOCK_KINDS
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const BLOCK_KINDS = [
  "trigger",
  "llm",
  "agent",
  "human",
  "command",
  "branch",
  "parallel",
  "merge",
  "notify",
] as const;

/**
 * @description Union of the block kinds defined by {@link BLOCK_KINDS}.
 * @typedef {('trigger'|'llm'|'agent'|'human'|'command'|'branch'|'parallel'|'merge'|'notify')} BlockKind
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type BlockKind = (typeof BLOCK_KINDS)[number];

/**
 * @description How a block is executed and counted in the block mix.
 * @summary `deterministic` blocks are pure control/data steps, `llm` blocks
 * call a model, and `control` blocks route or gate execution.
 * @typedef {('deterministic'|'llm'|'control')} BlockClass
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type BlockClass = "deterministic" | "llm" | "control";

/**
 * @description Summary badge describing a document's dominant block mix.
 * @summary `deterministic` means no LLM blocks, `llm` means only LLM blocks,
 * and `mixed` means the document combines LLM and deterministic work.
 * @typedef {('deterministic'|'llm'|'mixed')} BlockMixBadge
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type BlockMixBadge = "deterministic" | "llm" | "mixed";

/**
 * @description The labelled outcomes an edge can take.
 * @summary `true`/`false` are the two outcomes of a branch block; `failed` is
 * the route a failed `llm`, `agent` or `command` block may take.
 * @typedef {('true'|'false'|'failed')} BranchLabel
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type BranchLabel = "true" | "false" | "failed";

/**
 * @description Canvas coordinates for a block in the visual editor.
 * @interface WorkflowPosition
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowPosition {
  x: number;
  y: number;
}

/**
 * @description A single node in a workflow document.
 * @summary The block's fields are shared across kinds; only the relevant
 * subset is read for each `kind` (for example `prompt` for `llm`, `agentId`
 * for `agent`, `condition` for `branch`, and `command` for `command`).
 * @interface WorkflowBlock
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowBlock {
  id: string;
  kind: BlockKind;
  label?: string;
  prompt?: string;
  agentId?: string;
  provider?: string;
  model?: string;
  cheapModel?: string;
  fallbackModel?: string;
  response?: string;
  command?: string;
  condition?: string;
  message?: string;
  options?: string[];
  config?: Record<string, any>;
  position?: WorkflowPosition;
  /** How the workflow starts by itself; only on the trigger block; absent is `manual`. */
  trigger?: WorkflowTrigger;
}

/**
 * @description A directed connection between two blocks.
 * @summary `branch` labels the edge as the `true` or `false` output of a
 * branch block; a stable `id` is optional because {@link edgeKey} derives one.
 * @interface WorkflowEdge
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowEdge {
  id?: string;
  from: string;
  to: string;
  branch?: BranchLabel;
  label?: string;
}

/**
 * @description The persisted, versioned definition of a workflow.
 * @summary Holds the node and edge graph plus the optional entry block and
 * default variables. Validation, the block mix, and execution all operate on
 * this shape.
 * @interface WorkflowDocument
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowDocument {
  nodes: WorkflowBlock[];
  edges: WorkflowEdge[];
  entry?: string;
  variables?: Record<string, any>;
  /** Most one run may cost, in the currency of the price. */
  capUsd?: number;
}

/**
 * @description Per-kind block counts for every {@link BlockKind}.
 * @summary A zero-initialised `Record` keyed by {@link BlockKind}; use
 * {@link emptyMixCounts} to build one.
 * @typedef {Record<BlockKind, number>} BlockMixCounts
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type BlockMixCounts = Record<BlockKind, number>;

/**
 * @description Aggregate block composition of a workflow document.
 * @summary `deterministic`, `llm`, and `control` are rolled-up totals used to
 * pick the {@link BlockMixBadge}; `counts` keeps the per-kind breakdown.
 * @interface BlockMix
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface BlockMix {
  badge: BlockMixBadge;
  deterministic: number;
  llm: number;
  control: number;
  total: number;
  counts: BlockMixCounts;
}

/**
 * @description Static map from each block kind to its execution class.
 * @summary Used by {@link blockClass} and {@link isLlmBlock}; control-flow
 * kinds (`trigger`, `human`, `parallel`, `merge`) are classified as `control`.
 * @const BLOCK_CLASSES
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const BLOCK_CLASSES: Record<BlockKind, BlockClass> = {
  trigger: "control",
  llm: "llm",
  agent: "llm",
  human: "control",
  command: "deterministic",
  branch: "deterministic",
  parallel: "control",
  merge: "control",
  notify: "deterministic",
};

/**
 * @description Type guard for a valid {@link BlockKind}.
 * @param {unknown} value - candidate value to test.
 * @returns {boolean} `true` when the value is a known block kind.
 * @function isBlockKind
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function isBlockKind(value: unknown): value is BlockKind {
  return (
    typeof value === "string" &&
    (BLOCK_KINDS as readonly string[]).includes(value)
  );
}

/**
 * @description Resolve the {@link BlockClass} for a block kind.
 * @param {BlockKind} kind - the block kind.
 * @returns {BlockClass} its execution class, defaulting to `deterministic`.
 * @function blockClass
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function blockClass(kind: BlockKind): BlockClass {
  return BLOCK_CLASSES[kind] ?? "deterministic";
}

/**
 * @description Whether a block kind performs an LLM call.
 * @param {BlockKind} kind - the block kind.
 * @returns {boolean} `true` for `llm` and `agent` blocks.
 * @function isLlmBlock
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function isLlmBlock(kind: BlockKind): boolean {
  return blockClass(kind) === "llm";
}

/**
 * @description Palette metadata describing one selectable block kind.
 * @summary `label` and `description` are i18n keys resolved by the UI; `order`
 * controls palette position.
 * @interface BlockMixDescriptor
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface BlockMixDescriptor {
  kind: BlockKind;
  class: BlockClass;
  label: string;
  description: string;
  order: number;
}

/**
 * @description Ordered palette of every available block kind.
 * @summary The backend mirror of the UI block palette; order follows
 * `order` and the label/description values are translation keys.
 * @const BLOCK_PALETTE
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const BLOCK_PALETTE: readonly BlockMixDescriptor[] = [
  {
    kind: "trigger",
    class: "control",
    label: "workflow.palette.trigger.label",
    description: "workflow.palette.trigger.description",
    order: 10,
  },
  {
    kind: "llm",
    class: "llm",
    label: "workflow.palette.llm.label",
    description: "workflow.palette.llm.description",
    order: 20,
  },
  {
    kind: "agent",
    class: "llm",
    label: "workflow.palette.agent.label",
    description: "workflow.palette.agent.description",
    order: 30,
  },
  {
    kind: "human",
    class: "control",
    label: "workflow.palette.human.label",
    description: "workflow.palette.human.description",
    order: 40,
  },
  {
    kind: "command",
    class: "deterministic",
    label: "workflow.palette.command.label",
    description: "workflow.palette.command.description",
    order: 50,
  },
  {
    kind: "branch",
    class: "deterministic",
    label: "workflow.palette.branch.label",
    description: "workflow.palette.branch.description",
    order: 60,
  },
  {
    kind: "parallel",
    class: "control",
    label: "workflow.palette.parallel.label",
    description: "workflow.palette.parallel.description",
    order: 70,
  },
  {
    kind: "merge",
    class: "control",
    label: "workflow.palette.merge.label",
    description: "workflow.palette.merge.description",
    order: 80,
  },
  {
    kind: "notify",
    class: "deterministic",
    label: "workflow.palette.notify.label",
    description: "workflow.palette.notify.description",
    order: 90,
  },
];

/**
 * @description A single structural problem found by document validation.
 * @summary `code` is a stable machine key, `message` is human readable, and
 * `nodeId`/`edgeId` locate the offending element when applicable.
 * @interface WorkflowValidationIssue
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowValidationIssue {
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

/**
 * @description Result of validating a workflow document.
 * @summary `valid` is `true` only when `issues` is empty; `order` is the
 * topological execution order, `mix`/`badge` summarise composition, and
 * `entry` is the resolved trigger id. `warnings` are things worth a look that
 * do not make the document invalid.
 * @interface WorkflowValidationResult
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowValidationResult {
  valid: boolean;
  issues: WorkflowValidationIssue[];
  warnings: WorkflowValidationIssue[];
  order: string[];
  mix: BlockMix;
  entry?: string;
  badge: BlockMixBadge;
}

/**
 * @description Ordered list of every workflow run status.
 * @const WORKFLOW_RUN_STATUSES
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_RUN_STATUSES = [
  "pending",
  "running",
  "awaiting_human",
  "paused",
  "succeeded",
  "failed",
  "blocked",
  "cancelled",
] as const;

/**
 * @description Union of the run statuses defined by {@link WORKFLOW_RUN_STATUSES}.
 * @typedef {('pending'|'running'|'awaiting_human'|'paused'|'succeeded'|'failed'|'blocked'|'cancelled')} WorkflowRunStatus
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type WorkflowRunStatus = (typeof WORKFLOW_RUN_STATUSES)[number];

/**
 * @description Per-block lifecycle status during a run.
 * @typedef {('pending'|'running'|'succeeded'|'skipped'|'failed'|'awaiting_human'|'blocked')} WorkflowBlockStatus
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type WorkflowBlockStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "skipped"
  | "failed"
  | "awaiting_human"
  | "blocked";

/**
 * @description Cost and token totals accumulated by one block.
 * @summary `priceKnown` is `false` when any underlying call had no known
 * pricing, signalling that `totalCost` is an incomplete estimate.
 * @interface WorkflowBlockCost
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowBlockCost {
  totalCost: number;
  inputCost: number;
  outputCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
  priceKnown: boolean;
}

/**
 * @description Retry state a pending block keeps so a resumed run continues the same try
 * @summary Written when a block pauses in the wait between tries; absent from finished results.
 * @interface WorkflowRetryState
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRetryState {
  /** Whether the one main-model try at the cap was already used. */
  escalated?: boolean;
  /** Whether the next try uses the cheap model because the last answer was refused. */
  cheap?: boolean;
  /** Why the last answer was refused, to tell the model on the next try. */
  refusal?: string;
  /** Spend counted against the block cap since its last reset. */
  spent?: WorkflowBlockCost;
  /** Spend before the cap reset that is reported but no longer counted against the block cap. */
  carried?: WorkflowBlockCost;
}

/**
 * @description Outcome recorded for a block after it executes.
 * @summary Captures the produced `output`, any `usage`/`cost`, the branch taken,
 * and an `error` when the block failed.
 * @interface WorkflowBlockResult
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowBlockResult {
  nodeId: string;
  kind: BlockKind;
  status: WorkflowBlockStatus;
  output?: string;
  /** The value of an answer that has a form, or the data a branch or gate passed on. */
  data?: unknown;
  /** The model that answered the block; absent for blocks that call none. */
  model?: string;
  /** Retry state carried by a pending result across a pause. */
  retry?: WorkflowRetryState;
  usage?: LlmUsage;
  cost?: WorkflowBlockCost;
  branch?: BranchLabel;
  error?: string;
  /** Tries the block ran; absent for blocks that do not loop in tries. */
  attempts?: number;
  /** A failed block that took the route `failed` and let the run go on. */
  routed?: boolean;
  /** Cards the block made on the board, when it makes cards. */
  cards?: { id: string; title: string }[];
  startedAt?: number;
  endedAt?: number;
}

/**
 * @description Mutable state carried across a workflow run.
 * @summary `variables` hold the interpolatable context, `lastOutput` is the
 * previous block's output, `results` maps node id to outcome, and `takenEdges`
 * records the edges already traversed (so a run can resume).
 * @interface WorkflowRunState
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunState {
  variables: Record<string, any>;
  lastOutput?: string;
  results: Record<string, WorkflowBlockResult>;
  takenEdges: string[];
  /** State of each gate that waits, by block id. */
  gates?: Record<string, WorkflowGateState>;
}

/**
 * @description One approval of a human gate, by the device that gave it
 * @summary `by` is `computer` for the person at the computer, or the id of the
 * admitted remote device; `name` is shown to the person.
 * @interface WorkflowGateApproval
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowGateApproval {
  by: string;
  name: string;
  at: number;
}

/**
 * @description Persisted state of one human gate that waits
 * @summary `since` is the time the gate began to wait and survives a restart;
 * `due` is the time it is due from `deadlineHours`; `late` says the due time
 * passed and the gate was reminded; `approvals` are the approvals given so far,
 * one per device.
 * @interface WorkflowGateState
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowGateState {
  since: number;
  due?: number;
  late?: boolean;
  approvals: WorkflowGateApproval[];
}

/**
 * @description One gate that waits as the API shows it
 * @summary `needed` is how many approvals the block asks for and `mine` says
 * whether who asks already approved, so the page never compares ids.
 * @interface WorkflowGateView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowGateView {
  nodeId: string;
  since: number;
  due?: number;
  late?: boolean;
  approvals: { name: string; at: number }[];
  needed: number;
  mine: boolean;
}

/**
 * @description What started a run.
 * @summary The kind of the cause; `eventId` names the trigger event when a
 * trigger started the run, and `text` says what happened, up to 300 characters.
 * @interface WorkflowRunCause
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunCause {
  kind: "person" | "task" | "schedule" | "ticket" | "github";
  /** Id of the event, for a run started by a trigger. */
  eventId?: string;
  /** What happened, in words, up to 300 characters. */
  text?: string;
}

/**
 * @description Serialised run returned by the service and API.
 * @summary The public projection of a {@link WorkflowRun} model, including the
 * resolved block results, aggregated cost, what started the run and whether it
 * ran the draft.
 * @interface WorkflowRunView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunView {
  id: string;
  workflowId: string;
  workflowRevision: number;
  status: WorkflowRunStatus;
  /** A pause was asked and the block at work has not ended yet. */
  pausing?: boolean;
  input: string;
  output?: string;
  pendingNodeId?: string;
  pendingOptions?: string[];
  /** Every gate that still waits, in the order of the document. */
  pendingNodeIds?: string[];
  /** State of each gate that waits, in the order of the document. */
  gates?: WorkflowGateView[];
  error?: string;
  results: WorkflowBlockResult[];
  costByBlock: Record<string, WorkflowBlockCost>;
  totalCost: number;
  totalTokens: number;
  currency: string;
  cause: WorkflowRunCause;
  /** Variables the run was started with, when the run has any. */
  variables?: Record<string, unknown>;
  draft?: boolean;
  /** A call had no known price while a cap of the block or of the run was set. */
  capUnknown?: boolean;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
}

/**
 * @description The trigger of a workflow as the service and API show it
 * @summary `trigger` is the one of the published version, or of the draft when
 * there is none; `note` is what keeps it from hearing while it is on; `last` is
 * the last event it received.
 * @interface WorkflowTriggerView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowTriggerView {
  workflowId: string;
  name: string;
  /** Of the published version; of the draft when there is none. */
  trigger: WorkflowTrigger;
  on: boolean;
  paused?: string;
  /** What keeps it from hearing, while it is on. */
  note?: string;
  nextAt?: number;
  atOnce: number;
  perHour: number;
  revision?: number;
  waiting: number;
  last?: { at: number; outcome: string; why?: string; runId?: string };
}

/**
 * @description One run that waits for the person, across the workflows
 * @summary `since` is the moment the run started and has waited since, the
 * oldest first.
 * @interface WorkflowWaitingRunView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowWaitingRunView {
  runId: string;
  workflowId: string;
  name: string;
  since: number;
}

/**
 * @description The triggers of every workflow, and the runs that wait
 * @interface WorkflowTriggerOverview
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowTriggerOverview {
  triggers: WorkflowTriggerView[];
  waitingRuns: WorkflowWaitingRunView[];
}

/**
 * @description One page of a workflow's runs, newest first.
 * @summary `runs` are the rows of the asked page and `total` is the number of
 * runs of the workflow.
 * @interface WorkflowRunPage
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunPage {
  runs: WorkflowRunView[];
  total: number;
}

/**
 * @description Usual cost, tokens and price of one workflow block
 * @summary `runs` is how many of the last succeeded runs the block called a
 * model in; `cost` is absent when a price was unknown or the runs used two
 * currencies; `price` is the input rate of the newest cost row of the block,
 * when that row carries one.
 * @interface WorkflowBlockAverage
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowBlockAverage {
  runs: number;
  cost?: { amount: number; currency: string };
  tokens: number;
  price?: { inputPerMillion: number; currency: string };
}

/**
 * @description Usual cost and tokens of every workflow block, by block id
 * @typedef {Record<string, WorkflowBlockAverage>} WorkflowAverages
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type WorkflowAverages = Record<string, WorkflowBlockAverage>;

/**
 * @description One durable workflow-run lifecycle event.
 * @summary Emitted live on the `workflow/run` channel and persisted so a client
 * can reconnect and replay a run from a sequence cursor. `seq` is monotonic per
 * run; `type` is one of the `workflow/*` event types; `blockId`/`status` locate
 * the block and lifecycle state; `payload` carries the event-specific detail and
 * is also spread onto the live EventBus payload for backward compatibility.
 * @interface WorkflowRunEventView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowRunEventView {
  runId: string;
  workflowId: string;
  seq: number;
  type: string;
  blockId?: string;
  status?: string;
  payload: Record<string, any>;
  ts: number;
}

/**
 * @description Request body for creating a workflow.
 * @interface CreateWorkflowRequest
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface CreateWorkflowRequest {
  name: string;
  description?: string;
  /** Project the workflow belongs to; `null` stores none. */
  projectId?: string | null;
  document: WorkflowDocument;
}

/**
 * @description Request body for patching a workflow; every field is optional.
 * @interface UpdateWorkflowRequest
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface UpdateWorkflowRequest {
  name?: string;
  description?: string;
  /** Project the workflow belongs to; `null` clears it. */
  projectId?: string | null;
  document?: WorkflowDocument;
}

/**
 * @description Serialised workflow returned by the service and API.
 * @summary Includes the current revision, the derived block mix/badge, and the
 * validation result so callers can render state without a second call.
 * @interface WorkflowView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowView {
  id: string;
  name: string;
  description?: string;
  projectId?: string;
  revision: number;
  publishedRevision?: number;
  contentHash?: string;
  document: WorkflowDocument;
  mix: BlockMix;
  badge: BlockMixBadge;
  valid: boolean;
  issues: WorkflowValidationIssue[];
  /** Things worth a look that do not make the document invalid. */
  warnings: WorkflowValidationIssue[];
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

/**
 * @description Serialised published workflow version.
 * @summary Immutable snapshot identified by `revision` and `contentHash`.
 * @interface WorkflowVersionView
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowVersionView {
  id: string;
  workflowId: string;
  revision: number;
  contentHash: string;
  document: WorkflowDocument;
  mix: BlockMix;
  badge: BlockMixBadge;
  createdAt: number;
}

/**
 * @description Request body for starting a workflow run.
 * @summary `provider`/`model` override the defaults for LLM blocks, and
 * `agentProfileId` selects a stored agent profile. `revision` names the
 * published version to run, or `"published"` for the latest one; absent runs
 * the draft.
 * @interface RunWorkflowRequest
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface RunWorkflowRequest {
  input?: string;
  variables?: Record<string, any>;
  provider?: string;
  model?: string;
  agentProfileId?: string;
  revision?: number | "published";
  /** Workspace the agents of the run work in. */
  workspaceId?: string;
  /**
   * @description Whether the run should be awaited before the request returns.
   * @summary Defaults to `true`, preserving the synchronous POST contract. Pass
   * `false` to start the run in the background so the caller gets the run id
   * immediately, can stream `workflow/run` events, and can cancel it.
   */
  wait?: boolean;
}

/**
 * @description Request body for resuming a run paused at a human gate.
 * @summary `decision` is the gate answer (for example `approve`/`reject`) and
 * `note` is an optional annotation.
 * @interface ResumeWorkflowRunRequest
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface ResumeWorkflowRunRequest {
  /** Gate answer; not needed for a run that was paused. */
  decision?: string;
  note?: string;
  /** Gate the answer is for; absent is `pendingNodeId`, the first gate that waits. */
  nodeId?: string;
}

/**
 * @description Stable key for an edge, used to track traversed edges.
 * @summary Prefers the explicit `id` and otherwise derives
 * `from->to[:branch]`.
 * @param {WorkflowEdge} edge - the edge to key.
 * @returns {string} the stable edge key.
 * @function edgeKey
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function edgeKey(edge: WorkflowEdge): string {
  return edge.id ?? `${edge.from}->${edge.to}${edge.branch ? `:${edge.branch}` : ""}`;
}

/**
 * @description Create a per-kind count map initialised to zero.
 * @returns {BlockMixCounts} a fresh zeroed count map.
 * @function emptyMixCounts
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function emptyMixCounts(): BlockMixCounts {
  return {
    trigger: 0,
    llm: 0,
    agent: 0,
    human: 0,
    command: 0,
    branch: 0,
    parallel: 0,
    merge: 0,
    notify: 0,
  };
}
