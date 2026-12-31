import type { Session, SessionEvent } from "../../../shared/session/models";

/**
 * @description Event type appended as a seeded session's first live write
 * @summary Marks the end of the copied prefix in a forked child; its seq equals
 * `inheritedEventCount`, so every later event is a live write. It is a built-in
 * `SessionEventTypeDefinition` in `models.ts`.
 * @const SESSION_END_SEED_EVENT
 * @category Session
 */
export const SESSION_END_SEED_EVENT = "session/end-seed";

/**
 * @description Event type recorded on the source when a rewind forks it into a child
 * @summary Carries the child id, the retracted user-message id, the inclusive
 * boundary, and the archive outcome, so a retried rewind can replay the same
 * result instead of forking twice. It is a built-in
 * `SessionEventTypeDefinition` in `models.ts`.
 * @const SESSION_REWIND_EVENT
 * @category Session
 */
export const SESSION_REWIND_EVENT = "session/rewind";

/**
 * Inclusive durable boundary a fork copies.
 * @interface ForkSessionBoundary
 * @category Session
 */
export interface ForkSessionBoundary {
  /** Seq of the last source event included in the copied prefix. */
  boundarySeq: number;
  /** Number of copied events; also the seed boundary's seq. */
  inheritedEventCount: number;
}

/**
 * Input accepted when forking a session at an explicit inclusive boundary.
 * @interface ForkSessionInput
 * @category Session
 */
export interface ForkSessionInput {
  /** Source session whose durable prefix is copied. */
  sourceSessionId: string;
  /** Inclusive seq of the last source event that is copied. */
  boundarySeq: number;
  /**
   * Pre-assigned child id. A caller that retries with the same id receives the
   * already-created child instead of a second copy.
   */
  childSessionId?: string;
  /** Child title; defaults to the source title. */
  title?: string;
  /** Child origin tag; defaults to "fork". */
  origin?: string;
  /** Parent session id; defaults to the source id. */
  parentSessionId?: string;
  /** Extra lineage metadata stored on the child session. */
  metadata?: Record<string, unknown>;
}

/**
 * Input accepted when forking a session before a retracted user message.
 * @interface ForkBeforeMessageInput
 * @category Session
 */
export interface ForkBeforeMessageInput {
  /** Source session that carries the retracted message. */
  sourceSessionId: string;
  /** Id of the `user/message` event to retract. */
  retractedUserMessageId: string;
  /** Pre-assigned child id for idempotent retries. */
  childSessionId?: string;
  /** Child title; defaults to the source title. */
  title?: string;
  /** Child origin tag; defaults to "rewind". */
  origin?: string;
  /** Extra lineage metadata stored on the child session. */
  metadata?: Record<string, unknown>;
  /** Abort turns still running on the source; defaults to true. */
  cancelSourceTurns?: boolean;
}

/**
 * Result of a fork.
 * @interface ForkSessionResult
 * @category Session
 */
export interface ForkSessionResult {
  /** Persisted child session. */
  session: Session;
  /** Child session id. */
  childSessionId: string;
  /** Source session id. */
  sourceSessionId: string;
  /** Inclusive boundary seq that was copied. */
  boundarySeq: number;
  /** Number of copied prefix events. */
  inheritedEventCount: number;
  /** Seq of the appended `session/end-seed` boundary. */
  seedSeq: number;
  /** True when an already-created child was returned instead of a new copy. */
  reused: boolean;
}

type BoundaryEvent = Pick<SessionEvent, "type" | "payload" | "seq">;

function userMessageIdOf(event: BoundaryEvent): string | undefined {
  if (event.type !== "user/message") return undefined;
  const payload = event.payload as Record<string, any> | undefined;
  const id = payload?.id;
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

/**
 * Find the inclusive completed-turn boundary before a retracted user message.
 * @summary Mirrors the rewind rule: locate the message's Turn, require a
 * preceding `turn/end`, and extend the cut over standalone events up to the
 * Turn's first queued input or `turn/start`. A message between Turns has the
 * last completed `turn/end` before it, extended over the standalone events that
 * follow it. A message inside the first Turn, before every Turn, or in a Turn
 * without a preceding completed Turn has no boundary.
 * @param {ReadonlyArray<BoundaryEvent>} events - durable events in seq order.
 * @param {string} messageId - the `user/message` id to retract.
 * @return {number | undefined} the inclusive boundary seq, or undefined.
 * @function findRewindBoundary
 * @category Session
 */
export function findRewindBoundary(
  events: ReadonlyArray<BoundaryEvent>,
  messageId: string
): number | undefined {
  const message = events.findIndex(
    (event) => userMessageIdOf(event) === messageId
  );
  if (message < 0) return undefined;

  let start = -1;
  for (let index = message - 1; index >= 0; index -= 1) {
    if (events[index].type === "turn/start") {
      start = index;
      break;
    }
  }
  let enclosing = start >= 0;
  if (enclosing) {
    for (let index = start + 1; index < message; index += 1) {
      if (events[index].type === "turn/end") {
        enclosing = false;
        break;
      }
    }
  }
  if (!enclosing) {
    // The message sits between Turns (a room message): the cut is the last
    // completed turn/end before it, extended over the standalone events after it.
    let ended = -1;
    for (let index = message - 1; index >= 0; index -= 1) {
      if (events[index].type === "turn/end") {
        ended = index;
        break;
      }
    }
    if (ended < 0) return undefined;
    let boundary = ended;
    for (let index = ended + 1; index < message; index += 1) {
      if (events[index].type === "user/message") break;
      boundary = index;
    }
    return events[boundary]?.seq;
  }

  let boundary = -1;
  for (let index = start - 1; index >= 0; index -= 1) {
    if (events[index].type === "turn/end") {
      boundary = index;
      break;
    }
  }
  if (boundary < 0) return undefined;

  for (let index = boundary + 1; index < start; index += 1) {
    if (events[index].type === "user/message") break;
    boundary = index;
  }

  return events[boundary]?.seq;
}
