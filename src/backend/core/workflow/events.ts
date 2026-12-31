/**
 * The single live EventBus channel that carries every workflow-run lifecycle
 * event. The SSE bridge merges it with the session/agent channels so a browser
 * can follow a run without polling the durable event log.
 * @const WORKFLOW_RUN_CHANNEL
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_RUN_CHANNEL = "workflow/run";

/**
 * @description Emitted once when a run starts (including a resume).
 * @const WORKFLOW_RUN_START_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_RUN_START_EVENT = "workflow/run-start";

/**
 * @description Emitted once when a run reaches a terminal state or pauses.
 * @summary The `status` field distinguishes a paused `awaiting_human` run from a
 * terminal `succeeded`/`failed`/`blocked`/`cancelled` run.
 * @const WORKFLOW_RUN_END_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_RUN_END_EVENT = "workflow/run-end";

/**
 * @description Emitted before a block begins executing.
 * @const WORKFLOW_BLOCK_START_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_BLOCK_START_EVENT = "workflow/block-start";

/**
 * @description Emitted after a block settles (succeeded, failed, or blocked).
 * @const WORKFLOW_BLOCK_END_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_BLOCK_END_EVENT = "workflow/block-end";

/**
 * @description Emitted when a failed block has tries left and waits to try again
 * @summary Carries `nodeId`, the failed `attempt`, the total tries `of`, the
 * `error` and the `waitSeconds` before the next try.
 * @const WORKFLOW_BLOCK_RETRY_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_BLOCK_RETRY_EVENT = "workflow/block-retry";

/**
 * @description Emitted for each streamed LLM text delta inside an LLM/agent
 * block, so a client can render output as it arrives. With `restart: true` a
 * reserve model takes over and the text of the block so far is dropped.
 * @const WORKFLOW_CHUNK_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_CHUNK_EVENT = "workflow/chunk";

/**
 * @description Emitted for human-readable progress/log lines a block produces.
 * @const WORKFLOW_LOG_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_LOG_EVENT = "workflow/log";

/**
 * @description Emitted when a run pauses at a human gate.
 * @const WORKFLOW_GATE_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_GATE_EVENT = "workflow/gate";

/**
 * @description Emitted once when a gate passes its due time and goes on waiting
 * @summary Carries `nodeId`, the `label` of the block and the `since` instant of
 * the gate; emitted once per gate.
 * @const WORKFLOW_GATE_LATE_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_GATE_LATE_EVENT = "workflow/gate-late";

/**
 * @description Emitted when a `notify` block produces its message.
 * @const WORKFLOW_NOTIFY_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_NOTIFY_EVENT = "workflow/notify";

/**
 * @description Emitted when a run is cancelled by the control surface.
 * @const WORKFLOW_CANCEL_EVENT
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_CANCEL_EVENT = "workflow/cancel";

/**
 * @description Every workflow run lifecycle event type.
 * @summary The canonical, ordered tuple of `workflow/*` event names; it is the
 * runtime source of truth for {@link WorkflowEventType} and for validating an
 * incoming event name.
 * @const WORKFLOW_EVENT_TYPES
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_EVENT_TYPES = [
  WORKFLOW_RUN_START_EVENT,
  WORKFLOW_RUN_END_EVENT,
  WORKFLOW_BLOCK_START_EVENT,
  WORKFLOW_BLOCK_END_EVENT,
  WORKFLOW_BLOCK_RETRY_EVENT,
  WORKFLOW_CHUNK_EVENT,
  WORKFLOW_LOG_EVENT,
  WORKFLOW_GATE_EVENT,
  WORKFLOW_GATE_LATE_EVENT,
  WORKFLOW_NOTIFY_EVENT,
  WORKFLOW_CANCEL_EVENT,
] as const;

/**
 * @description One workflow run lifecycle event type.
 * @summary Union of the event names in {@link WORKFLOW_EVENT_TYPES}, so the
 * type and the runtime tuple cannot drift.
 * @typedef WorkflowEventType
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type WorkflowEventType = (typeof WORKFLOW_EVENT_TYPES)[number];
