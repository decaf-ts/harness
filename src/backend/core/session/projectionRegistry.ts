import { HarnessError } from "../../../shared/errors";
import type { SessionEvent } from "../../../shared/session/models";
import {
  SessionStateRegistry,
  type SessionDataViewLike,
  type SessionStateHeader,
  type SessionStateKeySelection,
  type SessionStateSchema,
} from "./stateMap";

/**
 * @description Client-facing view of one projection's folded state
 * @summary A wire turns the domain state into the shape carriers render or
 * transmit. `view` must be synchronous and should return a new reference when
 * the visible value changes, because publication is gated on `Object.is` of the
 * raw view. `viewSchema` validates the outgoing value (and therefore fails a
 * view that accidentally returns a Promise). `summary` defaults to `true`; set
 * it `false` for a client-visible unit that must not appear in summary keys.
 * @template V The client-facing value type.
 * @interface SessionProjectionWire
 * @category Session
 */
export interface SessionProjectionWire<V = unknown> {
  /** Validator for the outgoing client-facing value. */
  readonly viewSchema: SessionStateSchema<V>;
  /** Synchronous projection from the folded state to the client-facing value. */
  readonly view: (state: unknown) => V;
  /** Whether the key counts as a summary key; defaults to `true`. */
  readonly summary?: boolean;
}

/**
 * @description A persisted state fold that may also expose a client-visible view
 * @summary Extends the state-map contract with a required durable form
 * (`stateVersion` plus `stateSchema`) and an optional {@link SessionProjectionWire}.
 * A unit without a wire is host-only: it folds and is checkpointed, but never
 * publishes. A unit with a wire publishes when its raw view changes.
 * @template K The literal string key that identifies the projection.
 * @template S The state value type produced by the fold.
 * @interface SessionProjectionDefinition
 * @category Session
 */
export interface SessionProjectionDefinition<
  K extends string = string,
  S = unknown
> {
  /** Key the projection is registered and read under. */
  readonly key: K;
  /** Validator for the state's persisted form. */
  readonly stateSchema: SessionStateSchema<S>;
  /** Seed the state for an empty log, given the session header and inherited cut. */
  readonly init: (
    header: SessionStateHeader,
    inheritedEventCount: number
  ) => S;
  /** Fold one durable event into `state`; return `state` unchanged when it does not apply. */
  readonly apply: (state: S, event: SessionEvent) => S;
  /** Client-facing view; omitted for a host-only unit that never publishes. */
  readonly wire?: SessionProjectionWire;
  /** Non-negative integer persisted-form version. */
  readonly stateVersion: number;
}

/**
 * @description Read-time metadata for one projection unit
 * @summary `seq` is the state cell's read watermark, `registered` whether the
 * key currently has a live registration, and `error` whether the fold stopped.
 * Metadata is reported for host-only and client-visible units alike.
 * @interface SessionProjectionStateMeta
 * @category Session
 */
export interface SessionProjectionStateMeta {
  /** Sequence of the last event folded into the state cell. */
  readonly seq: number;
  /** Persisted-form version of the registered unit. */
  readonly stateVersion: number;
  /** Whether the key currently has at least one live registration. */
  readonly registered: boolean;
  /** Whether the fold stopped because `apply` threw. */
  readonly error: boolean;
}

/**
 * @description Client-visible projection values read as one consistent cut
 * @summary `values` holds only client-visible units whose wire succeeded, while
 * `meta` covers every registered unit, so a host-only unit is observable through
 * metadata but never appears in `values`. `asOfSeq` is the view watermark (`-1`
 * for an empty log) and `error` carries the first stopped client-visible unit's
 * thrown value instead of raising.
 * @interface SessionProjectionSnapshot
 * @category Session
 */
export interface SessionProjectionSnapshot {
  /** Last folded event seq; `-1` for an empty log. */
  readonly asOfSeq: number;
  /** Client-visible values keyed by projection key. */
  readonly values: Record<string, unknown>;
  /** Per-key metadata for every registered unit, host-only included. */
  readonly meta: Record<string, SessionProjectionStateMeta>;
  /** First stopped client-visible unit's thrown value, when any. */
  readonly error?: unknown;
}

/**
 * @description One client-visible projection value that changed on a driven event
 * @summary `value` is the schema-validated client view and `seq` is the driven
 * event's sequence, which is also the log watermark the value reflects through.
 * @interface SessionProjectionChange
 * @category Session
 */
