import type { EventBus } from "../events/EventBus";

/**
 * @description Live event name published after the live state of a session changed
 * @summary Whoever holds a part of that state (running turns, pending questions, pending approvals)
 * publishes it once the change can be read. It carries only the session id: the reader asks for the
 * whole state (`WorkspaceRegistry.liveState`), so events that are joined, late or out of order do no harm.
 * @const SESSION_LIVE_CHANNEL
 * @category Session
 */
export const SESSION_LIVE_CHANNEL = "session/live";

/**
 * @description Payload of one {@link SESSION_LIVE_CHANNEL} dispatch
 * @interface SessionLiveChange
 * @category Session
 */
export interface SessionLiveChange {
  readonly sessionId: string;
}

/**
 * @description What a session does now, whole
 * @interface SessionLiveState
 * @category Session
 */
export interface SessionLiveState {
  readonly sessionId: string;
  /** A turn runs in this server. */
  readonly running: boolean;
  /** A question or an approval of this server waits for the person. */
  readonly waiting: boolean;
  /** Order of this reading, see {@link nextLiveRevision}. */
  readonly rev: number;
}

let lastRevision = 0;

/**
 * @description Number that orders the readings of the live state
 * @summary Take it before reading: a reading with a higher number then never misses a change that a
 * lower one has. It starts at the clock, so it also grows over a restart of the server.
 * @return {number} a number higher than every earlier one.
 * @function nextLiveRevision
 * @category Session
 */
export function nextLiveRevision(): number {
  lastRevision = Math.max(lastRevision + 1, Date.now() * 1_000);
  return lastRevision;
}

/**
 * @description Tell that the live state of a session changed
 * @summary Best effort: a failed publication never reaches the work that caused it.
 * @param {Pick<EventBus, "dispatch"> | undefined} bus - the harness event bus, when there is one.
 * @param {string | undefined} sessionId - the session; nothing is published without one.
 * @return {void}
 * @function notifySessionLive
 * @category Session
 */
export function notifySessionLive(
  bus: Pick<EventBus, "dispatch"> | undefined,
  sessionId: string | undefined
): void {
  if (!sessionId || typeof bus?.dispatch !== "function") return;
  const change: SessionLiveChange = { sessionId };
  void Promise.resolve(bus.dispatch(SESSION_LIVE_CHANNEL, change)).catch(
    () => undefined
  );
}
