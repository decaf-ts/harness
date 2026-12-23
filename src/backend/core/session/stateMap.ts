import { HarnessError } from "../../../shared/errors";
import type { SessionEvent, SessionStatus } from "../../../shared/session/models";

/**
 * @description Error code for two registrations of one state key at different `stateVersion`s
 * @summary `SessionStateRegistry.register` raises a {@link HarnessError} with this
 * code when a live key is already registered at another `stateVersion`. A state
 * key may be shared by several registrants, but only while they agree on the
 * persisted form; re-registering after the reference count reaches zero starts a
 * fresh generation and may pick a new version.
 * @const SESSION_STATE_VERSION_CONFLICT
 * @category Session
 */
export const SESSION_STATE_VERSION_CONFLICT = "SESSION_STATE_VERSION_CONFLICT";

/**
 * @description Error code for a fold that would skip an event sequence
 * @summary `SessionStateRegistry.advance` and `restoreStateRows` raise a
 * {@link HarnessError} with this code when a cell's next seq has no matching
 * `eventAt(seq)` in the view, so the state never silently folds over a hole in
 * the log.
 * @const SESSION_STATE_LOG_GAP
 * @category Session
 */
export const SESSION_STATE_LOG_GAP = "SESSION_STATE_LOG_GAP";

/**
 * @description Error code for an incomplete or invalid persisted state form
 * @summary Raised when a registration declares only one of `stateVersion` and
 * `stateSchema`, or a `stateVersion` that is not a non-negative safe integer.
 * Both fields describe the durable row form of the state and must be supplied
 * together.
 * @const SESSION_STATE_INVALID_PERSISTED_FORM
 * @category Session
 */
export const SESSION_STATE_INVALID_PERSISTED_FORM =
  "SESSION_STATE_INVALID_PERSISTED_FORM";

/**
 * @description Minimal parser/validator for a persisted state value
 * @summary A `SessionStateRegistration` uses one to validate decoded checkpoint
 * rows before they seed a cell. Implementations are expected to throw when the
 * value is not acceptable; `decodeStateRows` treats a throw as "this row does
 * not apply" rather than propagating it.
 * @template S The parsed value type returned by `parse`.
 * @interface SessionStateSchema
 * @category Session
 */
export interface SessionStateSchema<S = unknown> {
  /** Parse `value` into `S` or throw when it is not a valid persisted state. */
  parse(value: unknown): S;
}

/**
 * @description Session metadata a state fold can read when seeding a cell
 * @summary The header is a stable snapshot of the owning session's identity and
 * lineage. `inheritedEventCount` is the copied prefix length of a forked child,
 * so an `init` implementation can distinguish inherited events from live ones.
 * @interface SessionStateHeader
 * @category Session
 */
export interface SessionStateHeader {
  /** Id of the session the state belongs to. */
  readonly sessionId: string;
  /** Session title, when one is set. */
  readonly title?: string;
  /** Model id the session runs. */
  readonly model?: string;
  /** Lifecycle status of the session. */
  readonly status?: SessionStatus;
  /** Source session id for a fork or rewind child. */
  readonly parentSessionId?: string;
  /** Creation origin tag, for example `"fork"` or `"rewind"`. */
  readonly origin?: string;
  /** Number of events copied from the parent before the child's live writes. */
  readonly inheritedEventCount: number;
  /** Session creation timestamp as stored by the adapter. */
  readonly createdAt?: Date | string;
  /** Session last-update timestamp as stored by the adapter. */
  readonly updatedAt?: Date | string;
}

/**
 * @description Pure state fold over one session log
 * @summary A definition names a key, seeds the empty-log state with `init`, and
 * folds one durable event at a time with `apply`. `apply` must be pure and
 * should return the same `state` reference for events that do not change it, so
 * the projection layer can detect changes by reference. The returned state is
 * shared by reference and is not frozen.
 * @template K The literal string key that identifies the state.
 * @template S The state value type produced by the fold.
 * @interface SessionStateDefinition
 * @category Session
 */
export interface SessionStateDefinition<K extends string = string, S = unknown> {
  /** Key the state is registered and read under. */
  readonly key: K;
  /** Seed the state for an empty log, given the session header and inherited cut. */
  readonly init: (
    header: SessionStateHeader,
    inheritedEventCount: number
  ) => S;
  /** Fold one durable event into `state`; return `state` unchanged when it does not apply. */
  readonly apply: (state: S, event: SessionEvent) => S;
}