export interface SessionProjectionChange {
  /** Session whose view changed. */
  readonly sessionId: string;
  /** Projection key that changed. */
  readonly key: string;
  /** Schema-validated client-facing value. */
  readonly value: unknown;
  /** Driven event seq (the log watermark). */
  readonly seq: number;
}

/**
 * @description Every client-visible change produced by one driven event
 * @summary Exactly one call corresponds to a driven event that changed at least
 * one client-visible unit; `changes` lists those units in registration order.
 * An event that changes no client-visible view produces no call.
 * @interface SessionProjectionEventChange
 * @category Session
 */
export interface SessionProjectionEventChange {
  /** Session whose view changed. */
  readonly sessionId: string;
  /** Driven event seq (the log watermark). */
  readonly seq: number;
  /** Changed client-visible units in registration order. */
  readonly changes: ReadonlyArray<{ readonly key: string; readonly value: unknown }>;
}

/**
 * @description Listener invoked once per changed client-visible unit
 * @summary Receives one {@link SessionProjectionChange} per unit per driven event.
 * Listener exceptions propagate after the remaining event-level listeners have
 * received the changes collected before the throw.
 * @typedef {function(SessionProjectionChange): void} SessionProjectionChangeListener
 * @category Session
 */
export type SessionProjectionChangeListener = (
  change: SessionProjectionChange
) => void;

/**
 * @description Listener invoked once per driven event with all client-visible changes
 * @summary Receives a single {@link SessionProjectionEventChange} after every
 * per-unit listener for that event; it is not called when no client-visible view
 * changed.
 * @typedef {function(SessionProjectionEventChange): void} SessionProjectionEventChangeListener
 * @category Session
 */
export type SessionProjectionEventChangeListener = (
  change: SessionProjectionEventChange
) => void;

interface ErasedWire {
  viewSchema: SessionStateSchema;
  view(state: unknown): unknown;
  summary: boolean;
}

interface ErasedProjectionDefinition {
  key: string;
  wire: ErasedWire | undefined;
  stateVersion: number;
}

interface ViewCell {
  previousState?: unknown;
  readonly views: [unknown, unknown];
}

interface ViewEntry {
  readonly def: ErasedProjectionDefinition;
  readonly cells: Map<SessionDataViewLike, ViewCell>;
  refs: number;
}

function selectedKeys(
  keys: SessionStateKeySelection | undefined
): ReadonlySet<string> | undefined {
  if (keys === undefined) return undefined;
  return keys instanceof Set ? keys : new Set<string>(keys);
}

/**
 * @description Publication registry for client-visible session projections
 * @summary Wraps a {@link SessionStateRegistry}: `register` installs the same
 * fold as a state key and keeps the optional wire, while `publish` turns one
 * driven log event into change notifications. The drive contract is:
 *
 * - One frame per driven event: `publish` only acts when the event is the view's
 *   tail (`event.seq === view.seq - 1`), so a batch append publishes only at its
 *   last member with the batch's final values.
 * - `seq` is the log watermark the values reflect through (the driven event's
 *   seq), not a per-unit counter.
 * - A client-visible unit publishes on its first driven event, because the cell
 *   has no previous comparison reference yet.
 * - Host-only units (no wire) never publish; they exist for checkpointing and
 *   host reads.
 * - Stopped units publish nothing, because a cell whose `apply` threw is skipped
 *   by the change comparison.
 *
 * `publish` keeps a two-slot raw-view cache per unit so an unchanged raw view is
 * suppressed by `Object.is`; listeners see only schema-validated values.
 * @class SessionProjectionRegistry
 * @category Session
 * @example
 * ```typescript
 * const states = new SessionStateRegistry();
 * const projections = new SessionProjectionRegistry(states);
 * const release = projections.register({
 *   key: "turnCount",
 *   stateVersion: 1,
 *   stateSchema: { parse: (value) => Number(value) },
 *   init: () => 0,
 *   apply: (count, event) => (event.type === "turn/start" ? count + 1 : count),
 *   wire: { viewSchema: { parse: (value) => Number(value) }, view: (state) => state },
 * });
 * const stop = projections.onEventChanged((change) => console.log(change.seq));
 * ```
 */
export class SessionProjectionRegistry {
  private readonly entries = new Map<string, ViewEntry>();
  private readonly listeners = new Set<SessionProjectionChangeListener>();
  private readonly eventListeners = new Set<SessionProjectionEventChangeListener>();
  private summaryKeySet: ReadonlySet<string> | undefined;

  constructor(private readonly states: SessionStateRegistry) {}

