import {
  sessionEventTypes,
  type SessionEvent,
  type SessionEventTypeRegistry,
} from "../../../shared/session/models";
import { PLAN_MODE_EVENT, type PlanUnitState } from "./types";

/**
 * @description Initial plan-mode state for a session with no logged selection
 * @summary Both fields start `false`: plan mode is inactive and has never been
 * entered. Callers must treat this object as immutable and clone before use.
 * @const INITIAL_PLAN_STATE
 * @category Plan
 */
export const INITIAL_PLAN_STATE: PlanUnitState = Object.freeze({
  active: false,
  entered: false,
});

/**
 * @description Register the durable `plan/mode` session event type
 * @summary The event is log-only: it declares no `messageRole`, so
 * `deriveMessages` never replays it. Registration returns an idempotent
 * disposer that restores the previous definition.
 * @param {SessionEventTypeRegistry} [registry=sessionEventTypes] - the registry to extend.
 * @return {function(): void} a disposer removing only this registration.
 * @function registerPlanModeEventType
 * @category Plan
 */
export function registerPlanModeEventType(
  registry: SessionEventTypeRegistry = sessionEventTypes
): () => void {
  return registry.register({
    type: PLAN_MODE_EVENT,
    description:
      "Whole-value plan-mode selection: whether plan mode is in force from this point on",
  });
}

/**
 * @description Whether an event is a durable plan-mode selection
 * @param {Pick<SessionEvent, "type"> | null | undefined} event - the event to inspect.
 * @return {boolean} true for a `plan/mode` event.
 * @function isPlanModeEvent
 * @category Plan
 */
export function isPlanModeEvent(
  event: Pick<SessionEvent, "type"> | null | undefined
): boolean {
  return event?.type === PLAN_MODE_EVENT;
}

/**
 * @description Read the boolean `active` value carried by a plan-mode event
 * @summary Returns `undefined` for any other event or a malformed payload, so a
 * bad row cannot flip the folded state.
 * @param {Pick<SessionEvent, "type" | "payload">} event - the event to inspect.
 * @return {boolean | undefined} the logged mode, or undefined.
 * @function planModeValue
 * @category Plan
 */
export function planModeValue(
  event: Pick<SessionEvent, "type" | "payload">
): boolean | undefined {
  if (!isPlanModeEvent(event)) return undefined;
  const value = (event.payload ?? {}) as Record<string, unknown>;
  return typeof value.active === "boolean" ? value.active : undefined;
}

/**
 * @description Fold one event into the accumulated plan-mode state
 * @summary The last valid `plan/mode` wins; `entered` latches `true` once plan
 * mode has ever been active in the session.
 * @param {PlanUnitState} state - the state accumulated so far.
 * @param {Pick<SessionEvent, "type" | "payload">} event - the next event.
 * @return {PlanUnitState} the updated state (a new object when it changes).
 * @function planStateFromEvent
 * @category Plan
 */
export function planStateFromEvent(
  state: PlanUnitState,
  event: Pick<SessionEvent, "type" | "payload">
): PlanUnitState {
  const active = planModeValue(event);
  if (active === undefined) return state;
  return { active, entered: state.entered || active };
}

/**
 * @description Fold a durable session log into plan-mode state
 * @summary Pure and order-preserving: apply each event in sequence order. The
 * initial state is returned (as a fresh object) when no `plan/mode` event is
 * present, so resume and fork recover the mode from the log alone.
 * @param {Object[]} events - durable events in order.
 * @param {PlanUnitState} [initial=INITIAL_PLAN_STATE] - the state to start from.
 * @return {PlanUnitState} the folded plan-mode state.
 * @function foldPlanState
 * @category Plan
 */
export function foldPlanState(
  events: readonly Pick<SessionEvent, "type" | "payload">[],
  initial: PlanUnitState = INITIAL_PLAN_STATE
): PlanUnitState {
  let state: PlanUnitState = { ...initial };
  for (const event of events) {
    state = planStateFromEvent(state, event);
  }
  return { ...state };
}