/**
 * @description A state definition plus its durable checkpoint form
 * @summary `stateVersion` and `stateSchema` describe how the folded value is
 * persisted as a {@link SessionStateRow}. They are optional for in-memory-only
 * state but must be declared together: `register` rejects a registration that
 * supplies only one of them. The version is a non-negative safe integer.
 * @template K The literal string key that identifies the state.
 * @template S The state value type produced by the fold.
 * @interface SessionStateRegistration
 * @category Session
 * @extends SessionStateDefinition
 */
export interface SessionStateRegistration<
  K extends string = string,
  S = unknown
> extends SessionStateDefinition<K, S> {
  /** Non-negative integer version tag written to and checked against checkpoint rows. */
  readonly stateVersion?: number;
  /** Parser that validates a checkpoint row before it seeds a cell. */
  readonly stateSchema?: SessionStateSchema<S>;
}

/**
 * @description Read-time metadata for one state cell
 * @summary `seq` is the last event sequence the cell has folded (`-1` for a
 * cell still at `init`), `registered` is whether the key currently has a live
 * registration, and `error` reports that a transition stopped the cell. A
 * released key keeps its last cell readable with `registered: false` until it
 * registers again and refolds from `init`.
 * @interface SessionStateMeta
 * @category Session
 */
export interface SessionStateMeta {
  /** Sequence of the last event folded into the cell; `-1` before any event. */
  readonly seq: number;
  /** Persisted form version, mirroring the registration. */
  readonly stateVersion?: number;
  /** Whether the key currently has at least one live registration. */
  readonly registered: boolean;
  /** Whether the fold stopped because `apply` threw. */
  readonly error: boolean;
}

/**
 * @description One state value plus its read metadata
 * @summary A stopped cell still returns its accepted-prefix value; `error`
 * carries the thrown value that stopped it and `meta.error` is `true`.
 * @template S The state value type.
 * @interface SessionStateEntry
 * @category Session
 */
export interface SessionStateEntry<S = unknown> {
  /** The folded value at the read watermark. */
  readonly value: S;
  /** Read metadata for the value. */
  readonly meta: SessionStateMeta;
  /** The thrown value that stopped the fold, when `meta.error` is true. */
  readonly error?: unknown;
}

/**
 * @description Several state values read as one consistent cut
 * @summary `asOfSeq` is the read watermark: the last folded event seq, or `-1`
 * for an empty log. Only requested and known keys appear in `states`/`meta`.
 * `error` carries the first stopped cell's thrown value instead of raising.
 * @interface SessionStateSnapshot
 * @category Session
 */
export interface SessionStateSnapshot {
  /** Last folded event seq; `-1` for an empty log. */
  readonly asOfSeq: number;
  /** Folded values keyed by state key. */
  readonly states: Record<string, unknown>;
  /** Per-key read metadata. */
  readonly meta: Record<string, SessionStateMeta>;
  /** First stopped cell's thrown value, when any selected cell stopped. */
  readonly error?: unknown;
}

/**
 * @description A state key whose fold stopped, reported by `advance`
 * @summary `seq` is the cell's accepted-prefix sequence at the moment the
 * transition threw; the registry never folds that key past it.
 * @interface SessionStateFailure
 * @category Session
 */
export interface SessionStateFailure {
  /** Key whose transition threw. */
  readonly key: string;
  /** Accepted-prefix seq the cell stopped at. */
  readonly seq: number;
  /** The value thrown by the transition. */
  readonly error: unknown;
}

/**
 * @description One persisted checkpoint row for a state key
 * @summary The row records the durable form `{ ver, seq, val }`: `ver` must
 * equal the registered `stateVersion`, `seq` is the flow watermark the value
 * reflects through, and `val` is validated by the registered `stateSchema`
 * before it can seed a cell.
 * @interface SessionStateRow
 * @category Session
 */
export interface SessionStateRow {
  /** Persisted form version; must match the registered `stateVersion`. */
  readonly ver: number;
  /** Event seq the stored value reflects through. */
  readonly seq: number;
  /** Stored value, decoded through the registered `stateSchema`. */
  readonly val: unknown;
}

/**
 * @description Persisted checkpoint rows keyed by state key
 * @summary The durable counterpart of a {@link SessionStateSnapshot}: one
 * {@link SessionStateRow} per persisted key. Rows that fail version or schema
 * checks are ignored per key, so a partially valid record still restores the
 * keys that match.
 * @typedef {Readonly<Record<string, SessionStateRow>>} SessionStateRows
 * @category Session
 */
