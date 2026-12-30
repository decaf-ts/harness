import { HarnessError } from "../../../shared/errors";
import type { ForkSessionInput, ForkSessionResult } from "./fork";
import type { Session, SessionEvent } from "../../../shared/session/models";
import {
  SessionProjectionRegistry,
  type SessionProjectionDefinition,
  type SessionProjectionSnapshot,
  type SessionProjectionChangeListener,
  type SessionProjectionEventChangeListener,
} from "./projectionRegistry";
import {
  SessionStateRegistry,
  type SessionDataViewLike,
  type SessionStateEntry,
  type SessionStateFailure,
  type SessionStateHeader,
  type SessionStateKeySelection,
  type SessionStateRegistration,
  type SessionStateRows,
  type SessionStateSnapshot,
} from "./stateMap";

export * from "./stateMap";
export * from "./projectionRegistry";

/**
 * @description One session header plus its durable events
 * @summary The payload a {@link SessionDataSource} returns for
 * {@link SessionDataService.open}. Events may arrive in any order; the view
 * sorts them by `seq`, and folds require the sequence to be contiguous.
 * @interface SessionDataLoad
 * @category Session
 */
export interface SessionDataLoad {
  /** The session header. */
  readonly session: Session;
  /** Durable events belonging to the session. */
  readonly events: ReadonlyArray<SessionEvent>;
}

/**
 * @description Provider seam that loads and forks session data
 * @summary `SessionDataService` is provider-owned: the harness supplies this
 * source (the session log service backs it with `harness-sessions`
 * persistence), and the data layer never reaches an adapter directly. `load`
 * must reject for an unknown session rather than return an empty load. `fork`
 * is optional; when absent, {@link SessionDataService.fork} rejects.
 * @interface SessionDataSource
 * @category Session
 */
export interface SessionDataSource {
  /** Load the session header and events, or reject when the session is unknown. */
  load(sessionId: string): Promise<SessionDataLoad>;
  /** Optional provider-side inclusive-event fork used by {@link SessionDataService.fork}. */
  fork?(input: ForkSessionInput): Promise<ForkSessionResult>;
}

