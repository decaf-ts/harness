import { BLOCK_KINDS } from "./constants";

/**
 * @description Union of the block kinds in {@link BLOCK_KINDS}.
 * @typedef {('trigger'|'llm'|'agent'|'human'|'command'|'branch'|'parallel'|'merge'|'notify')} BlockKind
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BlockKind = (typeof BLOCK_KINDS)[number];

/**
 * @description How a block executes and is counted in the block mix.
 * @typedef {('deterministic'|'llm'|'control')} BlockClass
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BlockClass = 'deterministic' | 'llm' | 'control';

/**
 * @description Summary badge describing a document's dominant block mix.
 * @typedef {('deterministic'|'llm'|'mixed')} BlockMixBadge
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BlockMixBadge = 'deterministic' | 'llm' | 'mixed';

/**
 * @description How a workflow starts by itself
 * @summary The first block says it in `trigger`; absent reads as `manual`.
 * @typedef {object} WorkflowTrigger
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowTrigger =
  | { kind: 'manual' }
  | { kind: 'schedule'; timing: WorkflowScheduleTiming }
  | { kind: 'task'; event: 'created' | 'moved' | 'approved'; columnId?: string; source?: string; label?: string }
  | { kind: 'ticket'; source: string; event: 'new' | 'moved'; status?: string }
  | { kind: 'github'; event: string; action?: string; repository?: string; branch?: string };

/**
 * @description When a schedule trigger is due
 * @typedef {object} WorkflowScheduleTiming
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowScheduleTiming =
  | { kind: 'at'; at: number }
  | { kind: 'every'; everySeconds: number; startAt: number }
  | { kind: 'daily'; time: string; timeZone: string }
  | { kind: 'weekly'; time: string; timeZone: string; weekdays: number[] }
  | { kind: 'cron'; expression: string; timeZone: string };

/**
 * @description A single node in a workflow document.
 * @summary Fields are shared across kinds; only the subset relevant to `kind` is read.
 * @interface WorkflowBlock
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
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
  config?: Record<string, unknown>;
  position?: { x: number; y: number };
  /** How the workflow starts by itself; only on the trigger block; absent is `manual`. */
  trigger?: WorkflowTrigger;
}

/**
 * @description A directed connection between two blocks.
 * @summary `branch` labels the `true`/`false` output of a branch block, or `failed` the route of a failed `llm`, `agent` or `command` block.
 * @interface WorkflowEdge
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowEdge {
  id?: string;
  from: string;
  to: string;
  branch?: 'true' | 'false' | 'failed';
  label?: string;
}

/**
 * @description The persisted, versioned workflow definition.
 * @summary Holds the node/edge graph plus the optional entry block and default variables.
 * @interface WorkflowDocument
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowDocument {
  nodes: WorkflowBlock[];
  edges: WorkflowEdge[];
  entry?: string;
  variables?: Record<string, unknown>;
  capUsd?: number;
}

/**
 * @description Aggregate block composition of a workflow document.
 * @summary `deterministic`/`llm`/`control` are rolled-up totals; `counts` is the per-kind breakdown.
 * @interface BlockMix
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BlockMix {
  badge: BlockMixBadge;
  deterministic: number;
  llm: number;
  control: number;
  total: number;
  counts: Record<BlockKind, number>;
}

/**
 * @description A single structural problem found by validation.
 * @summary `code` is a stable machine key and `message` is human readable.
 * @interface WorkflowValidationIssue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowValidationIssue {
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

/**
 * @description Serialised workflow returned by the API.
 * @summary Includes the derived block mix/badge and validation result; `warnings`
 * are things worth a look that do not make the document invalid.
 * @interface WorkflowView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowView {
  id: string;
  name: string;
  description?: string;
  projectId?: string;
  revision: number;
  publishedRevision?: number;
  document: WorkflowDocument;
  mix: BlockMix;
  badge: BlockMixBadge;
  valid: boolean;
  issues: WorkflowValidationIssue[];
  warnings: WorkflowValidationIssue[];
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
}

/**
 * @description Serialised published workflow version.
 * @summary Immutable snapshot identified by `revision` and `contentHash`.
 * @interface WorkflowVersionView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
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
 * @description Request body for creating a workflow.
 * @interface CreateWorkflowRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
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
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateWorkflowRequest {
  name?: string;
  description?: string;
  /** Project the workflow belongs to; `null` clears it. */
  projectId?: string | null;
  document?: WorkflowDocument;
}