  /**
   * @description Register a projection unit and its optional client view
   * @summary Delegates the fold to {@link SessionStateRegistry.register} and
   * records the wire. A live key may only be re-registered with the same
   * `summary` flag; if the internal state registration fails, the projection
   * entry is rolled back. The returned disposer is idempotent and releases both
   * the state and projection reference counts.
   * @template S The state value type produced by the fold.
   * @param {SessionProjectionDefinition} definition - the projection fold plus durable form and optional wire.
   * @return {function(): void} an idempotent release disposer.
   * @throws {HarnessError} when `stateVersion` is not a non-negative safe
   * integer, or a live key is re-registered with a different `summary` flag.
   * @method
   * @memberOf SessionProjectionRegistry
   */
  register<S>(definition: SessionProjectionDefinition<string, S>): () => void {
    if (!Number.isSafeInteger(definition.stateVersion) || definition.stateVersion < 0) {
      throw new HarnessError(
        `Session projection "${String(
          definition.key
        )}" stateVersion must be a non-negative integer, got ${String(
          definition.stateVersion
        )}`
      );
    }
    const key = definition.key;
    const existing = this.entries.get(key);
    const summary = definition.wire ? definition.wire.summary !== false : undefined;
    if (
      existing !== undefined &&
      existing.refs > 0 &&
      (existing.def.wire?.summary ?? undefined) !== summary
    ) {
      throw new HarnessError(
        `Session projection "${key}" is already registered with summary=${String(
          existing.def.wire?.summary
        )}; refusing to share it with summary=${String(summary)}`
      );
    }

    const disposeState = this.states.register({
      key,
      init: definition.init,
      apply: definition.apply,
      stateVersion: definition.stateVersion,
      stateSchema: definition.stateSchema,
    });

    let entry: ViewEntry;
    try {
      const erased: ErasedProjectionDefinition = {
        key,
        wire: definition.wire
          ? {
              viewSchema: definition.wire.viewSchema,
              view: (state) => definition.wire!.view(state),
              summary: definition.wire.summary !== false,
            }
          : undefined,
        stateVersion: definition.stateVersion,
      };
      if (existing === undefined || existing.refs === 0) {
        entry = { def: erased, cells: new Map(), refs: 1 };
        this.entries.set(key, entry);
        this.summaryKeySet = undefined;
      } else {
        existing.refs += 1;
        entry = existing;
      }
    } catch (error) {
      disposeState();
      throw error;
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      disposeState();
      entry.refs -= 1;
      if (entry.refs === 0) this.summaryKeySet = undefined;
    };
  }

  /**
   * @description Whether any projection unit currently has a live registration
   * @return {boolean} `true` when at least one projection key has `refs > 0`.
   * @method
   * @memberOf SessionProjectionRegistry
   */
  hasRegistered(): boolean {
    for (const entry of this.entries.values()) {
      if (entry.refs > 0) return true;
    }
    return false;
  }

  /**
   * @description Subscribe to per-unit projection changes
   * @summary The listener is called once per changed client-visible unit per
   * driven event, before the event-level listeners. The returned disposer is
   * idempotent and removes only this listener.
   * @param {SessionProjectionChangeListener} listener - receives one change per unit.
   * @return {function(): void} an idempotent unsubscribe disposer.
   * @method
   * @memberOf SessionProjectionRegistry
   */
  onChanged(listener: SessionProjectionChangeListener): () => void {
    this.listeners.add(listener);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Subscribe to one combined change notification per driven event
   * @summary The listener is called once after the per-unit listeners for a
   * driven event, with every client-visible unit that changed. It is not called
   * when the event changed no client-visible view. The returned disposer is
   * idempotent and removes only this listener.
   * @param {SessionProjectionEventChangeListener} listener - receives the per-event batch.
   * @return {function(): void} an idempotent unsubscribe disposer.
   * @method
   * @memberOf SessionProjectionRegistry
   */
  onEventChanged(listener: SessionProjectionEventChangeListener): () => void {
    this.eventListeners.add(listener);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.eventListeners.delete(listener);
    };
  }