function headerOf(session: Session): SessionStateHeader {
  return {
    sessionId: session.sessionId,
    title: session.title,
    model: session.model,
    status: session.status,
    parentSessionId: session.parentSessionId,
    origin: session.origin,
    inheritedEventCount: session.inheritedEventCount ?? 0,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

/**
 * @description Read view over one session's header and durable log
 * @summary The concrete {@link SessionDataViewLike} that state cells fold over.
 * It sorts the loaded events by `seq`, exposes the next seq as its watermark,
 * and lets the service append a newly driven event at the tail. State reads
 * delegate to the registry, so a view shares one cell per key with every other
 * reader of the same key.
 *
 * A forked child's `inheritedEventCount` is carried into the header and the
 * property, which is how an `init` can seed a child differently from a fresh
 * session before the copied prefix is folded.
 * @class SessionDataView
 * @category Session
 * @implements SessionDataViewLike
 * @param {Session} session - the persisted session header.
 * @param {SessionEvent[]} events - durable events, in any order.
 * @param {SessionStateRegistry} states - registry the view reads state from.
 */
export class SessionDataView implements SessionDataViewLike {
  readonly sessionId: string;
  readonly header: SessionStateHeader;
  readonly inheritedEventCount: number;
  private readonly events: SessionEvent[];

  constructor(
    session: Session,
    events: ReadonlyArray<SessionEvent>,
    private readonly states: SessionStateRegistry
  ) {
    this.sessionId = session.sessionId;
    this.header = headerOf(session);
    this.inheritedEventCount = session.inheritedEventCount ?? 0;
    this.events = [...events].sort((left, right) => left.seq - right.seq);
  }

  /**
   * @description Next sequence to append; the view's log watermark
   * @summary Equals the last event's seq plus one, or `0` when the log is empty.
   * @return {number} the next seq.
   */
  get seq(): number {
    const last = this.events[this.events.length - 1];
    return last === undefined ? 0 : last.seq + 1;
  }

  /**
   * @description Whether the view holds no events
   * @return {boolean} `true` when `seq` is `0`.
   */
  get isEmpty(): boolean {
    return this.seq === 0;
  }

  /**
   * @description Read one event by sequence
   * @summary Uses array position as a fast path and confirms `event.seq`, so a
   * hole in the log returns `undefined` instead of a neighbouring event.
   * @param {number} seq - the sequence to read.
   * @return {SessionEvent | undefined} the event at `seq`, if present.
   */
  eventAt(seq: number): SessionEvent | undefined {
    const event = this.events[seq];
    return event !== undefined && event.seq === seq ? event : undefined;
  }

  /**
   * @description Slice contiguous events by sequence range
   * @param {number} [fromSeq] - inclusive start seq; defaults to `0`.
   * @param {number} [toSeqExclusive] - exclusive end seq; defaults to the event count.
   * @return {SessionEvent[]} the sliced events.
   */
  snapshotEvents(
    fromSeq = 0,
    toSeqExclusive = this.events.length
  ): ReadonlyArray<SessionEvent> {
    return this.events.slice(fromSeq, toSeqExclusive);
  }

  /**
   * @description Append a driven event at the tail
   * @summary Ignores an event already below the watermark (a duplicate drive)
   * and raises when the event would skip a seq, because a view must never expose
   * a non-contiguous log to a fold.
   * @param {SessionEvent} event - the event to append.
   * @return {void}
   * @throws {HarnessError} when `event.seq` is past the current watermark.
   */
  include(event: SessionEvent): void {
    if (event.seq < this.seq) return;
    if (event.seq > this.seq) {
      throw new HarnessError(
        `Session "${this.sessionId}" cannot fold event seq ${event.seq} over watermark ${this.seq}`
      );
    }
    this.events.push(event);
  }

  /**
   * @description Read one state key at this view's watermark
   * @param {string} key - the state key.
   * @return {SessionStateEntry | undefined} the value and metadata, or
   * `undefined` when the key was never registered.
   */
  getState(key: string): SessionStateEntry<unknown> | undefined {
    return this.states.getState(this, key);
  }

  /**
   * @description Read several state keys as one snapshot at this view's watermark
   * @param {SessionStateKeySelection} [keys] - optional key filter.
   * @return {SessionStateSnapshot} the values and metadata.
   */
  getStates(keys?: SessionStateKeySelection): SessionStateSnapshot {
    return this.states.getStates(this, keys);
  }

  /**
   * @description Seed this view's cells from persisted checkpoint rows
   * @summary Rows that do not match the registered version/schema are ignored
   * per key, then each seeded cell folds forward to this view's watermark.
   * @param {SessionStateRows} rows - persisted rows keyed by state key.
   * @return {void}
   */
  restoreStateRows(rows: SessionStateRows): void {
    this.states.restoreStateRows(this, rows);
  }
}

/**
 * @description Provider-owned seam for session state, projections, and driven events
 * @summary Owns one {@link SessionStateRegistry} and one
 * {@link SessionProjectionRegistry}, and caches one {@link SessionDataView} per
 * session. It is the Decaf counterpart of the upstream `ctx.sessionData` State
 * Map: callers register folds here, reads advance the fold on demand, and
 * {@link drive} applies one freshly appended event before the log service
 * broadcasts it.
 *
 * Views are opened once and cached, so the `inheritedEventCount` reported by the
 * source's session header seeds fork children with their copied prefix length
 * even though the copied events are folded like any others. A source failure
 * leaves no half-open view behind, and {@link invalidate} drops a cached view
 * when an external write (such as a fork) has changed the durable log.
 * @class SessionDataService
 * @category Session
 * @param {SessionDataSource} source - provider that loads (and optionally forks) session data.
 * @example
 * ```typescript
 * const data = new SessionDataService({
 *   load: async (sessionId) => ({ session, events }),
 * });
 * const release = data.registerProjection(turnCountProjection);
 * await data.drive(session.sessionId, event);
 * const { values } = await data.getProjections(session.sessionId);
 * release();
 * ```
 */
export class SessionDataService {
  private readonly states = new SessionStateRegistry();
  private readonly projections = new SessionProjectionRegistry(this.states);
  private readonly views = new Map<string, SessionDataView>();
  private readonly openings = new Map<string, Promise<SessionDataView>>();

  constructor(private readonly source: SessionDataSource) {}

  /**
   * @description Register an in-memory state fold
   * @summary Delegates to {@link SessionStateRegistry.register}; the
   * registration persists for the service lifetime until released.
   * @template S The state value type produced by the fold.
   * @param {SessionStateRegistration} registration - the state definition plus optional persisted form.
   * @return {function(): void} an idempotent release disposer.
   */
  registerState<S>(
    registration: SessionStateRegistration<string, S>
  ): () => void {
    return this.states.register(registration);
  }

  /**
   * @description Register a projection unit with an optional client-visible view
   * @summary Delegates to {@link SessionProjectionRegistry.register}.
   * @template S The state value type produced by the fold.
   * @param {SessionProjectionDefinition} definition - the projection fold plus durable form and optional wire.
   * @return {function(): void} an idempotent release disposer.
   */
  registerProjection<S>(
    definition: SessionProjectionDefinition<string, S>
  ): () => void {
    return this.projections.register(definition);
  }

  /**
   * @description Whether any state or projection key has a live registration
   * @summary The session log uses this to skip driving when no consumer exists.
   * @return {boolean} `true` when any state or projection registration is live.
   */
  hasRegistrations(): boolean {
    return this.states.hasRegistered() || this.projections.hasRegistered();
  }

  /**
   * @description Subscribe to per-unit projection changes
   * @param {SessionProjectionChangeListener} listener - receives one change per unit.
   * @return {function(): void} an idempotent unsubscribe disposer.
   */
  onChanged(listener: SessionProjectionChangeListener): () => void {
    return this.projections.onChanged(listener);
  }

  /**
   * @description Subscribe to one combined projection change per driven event
   * @param {SessionProjectionEventChangeListener} listener - receives the per-event batch.
   * @return {function(): void} an idempotent unsubscribe disposer.
   */
  onEventChanged(
    listener: SessionProjectionEventChangeListener
  ): () => void {
    return this.projections.onEventChanged(listener);
  }

  /**
   * @description Open (or reuse) the cached view for a session
   * @summary Returns the cached view immediately when one exists. Concurrent
   * opens for the same id share one in-flight load; a rejected load removes the
   * in-flight entry so a later call can retry. The loaded events are not
   * validated for contiguity here, only when a fold reaches them.
   * @param {string} sessionId - the session to open.
   * @return {Promise<SessionDataView>} the session's view.
   */
  async open(sessionId: string): Promise<SessionDataView> {
    const existing = this.views.get(sessionId);
    if (existing !== undefined) return existing;
    const pending = this.openings.get(sessionId);
    if (pending !== undefined) return pending;
    const opening = this.source
      .load(sessionId)
      .then(({ session, events }) => {
        const view = new SessionDataView(session, events, this.states);
        this.views.set(sessionId, view);
        this.openings.delete(sessionId);
        return view;
      })
      .catch((error: unknown) => {
        this.openings.delete(sessionId);
        throw error;
      });
    this.openings.set(sessionId, opening);
    return opening;
  }

  /**
   * @description Drive one appended event through every registered fold and view
   * @summary Opens the view, appends the event at the tail, advances all live
   * state cells, then publishes the changed client-visible projections. Called
   * once per durable append, before the `session/event` broadcast, so a fold
   * failure cannot lose the event: failures are returned as
   * {@link SessionStateFailure}s and the event remains logged.
   * @param {string} sessionId - the session the event belongs to.
   * @param {SessionEvent} event - the newly appended event.
   * @return {Promise<SessionStateFailure[]>} keys whose transition threw.
   * @throws {HarnessError} when the view cannot append a non-tail event.
   */
  async drive(
    sessionId: string,
    event: SessionEvent
  ): Promise<SessionStateFailure[]> {
    const view = await this.open(sessionId);
    view.include(event);
    const failures = this.states.advance(view, event);
    this.projections.publish(view, event);
    return failures;
  }

  /**
   * @description Fork a session through the provider and drop stale cached views
   * @summary Delegates to the source's optional `fork`, then invalidates the
   * cached views for both the source and the child so the next read reloads the
   * durable log. The source log itself is never rewritten by the data layer.
   * @param {ForkSessionInput} input - source id, inclusive boundary, and child lineage.
   * @return {Promise<ForkSessionResult>} the child session plus fork diagnostics.
   * @throws {HarnessError} when the source does not implement `fork`.
   */
  async fork(input: ForkSessionInput): Promise<ForkSessionResult> {
    if (this.source.fork === undefined) {
      throw new HarnessError(
        "The session data source does not support inclusive-event fork"
      );
    }
    const result = await this.source.fork(input);
    this.invalidate(result.sourceSessionId);
    this.invalidate(result.childSessionId);
    return result;
  }

  /**
   * @description Read one state key for a session
   * @summary Opens (or reuses) the view and advances the key to its watermark.
   * @param {string} sessionId - the session to read.
   * @param {string} key - the state key.
   * @return {Promise<SessionStateEntry | undefined>} the value and metadata, or
   * `undefined` when the key was never registered.
   */
  async getState(
    sessionId: string,
    key: string
  ): Promise<SessionStateEntry<unknown> | undefined> {
    const view = await this.open(sessionId);
    return view.getState(key);
  }

  /**
   * @description Read several state keys for a session as one snapshot
   * @param {string} sessionId - the session to read.
   * @param {SessionStateKeySelection} [keys] - optional key filter.
   * @return {Promise<SessionStateSnapshot>} the values and metadata.
   */
  async getStates(
    sessionId: string,
    keys?: SessionStateKeySelection
  ): Promise<SessionStateSnapshot> {
    const view = await this.open(sessionId);
    return view.getStates(keys);
  }

  /**
   * @description Read the client-visible projections for a session
   * @param {string} sessionId - the session to read.
   * @param {SessionStateKeySelection} [keys] - optional key filter.
   * @return {Promise<SessionProjectionSnapshot>} client values, metadata, and any first error.
   */
  async getProjections(
    sessionId: string,
    keys?: SessionStateKeySelection
  ): Promise<SessionProjectionSnapshot> {
    const view = await this.open(sessionId);
    return this.projections.getProjections(view, keys);
  }

  /**
   * @description Keys of live projections that count toward session summaries
   * @return {ReadonlySet<string>} the current summary keys.
   */
  summaryKeys(): ReadonlySet<string> {
    return this.projections.summaryKeys();
  }

  /**
   * @description Drop cached views so the next read reloads from the source
   * @summary With a `sessionId`, drops only that session; with no argument,
   * drops every cached view and in-flight open. Registrations are untouched.
   * @param {string} [sessionId] - the session to drop, or all when omitted.
   * @return {void}
   */
  invalidate(sessionId?: string): void {
    if (sessionId === undefined) {
      this.views.clear();
      this.openings.clear();
      return;
    }
    this.views.delete(sessionId);
    this.openings.delete(sessionId);
  }
}
