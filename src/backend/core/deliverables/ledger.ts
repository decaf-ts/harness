import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import type {
  DeliverableStatus,
  LedgerEntry,
  LedgerReference,
  LedgerState,
  WorkspaceChange,
  WorkspaceChangeKind,
  WorkspaceChangeLedgerConfig,
  WorkspaceSnapshot,
} from "./types";

/**
 * @description Map a detected transition to the deliverable lifecycle status
 * @param {WorkspaceChangeKind} change - the detected transition.
 * @returns {DeliverableStatus} `present` for created, `missing` for deleted, and
 * `changed` otherwise.
 * @function statusForChange
 * @category Deliverables
 */
export function statusForChange(
  change: WorkspaceChangeKind
): DeliverableStatus {
  if (change === "deleted") return "missing";
  if (change === "changed") return "changed";
  return "present";
}

/**
 * @description Classify the transition between two snapshots
 * @summary Change is detected on content hash, so a touch that rewrites
 * identical bytes is not reported as a change. Absent-to-absent yields no
 * transition.
 * @param {WorkspaceSnapshot} before - previous snapshot.
 * @param {WorkspaceSnapshot} after - current snapshot.
 * @returns {WorkspaceChangeKind | undefined} the transition, or `undefined` when
 * nothing changed.
 * @function classifyWorkspaceChange
 * @category Deliverables
 */
export function classifyWorkspaceChange(
  before: WorkspaceSnapshot,
  after: WorkspaceSnapshot
): WorkspaceChangeKind | undefined {
  if (!before.exists && !after.exists) return undefined;
  if (!before.exists && after.exists) return "created";
  if (before.exists && !after.exists) return "deleted";
  if (before.exists && after.exists) {
    return before.sha256 === after.sha256 ? undefined : "changed";
  }
  return undefined;
}

/**
 * @description Fold one change event into a ledger state
 * @summary Pure function used by replay; returns a new state object and never
 * mutates the input.
 * @param {LedgerState} state - the state before the event.
 * @param {WorkspaceChange} change - the event to apply.
 * @returns {LedgerState} the state after the event.
 * @function applyWorkspaceChange
 * @category Deliverables
 */
export function applyWorkspaceChange(
  state: LedgerState,
  change: WorkspaceChange
): LedgerState {
  const next: LedgerState = { ...state };
  next[change.id] = {
    id: change.id,
    path: change.path,
    absolutePath: change.absolutePath,
    snapshot: change.after,
    status: statusForChange(change.change),
    updatedAt: change.at,
  };
  return next;
}

/**
 * @description Replay change events into a deterministic ledger projection
 * @summary Applying the same ordered events always yields the same state, so a
 * persisted ledger can be rebuilt on restart.
 * @param {ReadonlyArray<WorkspaceChange>} changes - ordered change events.
 * @returns {LedgerState} the projected state keyed by reference id.
 * @function projectWorkspaceChanges
 * @category Deliverables
 */
export function projectWorkspaceChanges(
  changes: readonly WorkspaceChange[]
): LedgerState {
  return changes.reduce(applyWorkspaceChange, {} as LedgerState);
}

function cloneSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return snapshot.exists ? { ...snapshot } : { exists: false };
}

function cloneState(state: LedgerState): LedgerState {
  const result: LedgerState = {};
  for (const key of Object.keys(state).sort()) {
    const entry = state[key];
    result[key] = { ...entry, snapshot: cloneSnapshot(entry.snapshot) };
  }
  return result;
}

/**
 * @description Read a file snapshot from the real filesystem
 * @summary Missing files, non-files, and `ENOTDIR` paths are reported as
 * `{ exists: false }`; other filesystem failures propagate.
 * @param {string} absolutePath - the path to inspect.
 * @returns {Promise<WorkspaceSnapshot>} the snapshot.
 * @function readFileSnapshot
 * @category Deliverables
 */
