import { sessionEventTypes } from "../../../shared/session/models";

/**
 * @description Session event emitted once when an agentic run starts.
 * @const AGENTIC_RUN_START_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_RUN_START_EVENT = "agentic/run-start";
/**
 * @description Terminal session event emitted when a run settles.
 * @const AGENTIC_RUN_END_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_RUN_END_EVENT = "agentic/run-end";
/**
 * @description Session event emitted when a finished or cut run gets another turn.
 * @const AGENTIC_RUN_CONTINUE_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_RUN_CONTINUE_EVENT = "agentic/run-continue";
/**
 * @description Event recording that a session belongs to an agentic run.
 * @const AGENTIC_SESSION_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_SESSION_EVENT = "agentic/session";
/**
 * @description Event emitted when the orchestrator delegates to a child.
 * @const AGENTIC_DELEGATE_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_DELEGATE_EVENT = "agentic/delegate";
/**
 * @description Event emitted when a delegated child agent settles.
 * @const AGENTIC_CHILD_END_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_CHILD_END_EVENT = "agentic/child-end";
/**
 * @description Event emitted when a run is cancelled by the control surface.
 * @const AGENTIC_CANCEL_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_CANCEL_EVENT = "agentic/cancel";
/**
 * @description Event emitted when a run reports a terminal or recoverable error.
 * @const AGENTIC_ERROR_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_ERROR_EVENT = "agentic/error";
/**
 * @description Event emitted for a non-fatal configuration warning.
 * @const AGENTIC_WARNING_EVENT
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export const AGENTIC_WARNING_EVENT = "agentic/warning";

/**
 * @description Minimal event-type registry accepted by
 * {@link registerAgenticEventTypes}.
 * @summary Matches the shape of the harness `sessionEventTypes` registry so a
 * test can pass its own recorder instead of the global one.
 * @interface AgenticEventTypeRegistry
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export interface AgenticEventTypeRegistry {
  /**
   * @param {Object} definition - event type and optional human description
   * (`{ type: string, description?: string }`).
   * @returns {Function} a disposer that unregisters the type.
   */
  register(definition: { type: string; description?: string }): () => void;
}

/**
 * @description Register the agentic run event types with a session registry.
 * @summary Registers every `agentic/*` type exactly once against the supplied
 * registry (the global `sessionEventTypes` by default) and returns a single
 * idempotent disposer that unregisters them together.
 * @param {AgenticEventTypeRegistry} [registry=sessionEventTypes] - registry to
 * register the event types on.
 * @returns {Function} an idempotent disposer that unregisters the event types.
 * @function registerAgenticEventTypes
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export function registerAgenticEventTypes(
  registry: AgenticEventTypeRegistry = sessionEventTypes
): () => void {
  const disposers = [
    registry.register({
      type: AGENTIC_RUN_START_EVENT,
      description: "An agentic Studio run started",
    }),
    registry.register({
      type: AGENTIC_RUN_END_EVENT,
      description: "An agentic Studio run reached a terminal state",
    }),
    registry.register({
      type: AGENTIC_RUN_CONTINUE_EVENT,
      description: "An agentic Studio run got another turn",
    }),
    registry.register({
      type: AGENTIC_SESSION_EVENT,
      description: "A session belongs to an agentic run under a named agent",
    }),
    registry.register({
      type: AGENTIC_DELEGATE_EVENT,
      description: "The orchestrator delegated work to a child agent",
    }),
    registry.register({
      type: AGENTIC_CHILD_END_EVENT,
      description: "A delegated child agent settled",
    }),
    registry.register({
      type: AGENTIC_CANCEL_EVENT,
      description: "An agentic run was cancelled by the control surface",
    }),
    registry.register({
      type: AGENTIC_ERROR_EVENT,
      description: "An agentic run reported a terminal or recoverable error",
    }),
    registry.register({
      type: AGENTIC_WARNING_EVENT,
      description: "An agentic run reported a non-fatal configuration warning",
    }),
  ];
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers) dispose();
  };
}
