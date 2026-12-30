/**
 * Durable reference scheme used by the deliverables surface.
 *
 * Every recorded deliverable exposes a stable `reference` of the form
 * `deliverable://<id>` so downstream surfaces (chat UI, session log, replay)
 * can point at a delivered artifact without leaking filesystem paths.
 *
 * @const DELIVERABLE_REFERENCE_SCHEME
 * @category Deliverables
 */
export const DELIVERABLE_REFERENCE_SCHEME = "deliverable";

/**
 * Default owner used when no authenticated context is present.
 *
 * @const DEFAULT_DELIVERABLE_OWNER
 * @category Deliverables
 */
export const DEFAULT_DELIVERABLE_OWNER = "local";

/**
 * Default decaf service/alias name for the deliverables service.
 *
 * @const DEFAULT_DELIVERABLE_ALIAS
 * @category Deliverables
 */
export const DEFAULT_DELIVERABLE_ALIAS = "harness-deliverables";

/**
 * Kind of artifact a deliverable references.
 *
 * Only `file` is tracked by the workspace-change ledger today; the model keeps
 * the field discriminated so future artifact kinds can be added without a
 * schema change.
 *
 * @typedef DeliverableKind
 * @category Deliverables
 */
export type DeliverableKind = "file";

/**
 * Lifecycle status of a referenced deliverable.
 *
 * `present` means the file matches the recorded fingerprint, `changed` means it
 * exists but no longer matches, and `missing` means it is gone.
 *
 * @typedef DeliverableStatus
 * @category Deliverables
 */
export type DeliverableStatus = "present" | "changed" | "missing";

/**
 * One detected workspace transition for a referenced file.
 *
 * @typedef WorkspaceChangeKind
 * @category Deliverables
 */
export type WorkspaceChangeKind = "created" | "changed" | "deleted";

/**
 * Fingerprint of an existing referenced file.
 *
 * @interface WorkspaceFileSnapshot
 * @category Deliverables
 */
export interface WorkspaceFileSnapshot {
  exists: true;
  size: number;
  mtimeMs: number;
  sha256: string;
}

/**
 * Snapshot of a referenced path, present or absent.
 *
 * @typedef WorkspaceSnapshot
 * @category Deliverables
 */
export type WorkspaceSnapshot = { exists: false } | WorkspaceFileSnapshot;

/**
 * Public projection of a recorded deliverable.
 *
 * @interface DeliverableView
 * @category Deliverables
 */
export interface DeliverableView {
  id: string;
  reference: string;
  kind: DeliverableKind;
  title: string;
  path: string;
  mimeType?: string;
  description?: string;
  status: DeliverableStatus;
  sha256?: string;
  size?: number;
  mtimeMs?: number;
  sessionId: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * Input accepted by the `present` flow and tool.
 *
 * @interface PresentDeliverableInput
 * @category Deliverables
 */
export interface PresentDeliverableInput {
  path: string;
  title?: string;
  kind?: DeliverableKind;
  mimeType?: string;
  description?: string;
}

/**
 * Call context for {@link DeliverableService.present}.
 *
 * @interface PresentDeliverableContext
 * @category Deliverables
 */
export interface PresentDeliverableContext {
  sessionId: string;
  workspaceRoot?: string;
  owner?: string;
}

/**
 * A path the workspace-change ledger observes.
 *
 * @interface LedgerReference
 * @category Deliverables
 */
export interface LedgerReference {
  id: string;
  path: string;
  absolutePath: string;
}

/**
 * One durable created/changed/deleted transition for a tracked reference.
 *
 * @interface WorkspaceChange
 * @category Deliverables
 */
export interface WorkspaceChange {
  seq: number;
  at: number;
  id: string;
  path: string;
  absolutePath: string;
  change: WorkspaceChangeKind;
  before: WorkspaceSnapshot;
  after: WorkspaceSnapshot;
}

/**
 * Folded ledger state for one tracked reference.
 *
 * @interface LedgerEntry
 * @category Deliverables
 */
export interface LedgerEntry {
  id: string;
  path: string;
  absolutePath: string;
  snapshot: WorkspaceSnapshot;
  status: DeliverableStatus;
  updatedAt: number;
}

/**
 * Replayable ledger projection keyed by reference id.
 *
 * @typedef LedgerState
 * @category Deliverables
 */
export type LedgerState = Record<string, LedgerEntry>;

/**
 * Configuration for the workspace-change ledger.
 *
 * `readSnapshot` and `now` are injectable so projection/replay can be exercised
 * deterministically without touching the real filesystem.
 *
 * @interface WorkspaceChangeLedgerConfig
 * @category Deliverables
 */
export interface WorkspaceChangeLedgerConfig {
  now?: () => number;
  readSnapshot?: (absolutePath: string) => Promise<WorkspaceSnapshot>;
  maxChanges?: number;
}

/**
 * Configuration for {@link DeliverableService}.
 *
 * @interface DeliverableServiceConfig
 * @category Deliverables
 */
export interface DeliverableServiceConfig {
  adapter?: "fs" | "ram";
  root?: string;
  alias?: string;
  watch?: boolean;
  workspaceRoot?: string;
  now?: () => number;
}

/**
 * Optional injected dependencies for {@link DeliverableService}.
 *
 * The service currently needs no collaborators beyond its config; the type is
 * kept so callers can pass `{}` and future dependencies can be added without a
 * signature change.
 *
 * @typedef DeliverableServiceDependencies
 * @category Deliverables
 */
export type DeliverableServiceDependencies = Record<string, never>;