export async function readFileSnapshot(
  absolutePath: string
): Promise<WorkspaceSnapshot> {
  try {
    const stats = await stat(absolutePath);
    if (!stats.isFile()) return { exists: false };
    const data = await readFile(absolutePath);
    return {
      exists: true,
      size: data.length,
      mtimeMs: stats.mtimeMs,
      sha256: createHash("sha256").update(data).digest("hex"),
    };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "EISDIR") {
      return { exists: false };
    }
    throw error;
  }
}

/**
 * @description Durable, replayable ledger of workspace changes for references
 * @summary Tracks the absolute path and last snapshot of every presented file
 * and, on `reconcile`, detects files that appeared (`created`), changed
 * (`changed`), or disappeared (`deleted`). Events carry a monotonic sequence so
 * replay is stable; `replay` and the exported pure projections rebuild the same
 * state from the same event list.
 * @class WorkspaceChangeLedger
 * @category Deliverables
 * @example
 * ```typescript
 * const ledger = new WorkspaceChangeLedger();
 * await ledger.track({ id: "d1", path: "out.txt", absolutePath: "/tmp/out.txt" });
 * // ...file is written...
 * const changes = await ledger.reconcile(); // [{ change: "created", ... }]
 * const replayed = ledger.replay(changes);
 * ```
 */
export class WorkspaceChangeLedger {
  private readonly references = new Map<string, LedgerReference>();
  private state: LedgerState = {};
  private events: WorkspaceChange[] = [];
  private sequence = 0;
  private readonly now: () => number;
  private readonly read: (absolutePath: string) => Promise<WorkspaceSnapshot>;
  private readonly maxChanges: number;

  constructor(config: WorkspaceChangeLedgerConfig = {}) {
    this.now = config.now ?? Date.now;
    this.read = config.readSnapshot ?? readFileSnapshot;
    this.maxChanges = config.maxChanges ?? 10_000;
  }

  /**
   * @description Snapshot one path through the configured reader
   * @param {string} absolutePath - the path to inspect.
   * @returns {Promise<WorkspaceSnapshot>} the current snapshot.
   */
  snapshot(absolutePath: string): Promise<WorkspaceSnapshot> {
    return this.read(absolutePath);
  }

  /**
   * @description Start observing a reference
   * @summary When a baseline is supplied the reference is seeded without
   * emitting an event (used right after a successful `present`). Without a
   * baseline, the first `reconcile` reports an existing file as `created` and an
   * absent path as unchanged.
   * @param {LedgerReference} reference - the path and owning deliverable id.
   * @param {WorkspaceSnapshot} [baseline] - optional initial snapshot.
   * @returns {WorkspaceSnapshot | undefined} the supplied baseline, if any.
   */
  track(
    reference: LedgerReference,
    baseline?: WorkspaceSnapshot
  ): WorkspaceSnapshot | undefined {
    this.references.set(reference.id, { ...reference });
    if (baseline === undefined) return undefined;
    this.state[reference.id] = {
      id: reference.id,
      path: reference.path,
      absolutePath: reference.absolutePath,
      snapshot: cloneSnapshot(baseline),
      status: baseline.exists ? "present" : "missing",
      updatedAt: this.now(),
    };
    return baseline;
  }

  /**
   * @description Stop observing a reference
   * @param {string} id - the deliverable id.
   */
  untrack(id: string): void {
    this.references.delete(id);
    delete this.state[id];
  }

  /**
   * @description Whether the ledger is already observing a reference
   * @param {string} id - the deliverable id.
   * @returns {boolean} true when tracked.
   */
  isTracked(id: string): boolean {
    return this.references.has(id);
  }

  /**
   * @description Folded state for every tracked reference
   * @returns {LedgerState} a stable, key-sorted copy of the current state.
   */
  snapshotState(): LedgerState {
    return cloneState(this.state);
  }

