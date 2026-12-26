import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError, asHarnessError } from "../../../shared/errors";
import type { EventBus } from "../events/EventBus";
import { notifySessionLive } from "./liveState";
import type { SessionLogService } from "./SessionLogService";
import type { SessionEvent } from "../../../shared/session/models";

/**
 * @description Where a session's most recent model turn stands
 * @summary `none` means the log has no turn boundary, `open` means a
 * `turn/start` has no matching `turn/end` (a crash left the tail unsealed),
 * `interrupted` means the turn was sealed as interrupted, and `ended` means the
 * turn closed normally.
 * @typedef {('none'|'open'|'interrupted'|'ended')} TurnTailState
 * @category Session
 */
export type TurnTailState = "none" | "open" | "interrupted" | "ended";

/**
 * @description Session event type a process appends when it seals an unsealed tail
 * @summary Auto-resume and any other recovery path may append this trace event
 * to record that the previous turn was interrupted, so later readers do not
 * treat it as a live turn.
 * @const TURN_INTERRUPTED_EVENT
 * @category Session
 */
export const TURN_INTERRUPTED_EVENT = "turn/interrupted";

/**
 * @description A session event projection input
 * @summary The minimal shape {@link latestTurnState} and {@link turnBoundaryState}
 * need: the event type and its payload.
 * @interface TurnTailEvent
 * @category Session
 */
export interface TurnTailEvent {
  type: string;
  payload?: Record<string, any> | null;
}

/**
 * @description The detected tail of one session's turn history
 * @interface SessionTurnTail
 * @category Session
 */
export interface SessionTurnTail {
  /** Durable session id. */
  readonly sessionId: string;
  /** Where the latest turn stands. */
  readonly state: TurnTailState;
  /** Whether the latest turn is open or was sealed as interrupted. */
  readonly interrupted: boolean;
  /** Sequence of the last durable event, or `-1` for an empty log. */
  readonly lastSeq: number;
  /** Type of the last durable event, when one exists. */
  readonly lastEventType?: string;
  /** Session title when the row is readable. */
  readonly title?: string;
}