/**
 * @description Lifecycle status of a workflow run.
 * @typedef {('pending'|'running'|'awaiting_human'|'paused'|'succeeded'|'failed'|'blocked'|'cancelled')} WorkflowRunStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowRunStatus =
  | 'pending'
  | 'running'
  | 'awaiting_human'
  | 'paused'
  | 'succeeded'
  | 'failed'
  | 'blocked'
  | 'cancelled';

/**
 * @description Cost and token totals accumulated by one block.
 * @summary `priceKnown` is `false` when the cost is an incomplete estimate.
 * @interface WorkflowBlockCost
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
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
 * @description Outcome recorded for a block after it executes.
 * @summary Captures the produced output, branch taken, cost, and any error.
 * @interface WorkflowBlockResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowBlockResult {
  nodeId: string;
  kind: BlockKind;
  status: string;
  output?: string;
  /** The value of an answer that has a form, or the data a branch or gate passed on. */
  data?: unknown;
  /** The model that answered the block; absent for blocks that call none. */
  model?: string;
  branch?: 'true' | 'false' | 'failed';
  error?: string;
  /** Tries the block ran; absent for blocks that do not loop in tries. */
  attempts?: number;
  /** A failed block that took the route `failed` and let the run go on. */
  routed?: boolean;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  cost?: WorkflowBlockCost;
  /** Cards the block made on the board, when it makes cards. */
  cards?: { id: string; title: string }[];
  startedAt?: number;
  endedAt?: number;
}

/**
 * @description What started a run.
 * @summary `eventId` names the trigger event when a trigger started the run,
 * and `text` says what happened, up to 300 characters.
 * @interface WorkflowRunCause
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunCause {
  kind: 'person' | 'task' | 'schedule' | 'ticket' | 'github';
  eventId?: string;
  text?: string;
}

/**
 * @description Serialised workflow run returned by the API.
 * @summary Includes the resolved block results, aggregated cost, what started
 * the run and whether it ran the draft.
 * @interface WorkflowRunView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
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
  /** Waiting gates with their time and approvals. */
  gates?: WorkflowGateView[];
  error?: string;
  results: WorkflowBlockResult[];
  costByBlock: Record<string, WorkflowBlockCost>;
  totalCost: number;
  totalTokens: number;
  currency: string;
  cause: WorkflowRunCause;
  draft?: boolean;
  capUnknown?: boolean;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
}