  /**
   * @description Current entries sorted by most recently updated
   * @returns {LedgerEntry[]} the entries.
   */
  list(): LedgerEntry[] {
    return Object.values(this.state)
      .map((entry) => ({ ...entry, snapshot: cloneSnapshot(entry.snapshot) }))
      .sort((left, right) => right.updatedAt - left.updatedAt);
  }

  /**
   * @description Change events with a sequence strictly greater than `sinceSeq`
   * @param {number} [sinceSeq] - the last consumed sequence.
   * @returns {WorkspaceChange[]} the events in ascending sequence order.
   */
  changes(sinceSeq = 0): WorkspaceChange[] {
    return this.events
      .filter((event) => event.seq > sinceSeq)
      .map((event) => ({
        ...event,
        before: cloneSnapshot(event.before),
        after: cloneSnapshot(event.after),
      }));
  }

  /**
   * @description Detect transitions for every tracked reference
   * @summary Snapshots each reference and emits one event per detected
   * create/change/delete. The stored baseline advances to the observed snapshot
   * so repeated calls without further edits emit nothing.
   * @returns {Promise<WorkspaceChange[]>} newly detected events.
   */
  async reconcile(): Promise<WorkspaceChange[]> {
    const detected: WorkspaceChange[] = [];
    for (const reference of this.references.values()) {
      const current = await this.read(reference.absolutePath);
      const existing = this.state[reference.id];
      const before: WorkspaceSnapshot = existing
        ? existing.snapshot
        : { exists: false };
      const change = classifyWorkspaceChange(before, current);
      const at = this.now();
      if (!change) {
        if (!existing) {
          this.state[reference.id] = {
            id: reference.id,
            path: reference.path,
            absolutePath: reference.absolutePath,
            snapshot: cloneSnapshot(current),
            status: current.exists ? "present" : "missing",
            updatedAt: at,
          };
        }
        continue;
      }
      const event: WorkspaceChange = {
        seq: ++this.sequence,
        at,
        id: reference.id,
        path: reference.path,
        absolutePath: reference.absolutePath,
        change,
        before: cloneSnapshot(before),
        after: cloneSnapshot(current),
      };
      this.state[reference.id] = {
        id: reference.id,
        path: reference.path,
        absolutePath: reference.absolutePath,
        snapshot: cloneSnapshot(current),
        status: statusForChange(change),
        updatedAt: at,
      };
      this.events.push(event);
      detected.push({
        ...event,
        before: cloneSnapshot(event.before),
        after: cloneSnapshot(event.after),
      });
    }
    if (this.events.length > this.maxChanges) {
      this.events = this.events.slice(this.events.length - this.maxChanges);
    }
    return detected;
  }

  /**
   * @description Rebuild ledger state from a persisted event list
   * @summary Replays the events over the current entries for references that
   * have no event in `changes`, so replaying the full log is idempotent and
   * yields the same projection as the pre-replay state. References that do have
   * events are rebuilt from those events. The sequence resumes after the highest
   * replayed event.
   * @param {ReadonlyArray<WorkspaceChange>} changes - ordered events.
   * @returns {LedgerState} the replayed state.
   */
  replay(changes: readonly WorkspaceChange[]): LedgerState {
    const touched = new Set(changes.map((event) => event.id));
    const replayed = projectWorkspaceChanges(changes);
    const next: LedgerState = {};
    for (const key of Object.keys(this.state).sort()) {
      if (!touched.has(key)) next[key] = this.state[key];
    }
    for (const key of Object.keys(replayed).sort()) {
      next[key] = replayed[key];
    }
    this.events = changes.map((event) => ({
      ...event,
      before: cloneSnapshot(event.before),
      after: cloneSnapshot(event.after),
    }));
    this.sequence = this.events.reduce(
      (max, event) => Math.max(max, event.seq),
      0
    );
    this.state = next;
    return this.snapshotState();
  }

  /**
   * @description Drop all tracked references, events, and state.
   */
  clear(): void {
    this.references.clear();
    this.state = {};
    this.events = [];
    this.sequence = 0;
  }
}