export type SessionStateRows = Readonly<Record<string, SessionStateRow>>;

/**
 * @description Limit a state read to specific keys
 * @summary Accepts either an ordered array of keys or a `Set`. `undefined`
 * means "every registered key"; a selected key that is not registered is simply
 * omitted from the result.
 * @typedef {(string[] | ReadonlySet<string>)} SessionStateKeySelection
 * @category Session
 */
export type SessionStateKeySelection =
  | ReadonlyArray<string>
  | ReadonlySet<string>;

/**
 * @description Minimal read view a state cell folds over
 * @summary `SessionStateRegistry` keys one cell per view, so anything exposing
 * the session identity, header, inherited cut, watermark, and synchronous event
 * access can back a fold. {@link SessionDataView} is the production
 * implementation; a test double only needs these members.
 * @interface SessionDataViewLike
 * @category Session
 */
export interface SessionDataViewLike {
  /** Id of the session the view reads. */
  readonly sessionId: string;
  /** Header used to seed cells. */
  readonly header: SessionStateHeader;
  /** Copied prefix length for a forked child. */
  readonly inheritedEventCount: number;
  /** Watermark: the next seq to append, or `0` for an empty log. */
  readonly seq: number;
  /** Event at a given seq, if the view holds it. */
  eventAt(seq: number): SessionEvent | undefined;
  /** Contiguous events in `[fromSeq, toSeqExclusive)`. */
  snapshotEvents(
    fromSeq?: number,
    toSeqExclusive?: number
  ): ReadonlyArray<SessionEvent>;
}

interface ErasedStateDefinition {
  key: string;
  init(header: SessionStateHeader, inheritedEventCount: number): unknown;
  apply(state: unknown, event: SessionEvent): unknown;
  stateVersion: number | undefined;
  stateSchema: SessionStateSchema | undefined;
}

interface StateCell {
  state: unknown;
  observedSeq: number;
  failure?: { readonly error: unknown };
}

interface StateEntry {
  readonly def: ErasedStateDefinition;
  readonly cells: Map<SessionDataViewLike, StateCell>;
  refs: number;
}

function selectedKeys(
  keys: SessionStateKeySelection | undefined
): ReadonlySet<string> | undefined {
  if (keys === undefined) return undefined;
  return keys instanceof Set ? keys : new Set<string>(keys);
}

function metaOf(
  def: ErasedStateDefinition,
  cell: StateCell,
  registered: boolean
): SessionStateMeta {
  return {
    seq: cell.observedSeq,
    stateVersion: def.stateVersion,
    registered,
    error: cell.failure !== undefined,
  };
}

/**
 * @description Incremental State Map over a session log
 * @summary Holds one cell per registered key and {@link SessionDataViewLike},
 * folds each cell lazily from the log on first touch, then advances it one event
 * at a time. Registration is reference-counted: several registrants may share a
 * key, the first definition wins, and a released key keeps its last cell
 * readable with `registered: false` until the key registers again and refolds
 * from `init`.
 *
 * A transition that throws stops only that key at the accepted prefix and is
 * reported through {@link SessionStateEntry.error} or
 * {@link SessionStateSnapshot.error}; other keys keep folding. Gaps in the log
 * raise {@link SESSION_STATE_LOG_GAP} instead of skipping events. Persisted
 * {@link SessionStateRows} can seed a cell through {@link decodeStateRows} or
 * {@link restoreStateRows}, which only accept rows whose `ver` matches the
 * registered `stateVersion` and whose `val` passes the `stateSchema`.
 * @class SessionStateRegistry
 * @category Session
 * @example
 * ```typescript
 * const states = new SessionStateRegistry();
 * const release = states.register<"turnCount", number>({
 *   key: "turnCount",
 *   init: () => 0,
 *   apply: (count, event) => (event.type === "turn/start" ? count + 1 : count),
 * });
 * const entry = states.getState(view, "turnCount");
 * release();
 * ```
 */
export class SessionStateRegistry {
  private readonly entries = new Map<string, StateEntry>();