  /**
   * @description Publish the client-visible changes of one driven event
   * @summary Acts only when `event.seq === view.seq - 1`, so exactly one frame
   * is emitted per driven event and a batch publishes at its final member. For
   * each live, non-stopped unit with a wire, compares the raw wire value against
   * the previous comparison slot (`Object.is`), validates it with
   * `viewSchema`, then notifies per-unit listeners and finally the event-level
   * listeners once with every collected change. Host-only units and units with
   * no comparison reference update the slot but never notify until their first
   * driven change. Event-level listeners still receive changes collected before a
   * listener throws, because notification happens in a `finally` block.
   * @param {SessionDataViewLike} view - the view the event was appended to.
   * @param {SessionEvent} event - the driven event; must be the view's tail.
   * @return {void}
   * @method
   * @memberOf SessionProjectionRegistry
   */
  publish(view: SessionDataViewLike, event: SessionEvent): void {
    if (event.seq !== view.seq - 1) return;
    const observed = this.listeners.size > 0 || this.eventListeners.size > 0;
    const changes: Array<{ key: string; value: unknown }> = [];
    try {
      for (const entry of this.entries.values()) {
        if (entry.refs === 0) continue;
        const read = this.states.getState(view, entry.def.key);
        if (read === undefined || read.meta.error) continue;
        const state = read.value;
        let cell = entry.cells.get(view);
        if (cell === undefined) {
          cell = { views: [undefined, undefined] };
          entry.cells.set(view, cell);
        }
        const changed =
          !Object.hasOwn(cell, "previousState") ||
          !Object.is(state, cell.previousState);
        cell.previousState = state;
        const wire = entry.def.wire;
        if (!changed || wire === undefined) continue;
        const views = cell.views;
        const previous = views[1];
        views[0] = views[1];
        if (!observed) {
          views[1] = undefined;
          continue;
        }
        const value = wire.view(state);
        views[1] = value;
        if (Object.is(previous, value)) continue;
        const validated = wire.viewSchema.parse(value);
        changes.push({ key: entry.def.key, value: validated });
        for (const listener of this.listeners) {
          listener({
            sessionId: view.sessionId,
            key: entry.def.key,
            value: validated,
            seq: event.seq,
          });
        }
      }
    } finally {
      if (changes.length > 0) {
        for (const listener of this.eventListeners) {
          listener({
            sessionId: view.sessionId,
            seq: event.seq,
            changes,
          });
        }
      }
    }
  }

  /**
   * @description Read client-visible projection values at the view watermark
   * @summary Runs each selected unit's wire over its state, advancing the fold to
   * the view end first. `values` contains only client-visible units whose parse
   * succeeded; `meta` covers every registered unit including host-only ones.
   * `asOfSeq` is the view watermark (`-1` for an empty log) and `error` is the
   * first stopped client-visible unit's thrown value.
   * @param {SessionDataViewLike} view - the view to read.
   * @param {SessionStateKeySelection} [keys] - optional key filter.
   * @return {SessionProjectionSnapshot} client values, per-unit metadata, and any first error.
   * @throws {HarnessError} when a wire view returns a value its `viewSchema` rejects.
   * @method
   * @memberOf SessionProjectionRegistry
   */
  getProjections(
    view: SessionDataViewLike,
    keys?: SessionStateKeySelection
  ): SessionProjectionSnapshot {
    const selected = selectedKeys(keys);
    const values: Record<string, unknown> = {};
    const meta: Record<string, SessionProjectionStateMeta> = {};
    let failure: { readonly error: unknown } | undefined;
    for (const entry of this.entries.values()) {
      if (entry.refs === 0) continue;
      if (selected !== undefined && !selected.has(entry.def.key)) continue;
      const read = this.states.getState(view, entry.def.key);
      if (read === undefined) continue;
      meta[entry.def.key] = {
        seq: read.meta.seq,
        stateVersion: entry.def.stateVersion,
        registered: read.meta.registered,
        error: read.meta.error,
      };
      const wire = entry.def.wire;
      if (wire === undefined) continue;
      if (read.meta.error) failure ??= { error: read.error };
      values[entry.def.key] = wire.viewSchema.parse(wire.view(read.value));
    }
    return {
      asOfSeq: view.seq === 0 ? -1 : view.seq - 1,
      values,
      meta,
      ...failure,
    };
  }

  /**
   * @description Keys of live client-visible units that count toward session summaries
   * @summary A unit is a summary key when it has a wire and its `summary` flag is
   * not `false`. The set is cached until a registration is added or released and
   * is safe to retain only for the current registration generation.
   * @return {ReadonlySet<string>} the current summary keys.
   * @method
   * @memberOf SessionProjectionRegistry
   */
  summaryKeys(): ReadonlySet<string> {
    this.summaryKeySet ??= this.deriveSummaryKeys();
    return this.summaryKeySet;
  }

  private deriveSummaryKeys(): ReadonlySet<string> {
    const keys = new Set<string>();
    for (const entry of this.entries.values()) {
      if (entry.refs === 0) continue;
      if (entry.def.wire === undefined || !entry.def.wire.summary) continue;
      keys.add(entry.def.key);
    }
    return keys;
  }
}