function record(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object"
    ? (value as Record<string, any>)
    : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * @description Classify one event as a turn boundary
 * @summary `turn/start` opens a turn, `turn/interrupted` seals it as
 * interrupted, and `turn/end` ends it. A `turn/end` carrying an interrupted or
 * disposed reason is classified as `interrupted`; every other `turn/end` is
 * `ended`.
 * @param {TurnTailEvent} event - the event to classify.
 * @returns {TurnTailState | undefined} the boundary state, or `undefined` when
 * the event is not a turn boundary.
 * @function turnBoundaryState
 * @category Session
 */
export function turnBoundaryState(
  event: TurnTailEvent
): TurnTailState | undefined {
  if (!event || typeof event.type !== "string") return undefined;
  if (event.type === "turn/start") return "open";
  if (event.type === TURN_INTERRUPTED_EVENT) return "interrupted";
  if (event.type !== "turn/end") return undefined;
  const payload = record(event.payload) ?? {};
  const reason = payload.reason;
  const reasonKind =
    str(reason) ?? str(record(reason)?.kind) ?? str(record(reason)?.reason?.kind);
  if (
    payload.interrupted === true ||
    payload.status === "interrupted" ||
    reasonKind === "interrupted" ||
    reasonKind === "disposed"
  ) {
    return "interrupted";
  }
  return "ended";
}

/**
 * @description Detect the state of a session's latest turn from its log
 * @summary Folds the events in order and keeps the last turn boundary, so an
 * unsealed `turn/start` tail is `open`, an interrupted seal is `interrupted`,
 * and a normal close is `ended`. Events that are not turn boundaries (steps,
 * messages, title updates) are ignored.
 * @param {ReadonlyArray<TurnTailEvent>} events - the session events in sequence order.
 * @returns {TurnTailState} the latest turn state.
 * @function latestTurnState
 * @category Session
 */
export function latestTurnState(
  events: ReadonlyArray<TurnTailEvent>
): TurnTailState {
  let state: TurnTailState = "none";
  for (const event of events ?? []) {
    const boundary = turnBoundaryState(event);
    if (boundary !== undefined) state = boundary;
  }
  return state;
}

/**
 * @description Whether a tail state means the turn needs recovery
 * @summary A turn is recoverable when it never ended (`open`) or was sealed as
 * `interrupted`; `none` and `ended` are not.
 * @param {TurnTailState} state - the state to test.
 * @returns {boolean} true for `open` or `interrupted`.
 * @function isInterruptedTail
 * @category Session
 */
export function isInterruptedTail(state: TurnTailState): boolean {
  return state === "open" || state === "interrupted";
}

/**
 * @description Build a {@link SessionTurnTail} from a session's events
 * @param {string} sessionId - the durable session id.
 * @param {ReadonlyArray<TurnTailEvent>} events - the session events.
 * @param {string} [title] - the session title, when known.
 * @returns {SessionTurnTail} the projected tail.
 * @function toSessionTurnTail
 * @category Session
 */
export function toSessionTurnTail(
  sessionId: string,
  events: ReadonlyArray<TurnTailEvent>,
  title?: string
): SessionTurnTail {
  const state = latestTurnState(events);
  const last = events && events.length ? events[events.length - 1] : undefined;
  return {
    sessionId,
    state,
    interrupted: isInterruptedTail(state),
    lastSeq: last ? (last as SessionEvent).seq ?? -1 : -1,
    ...(last ? { lastEventType: last.type } : {}),
    ...(title ? { title } : {}),
  };
}

/**
 * @description Minimal event-bus surface used by the turn tracker
 * @interface TurnTrackingBus
 * @category Session
 */
export interface TurnTrackingBus {
  register(
    event: string,
    mode: string,
    handler: (payload: any, next?: any) => any,
    ...args: any[]
  ): () => void;
}

/**
 * @description Tracks live turns and projects interrupted tails
 * @summary The small core hook behind session auto-resume. It subscribes to the
 * durable `session/event` channel to remember the turn ids currently open per
 * session in this process, and projects a session's latest turn state from its
 * append-only log so a caller can tell whether a crash left an unsealed tail.
 * The durable marker is the `turn/start` event itself, so no separate marker
 * row is required for detection. The agent loop also clears a turn when it settles,
 * so one whose `turn/end` could not be written does not stay running. The live state is in memory and per process:
 * with two servers on one data root, a turn run by the other process is not
 * seen here and its open tail reads as interrupted.
 * @class TurnTrackingService
 * @extends Service
 * @category Session
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const tracking = Service.get<TurnTrackingService>("harness-turn-tracking");
 * const tail = await tracking.tail("session-1");
 * if (tail.interrupted) {
 *   console.log("continue this session");
 * }
 * ```
 */
@service("harness-turn-tracking")
export class TurnTrackingService extends Service {
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  @service("harness-event-bus")
  protected bus!: EventBus;

  private readonly inProgress = new Map<string, Set<string>>();
  private readonly subscriptions = new Set<() => void>();

  constructor() {
    super();
  }

  /**
   * @description Subscribe to durable session events
   * @summary Registers one `emit` handler on `session/event` that records the
   * start and end of each turn. The server and a plugin can both attach, each through its
   * own view of the bus: every call has its own subscription, and the disposer of
   * one leaves the others. The state is forgotten with the last one.
   * @param {TurnTrackingBus} bus - the harness event bus.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} a disposer that removes the subscription.
   * @method
   * @memberOf TurnTrackingService
   */
  attach(bus: TurnTrackingBus, ...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.attach);
    let unsubscribe: () => void;
    try {
      unsubscribe = bus.register(
        "session/event",
        "emit",
        (event: SessionEvent) => this.onSessionEvent(event),
        ...args
      );
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        "Failed to subscribe the turn tracker to session events",
        "TurnTrackingSubscribeError"
      );
    }
    log.debug("Turn tracking attached to session events");
    this.subscriptions.add(unsubscribe);
    return () => {
      if (!this.subscriptions.delete(unsubscribe)) return;
      unsubscribe();
      if (this.subscriptions.size === 0) this.inProgress.clear();
    };
  }

  /**
   * @description Remove every session-event subscription
   * @returns {void}
   * @method
   * @memberOf TurnTrackingService
   */
  detach(): void {
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions.clear();
    this.inProgress.clear();
  }

  /**
   * @description Record one turn as open for a session in this process
   * @param {string} sessionId - the session with the open turn.
   * @param {string} [turnId] - the turn that opened; sessions keep the set of open turn ids.
   * @returns {void}
   * @method
   * @memberOf TurnTrackingService
   */
  markTurnInProgress(sessionId: string, turnId?: string): void {
    if (!sessionId) return;
    const key = turnId ?? "";
    let turns = this.inProgress.get(sessionId);
    if (!turns) {
      turns = new Set<string>();
      this.inProgress.set(sessionId, turns);
    }
    turns.add(key);
    if (turns.size === 1) notifySessionLive(this.bus, sessionId);
  }

  /**
   * @description Clear one turn's in-process run state
   * @param {string} sessionId - the session whose turn ended.
   * @param {string} [turnId] - the turn that ended; other open turns of the session stay running.
   * @returns {void}
   * @method
   * @memberOf TurnTrackingService
   */
  markTurnEnded(sessionId: string, turnId?: string): void {
    if (!sessionId) return;
    const turns = this.inProgress.get(sessionId);
    if (!turns) return;
    turns.delete(turnId ?? "");
    if (turns.size > 0) return;
    this.inProgress.delete(sessionId);
    notifySessionLive(this.bus, sessionId);
  }

  /**
   * @description Forget every open turn of one conversation
   * @summary Called when the conversation is deleted for good.
   * @param {string} sessionId - conversation whose turn state leaves.
   * @returns {void}
   * @method
   * @memberOf TurnTrackingService
   */
  forgetSession(sessionId: string): void {
    this.inProgress.delete(sessionId);
  }

  /**
   * @description Whether a session has an open turn in this process
   * @param {string} sessionId - the session to test.
   * @returns {boolean} true while any turn of the session is open in this process.
   * @method
   * @memberOf TurnTrackingService
   */
  isTurnInProgress(sessionId: string): boolean {
    return (this.inProgress.get(sessionId)?.size ?? 0) > 0;
  }

  /**
   * @description Project one session's latest turn tail
   * @summary Reads the session row and its append-only log, then folds the last
   * turn boundary. A session whose row or log cannot be read raises the decaf
   * error unchanged.
   * @param {string} sessionId - the durable session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<SessionTurnTail>} the projected tail.
   * @throws {SessionNotFoundError} when the session row does not exist.
   * @method
   * @memberOf TurnTrackingService
   */
  async tail(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTurnTail> {
    const { log } = (await this.logCtx(args, "tail", true)).for(this.tail);
    if (!sessionId) {
      throw new HarnessError("A turn tail requires a session id");
    }
    const session = await this.sessions.getSession(sessionId, ...args);
    const events = await this.sessions.history(sessionId, ...args);
    const projected = toSessionTurnTail(sessionId, events, session.title);
    log.debug(`Projected turn tail for session "${sessionId}"`, {
      state: projected.state,
    });
    return projected;
  }

  /**
   * @description Project the tails of several sessions, skipping unreadable ones
   * @param {ReadonlyArray<string>} sessionIds - the sessions to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<Array<SessionTurnTail>>} the tails that could be read.
   * @method
   * @memberOf TurnTrackingService
   */
  async tails(
    sessionIds: ReadonlyArray<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTurnTail[]> {
    const { log } = (await this.logCtx(args, "tails", true)).for(this.tails);
    const tails: SessionTurnTail[] = [];
    for (const sessionId of sessionIds) {
      try {
        tails.push(await this.tail(sessionId, ...args));
      } catch (error: unknown) {
        log.warn(`Could not inspect the turn tail of "${sessionId}"`, error);
      }
    }
    return tails;
  }

  /**
   * @description Select the sessions whose latest turn needs recovery
   * @param {ReadonlyArray<string>} sessionIds - the sessions to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<Array<SessionTurnTail>>} the interrupted tails.
   * @method
   * @memberOf TurnTrackingService
   */
  async interrupted(
    sessionIds: ReadonlyArray<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTurnTail[]> {
    const tails = await this.tails(sessionIds, ...args);
    return tails.filter((tail) => tail.interrupted);
  }

  private onSessionEvent(event: SessionEvent): void {
    const sessionId =
      typeof (event as any)?.sessionId === "string"
        ? (event as any).sessionId
        : undefined;
    if (!sessionId) return;
    const rawTurn = (event as any)?.payload?.turnId;
    const turnId = typeof rawTurn === "string" && rawTurn.length > 0 ? rawTurn : undefined;
    if (event.type === "turn/start") {
      this.markTurnInProgress(sessionId, turnId);
      return;
    }
    if (
      event.type === "turn/end" ||
      event.type === TURN_INTERRUPTED_EVENT
    ) {
      this.markTurnEnded(sessionId, turnId);
    }
  }
}