  /**
   * @description Register a state definition for future folds
   * @summary Validates the key, `init`, and `apply`, enforces the paired
   * `stateVersion`/`stateSchema` persisted form, and shares an existing live
   * entry only when its `stateVersion` matches. The returned disposer is
   * idempotent and decrements the reference count; when it reaches zero the key
   * stops advancing but its last cell stays readable.
   * @template K The literal string key that identifies the state.
   * @template S The state value type produced by the fold.
   * @param {SessionStateRegistration} registration - the state definition plus optional persisted form.
   * @return {function(): void} an idempotent release disposer.
   * @throws {HarnessError} when the key, `init`, or `apply` is missing, the
   * persisted form is incomplete or invalid, or a live key is registered at a
   * different `stateVersion` ({@link SESSION_STATE_VERSION_CONFLICT}).
   * @method
   * @memberOf SessionStateRegistry
   */
  register<K extends string, S>(
    registration: SessionStateRegistration<K, S>
  ): () => void {
    const key = registration?.key;
    if (!key || typeof key !== "string") {
      throw new HarnessError("A session state registration needs a key");
    }
    if (typeof registration.init !== "function") {
      throw new HarnessError(
        `Session state "${key}" must provide an init function`
      );
    }
    if (typeof registration.apply !== "function") {
      throw new HarnessError(
        `Session state "${key}" must provide an apply function`
      );
    }
    this.assertPersistedForm(registration);

    const erased: ErasedStateDefinition = {
      key,
      init: (header, inheritedEventCount) =>
        registration.init(header, inheritedEventCount),
      apply: (state, event) => registration.apply(state as S, event),
      stateVersion: registration.stateVersion,
      stateSchema: registration.stateSchema as
        | SessionStateSchema
        | undefined,
    };

    const existing = this.entries.get(key);
    let entry: StateEntry;
    if (existing === undefined || existing.refs === 0) {
      entry = { def: erased, cells: new Map(), refs: 1 };
      this.entries.set(key, entry);
    } else {
      if (existing.def.stateVersion !== erased.stateVersion) {
        throw new HarnessError(
          `Session state "${key}" is already registered at stateVersion ${String(
            existing.def.stateVersion
          )}; refusing to share it with stateVersion ${String(
            erased.stateVersion
          )}`,
          SESSION_STATE_VERSION_CONFLICT
        );
      }
      existing.refs += 1;
      entry = existing;
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      entry.refs -= 1;
    };
  }

  /**
   * @description Whether any state key currently has a live registration
   * @summary Reflects reference counts, so a key that was registered and later
   * fully released reports `false` even though its last cell is still readable.
   * @return {boolean} `true` when at least one key has `refs > 0`.
   * @method
   * @memberOf SessionStateRegistry
   */
  hasRegistered(): boolean {
    for (const entry of this.entries.values()) {
      if (entry.refs > 0) return true;
    }
    return false;
  }

  /**
   * @description Fold one event into every live state cell for a view
   * @summary Cells build lazily from `snapshotEvents(0, event.seq)` on first
   * touch, then advance one seq at a time up to `event.seq`. A cell already
   * stopped stays stopped; a transition that throws stops only its key and is
   * returned. The event must be the view's tail: rebuilding uses the seq range
   * below it.
   * @param {SessionDataViewLike} view - the view the cells belong to.
   * @param {SessionEvent} event - the newly appended event to fold.
   * @return {SessionStateFailure[]} one entry per key whose transition threw.
   * @throws {HarnessError} `SESSION_STATE_LOG_GAP` when an intermediate seq is
   * missing from the view.
   * @method
   * @memberOf SessionStateRegistry
   */
  advance(
    view: SessionDataViewLike,
    event: SessionEvent
  ): SessionStateFailure[] {
    const failures: SessionStateFailure[] = [];
    for (const entry of this.entries.values()) {
      if (entry.refs === 0) continue;
      let cell = entry.cells.get(view);
      if (cell?.failure !== undefined) continue;
      if (cell === undefined) {
        cell = this.buildCell(
          entry.def,
          view.header,
          view.inheritedEventCount,
          view.snapshotEvents(0, event.seq)
        );
        entry.cells.set(view, cell);
      } else {
        this.advanceCell(entry.def, cell, view, event.seq - 1);
      }
      try {
        if (cell.failure !== undefined) throw cell.failure.error;
        if (cell.observedSeq < event.seq) {
          cell.state = entry.def.apply(cell.state, event);
          cell.observedSeq = event.seq;
        }
      } catch (error: unknown) {
        cell.failure ??= { error };
        failures.push({ key: entry.def.key, seq: cell.observedSeq, error });
      }
    }
    return failures;
  }