/**
 * @description A waiting human gate as the API shows it
 * @summary `since` is when the gate began waiting, `due` when it is late
 * (`deadlineHours` set), `late` once its time passed, `approvals` who already
 * approved, `needed` how many are asked and `mine` whether the caller approved.
 * @interface WorkflowGateView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowGateView {
  nodeId: string;
  since: number;
  due?: number;
  late?: boolean;
  approvals: Array<{ name: string; at: number }>;
  needed: number;
  mine: boolean;
}

/**
 * @description One page of a workflow's runs, newest first.
 * @summary `runs` are the rows of the asked page and `total` is the number of
 * runs of the workflow.
 * @interface WorkflowRunPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunPage {
  runs: WorkflowRunView[];
  total: number;
}

/**
 * @description Usual cost, tokens and price of one workflow block
 * @summary `cost` is absent when a price was unknown or the runs used two
 * currencies; `price` is the input rate of the newest cost row of the block.
 * @interface WorkflowBlockAverage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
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
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowAverages = Record<string, WorkflowBlockAverage>;

/**
 * @description The trigger of a workflow as the API shows it
 * @summary `trigger` is the one of the published version, or of the draft
 * when there is none; `note` is what keeps it from hearing while it is on.
 * @interface WorkflowTriggerView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerView {
  workflowId: string;
  name: string;
  trigger: WorkflowTrigger;
  on: boolean;
  paused?: string;
  note?: string;
  nextAt?: number;
  atOnce: number;
  perHour: number;
  revision?: number;
  waiting: number;
  last?: { at: number; outcome: string; why?: string; runId?: string };
}

/**
 * @description One event a trigger received
 * @interface WorkflowTriggerEventRow
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerEventRow {
  id: string;
  workflowId: string;
  kind: string;
  eventId: string;
  text: string;
  data: Record<string, unknown>;
  outcome: 'waiting' | 'started' | 'skipped' | 'failed';
  why?: string;
  runId?: string;
  createdAt: number;
}

/**
 * @description One page of the events a trigger received, newest first
 * @interface WorkflowTriggerEventsPage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerEventsPage {
  rows: WorkflowTriggerEventRow[];
  total: number;
}

/**
 * @description The triggers of the workflows, and the runs that wait
 * @interface WorkflowTriggerOverview
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowTriggerOverview {
  triggers: WorkflowTriggerView[];
  waitingRuns: Array<{ runId: string; workflowId: string; name: string; since: number }>;
}

/**
 * @description Request body for turning the trigger of a workflow on or off
 * @interface SetWorkflowTriggerRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SetWorkflowTriggerRequest {
  on: boolean;
  atOnce?: number;
  perHour?: number;
}

/**
 * @description Request body for starting a workflow run.
 * @summary `provider`/`model` override defaults and `agentProfileId` selects a stored profile. `revision` names the published version to run, or `'published'` for the latest one; absent runs the draft. Set `wait` to `false` to start a live run and follow it over the SSE stream instead of blocking for the terminal result.
 * @interface RunWorkflowRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface RunWorkflowRequest {
  input?: string;
  variables?: Record<string, unknown>;
  provider?: string;
  model?: string;
  agentProfileId?: string;
  revision?: number | 'published';
  wait?: boolean;
}

/**
 * @description One lifecycle frame emitted by a workflow run.
 * @summary The `type` is the event name; `blockId`/`status` are lifted from the
 * payload when block-scoped, and `seq` is the monotonically increasing replay
 * cursor used by the stream `after` / `Last-Event-ID` resume.
 * @typedef {('workflow/run-start'|'workflow/block-start'|'workflow/block-end'|'workflow/block-retry'|'workflow/chunk'|'workflow/log'|'workflow/gate'|'workflow/gate-late'|'workflow/notify'|'workflow/cancel'|'workflow/run-end')} WorkflowRunEventType
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkflowRunEventType =
  | 'workflow/run-start'
  | 'workflow/block-start'
  | 'workflow/block-end'
  | 'workflow/block-retry'
  | 'workflow/chunk'
  | 'workflow/log'
  | 'workflow/gate'
  | 'workflow/gate-late'
  | 'workflow/notify'
  | 'workflow/cancel'
  | 'workflow/run-end';

/**
 * @description One durable workflow run lifecycle event.
 * @summary Replayed from `GET /workflows/runs/:runId/events` and streamed live
 * from `GET /workflows/runs/:runId/stream`. The `payload` carries the
 * event-specific detail (`nodeId`, `text`, `message`, `options`, `error`, ...).
 * @interface WorkflowRunEvent
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunEvent {
  runId: string;
  workflowId: string;
  seq: number;
  type: WorkflowRunEventType;
  blockId?: string;
  status?: string;
  payload: Record<string, unknown>;
  ts: number;
}

/**
 * @description Result of a workflow run cancel request.
 * @summary `cancelled` is `true` when the call drove the run to `cancelled`;
 * `false` for an idempotent cancel of an already-terminal run.
 * @interface WorkflowRunCancelResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkflowRunCancelResult {
  runId: string;
  cancelled: boolean;
  status: WorkflowRunStatus;
}

/**
 * @description Palette metadata describing one selectable block kind.
 * @summary `labelKey`/`descriptionKey` are i18n keys resolved by the UI.
 * @interface BlockPaletteEntry
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BlockPaletteEntry {
  kind: BlockKind;
  class: BlockClass;
  labelKey: string;
  descriptionKey: string;
}

/**
 * @description Ordered palette of every available block kind.
 * @const BLOCK_PALETTE
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export const BLOCK_PALETTE: readonly BlockPaletteEntry[] = [
  {
    kind: 'trigger',
    class: 'control',
    labelKey: 'harness.workflow.palette.trigger.label',
    descriptionKey: 'harness.workflow.palette.trigger.description',
  },
  {
    kind: 'llm',
    class: 'llm',
    labelKey: 'harness.workflow.palette.llm.label',
    descriptionKey: 'harness.workflow.palette.llm.description',
  },
  {
    kind: 'agent',
    class: 'llm',
    labelKey: 'harness.workflow.palette.agent.label',
    descriptionKey: 'harness.workflow.palette.agent.description',
  },
  {
    kind: 'human',
    class: 'control',
    labelKey: 'harness.workflow.palette.human.label',
    descriptionKey: 'harness.workflow.palette.human.description',
  },
  {
    kind: 'command',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.command.label',
    descriptionKey: 'harness.workflow.palette.command.description',
  },
  {
    kind: 'branch',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.branch.label',
    descriptionKey: 'harness.workflow.palette.branch.description',
  },
  {
    kind: 'parallel',
    class: 'control',
    labelKey: 'harness.workflow.palette.parallel.label',
    descriptionKey: 'harness.workflow.palette.parallel.description',
  },
  {
    kind: 'merge',
    class: 'control',
    labelKey: 'harness.workflow.palette.merge.label',
    descriptionKey: 'harness.workflow.palette.merge.description',
  },
  {
    kind: 'notify',
    class: 'deterministic',
    labelKey: 'harness.workflow.palette.notify.label',
    descriptionKey: 'harness.workflow.palette.notify.description',
  },
];