  /**
   * @description Read one state key for a view
   * @summary Advances the key's cell to the view watermark before reading, so a
   * cold read rebuilds from the log. An unregistered key returns `undefined`; a
   * released key still returns its last cell with `meta.registered: false`.
   * @param {SessionDataViewLike} view - the view to read.
   * @param {string} key - the state key.
   * @return {SessionStateEntry | undefined} the value and metadata, or
   * `undefined` when the key was never registered.
   * @throws {HarnessError} `SESSION_STATE_LOG_GAP` when the fold cannot advance
   * across a missing seq.
   * @method
   * @memberOf SessionStateRegistry
   */
  getState(
    view: SessionDataViewLike,
    key: string
  ): SessionStateEntry<unknown> | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    return this.readEntry(entry, view);
  }

  /**
   * @description Read several state keys as one snapshot at the view watermark
   * @summary With no selection, reads every known key. Only initiated keys with
   * a readable cell appear in `states`/`meta`; `asOfSeq` is the last folded seq
   * (`-1` for an empty log). A stopped cell contributes its accepted-prefix
   * value and the first stopped cell's thrown value becomes `error`.
   * @param {SessionDataViewLike} view - the view to read.
   * @param {SessionStateKeySelection} [keys] - optional key filter.
   * @return {SessionStateSnapshot} the values, per-key metadata, and any first error.
   * @throws {HarnessError} `SESSION_STATE_LOG_GAP` when a fold cannot advance
   * across a missing seq.
   * @method
   * @memberOf SessionStateRegistry
   */
  getStates(
    view: SessionDataViewLike,
    keys?: SessionStateKeySelection
  ): SessionStateSnapshot {
    const selected = selectedKeys(keys);
    const states: Record<string, unknown> = {};
    const meta: Record<string, SessionStateMeta> = {};
    let failure: { readonly error: unknown } | undefined;
    for (const entry of this.entries.values()) {
      if (selected !== undefined && !selected.has(entry.def.key)) continue;
      const read = this.readEntry(entry, view);
      if (read === undefined) continue;
      states[entry.def.key] = read.value;
      meta[entry.def.key] = read.meta;
      if (read.meta.error) failure ??= { error: read.error };
    }
    return {
      asOfSeq: view.seq === 0 ? -1 : view.seq - 1,
      states,
      meta,
      ...failure,
    };
  }

  /**
   * @description Decode persisted checkpoint rows without opening or folding a log
   * @summary Accepts only rows for live keys whose `ver` equals the registered
   * `stateVersion` and whose `val` passes the `stateSchema`; a rejected row is
   * skipped for that key only. The result's `asOfSeq` is the smallest accepted
   * row seq, matching the stored record's own position rather than a log
   * watermark. No transition runs, so this is the cold-read path.
   * @param {SessionStateRows} rows - persisted rows keyed by state key.
   * @param {SessionStateKeySelection} [keys] - optional key filter.
   * @return {SessionStateSnapshot | undefined} the decoded values, or
   * `undefined` when no row decoded.
   * @method
   * @memberOf SessionStateRegistry
   */
  decodeStateRows(
    rows: SessionStateRows,
    keys?: SessionStateKeySelection
  ): SessionStateSnapshot | undefined {
    const selected = selectedKeys(keys);
    const states: Record<string, unknown> = {};
    const meta: Record<string, SessionStateMeta> = {};
    let asOfSeq: number | undefined;
    for (const [key, row] of Object.entries(rows)) {
      if (selected !== undefined && !selected.has(key)) continue;
      const entry = this.entries.get(key);
      if (entry === undefined || entry.refs === 0) continue;
      const decoded = this.decodeRow(entry.def, row);
      if (decoded === undefined) continue;
      states[key] = decoded.value;
      meta[key] = {
        seq: row.seq,
        stateVersion: entry.def.stateVersion,
        registered: true,
        error: false,
      };
      if (asOfSeq === undefined || row.seq < asOfSeq) asOfSeq = row.seq;
    }
    return asOfSeq === undefined
      ? undefined
      : { asOfSeq, states, meta };
  }

  /**
   * @description Seed a view's cells from persisted rows, then fold to the watermark
   * @summary For each live key, decodes the row (version and schema must match),
   * ignores rows newer than the view end, and skips a seed that is older than the
   * cell already present. The seeded cell is then advanced through the remaining
   * events; if that fold stops, the seed is discarded so a later read rebuilds
   * from `init` instead of trusting a partially restored value.
   * @param {SessionDataViewLike} view - the view whose cells are seeded.
   * @param {SessionStateRows} rows - persisted rows keyed by state key.
   * @return {void}
   * @throws {HarnessError} `SESSION_STATE_LOG_GAP` when the post-seed fold cannot
   * advance across a missing seq.
   * @method
   * @memberOf SessionStateRegistry
   */
  restoreStateRows(view: SessionDataViewLike, rows: SessionStateRows): void {
    const end = view.seq === 0 ? -1 : view.seq - 1;
    for (const [key, row] of Object.entries(rows)) {
      const entry = this.entries.get(key);
      if (entry === undefined || entry.refs === 0) continue;
      const decoded = this.decodeRow(entry.def, row);
      if (decoded === undefined) continue;
      if (row.seq > end) continue;
      const current = entry.cells.get(view);
      if (current !== undefined && current.observedSeq > row.seq) continue;
      const seeded: StateCell = { state: decoded.value, observedSeq: row.seq };
      entry.cells.set(view, seeded);
      this.advanceCell(entry.def, seeded, view, end);
      if (seeded.failure !== undefined) entry.cells.delete(view);
    }
  }

  private assertPersistedForm<S>(
    registration: SessionStateRegistration<string, S>
  ): void {
    const hasVersion = registration.stateVersion !== undefined;
    const hasSchema = registration.stateSchema !== undefined;
    if (hasVersion !== hasSchema) {
      throw new HarnessError(
        `Session state "${registration.key}" must declare stateVersion and stateSchema together`,
        SESSION_STATE_INVALID_PERSISTED_FORM
      );
    }
    if (
      hasVersion &&
      (!Number.isSafeInteger(registration.stateVersion) ||
        (registration.stateVersion as number) < 0)
    ) {
      throw new HarnessError(
        `Session state "${registration.key}" stateVersion must be a non-negative integer, got ${String(
          registration.stateVersion
        )}`,
        SESSION_STATE_INVALID_PERSISTED_FORM
      );
    }
  }

  private decodeRow(
    def: ErasedStateDefinition,
    row: SessionStateRow
  ): { readonly value: unknown } | undefined {
    if (def.stateSchema === undefined || row.ver !== def.stateVersion) {
      return undefined;
    }
    try {
      return { value: def.stateSchema.parse(row.val) };
    } catch {
      return undefined;
    }
  }

  private readEntry(
    entry: StateEntry,
    view: SessionDataViewLike
  ): SessionStateEntry<unknown> | undefined {
    const registered = entry.refs > 0;
    const cell = registered ? this.cellFor(entry, view) : entry.cells.get(view);
    if (cell === undefined) return undefined;
    const meta = metaOf(entry.def, cell, registered);
    return cell.failure === undefined
      ? { value: cell.state, meta }
      : { value: cell.state, meta, error: cell.failure.error };
  }

  private cellFor(entry: StateEntry, view: SessionDataViewLike): StateCell {
    const existing = entry.cells.get(view);
    if (existing === undefined) {
      const cell = this.buildCell(
        entry.def,
        view.header,
        view.inheritedEventCount,
        view.snapshotEvents()
      );
      entry.cells.set(view, cell);
      return cell;
    }
    this.advanceCell(
      entry.def,
      existing,
      view,
      view.seq === 0 ? -1 : view.seq - 1
    );
    return existing;
  }

  private buildCell(
    def: ErasedStateDefinition,
    header: SessionStateHeader,
    inheritedEventCount: number,
    events: ReadonlyArray<SessionEvent>
  ): StateCell {
    let state = def.init(header, inheritedEventCount);
    let observedSeq = -1;
    for (const event of events) {
      try {
        state = def.apply(state, event);
      } catch (error: unknown) {
        return { state, observedSeq, failure: { error } };
      }
      observedSeq = event.seq;
    }
    return { state, observedSeq };
  }

  private advanceCell(
    def: ErasedStateDefinition,
    cell: StateCell,
    view: SessionDataViewLike,
    throughSeq: number
  ): void {
    if (cell.failure !== undefined || cell.observedSeq >= throughSeq) return;
    for (let seq = cell.observedSeq + 1; seq <= throughSeq; seq += 1) {
      const event = view.eventAt(seq);
      if (event === undefined || event.seq !== seq) {
        throw new HarnessError(
          `Session state "${def.key}" cannot advance across missing seq ${seq}`,
          SESSION_STATE_LOG_GAP
        );
      }
      try {
        cell.state = def.apply(cell.state, event);
      } catch (error: unknown) {
        cell.failure = { error };
        return;
      }
      cell.observedSeq = seq;
    }
  }
}
