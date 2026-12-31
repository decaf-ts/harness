import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import { randomUUID } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { resolve } from "node:path";
import {
  Adapter,
  ModelService,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { withHarnessContext } from "../context";
import { SESSION_CHANGE_CHANNEL } from "../events/EventBus";
import type { InteractionService } from "../interaction/InteractionService";
import { nextLiveRevision, type SessionLiveState } from "../session/liveState";
import type { TurnTrackingService } from "../session/turnTracking";
import type { ApprovalBrokerService } from "../tools/ApprovalBrokerService";
import { isolatedEnvironment } from "../tools/childEnvironment";
import { WorkspaceError } from "./errors";
import {
  WorkspaceRecord,
  WorkspaceRegistryState,
  type DeletingSession,
} from "./models";
import {
  defaultWorkspaceTitle,
  fullyQualifiedWorkspacePath,
  isFilesystemRoot,
  isForbiddenWorkspaceRoot,
  isSameOrInside,
  realpathNormalize,
} from "./paths";
import {
  DEFAULT_WORKSPACE_INDEX_CONCURRENCY,
  DEFAULT_WORKSPACE_INDEX_LIMIT,
  type WorkspaceActiveSessionView,
  type WorkspaceActivityScope,
  type WorkspaceActivityView,
  type WorkspaceAdapterKind,
  type WorkspaceArchiveAllValue,
  type WorkspaceArchiveOptions,
  type WorkspaceArchiveValue,
  type WorkspaceBaseline,
  type WorkspaceCreateRequest,
  type WorkspaceCreateValue,
  type WorkspaceFollowFrame,
  type WorkspaceIndexStatus,
  type WorkspaceOrderValue,
  type WorkspacePinValue,
  type WorkspaceRegistryConfig,
  type WorkspaceRegistryDependencies,
  type WorkspaceSessionActivity,
  type WorkspaceUnreadValue,
  type WorkspaceValue,
  type WorkspaceView,
} from "./types";

export const WORKSPACE_REGISTRY_CHANNEL = "workspace/registry";

/**
 * @description Waterfall channel a composition uses to report what still runs
 * for a session
 * @summary Handlers prepend their own {@link WorkspaceSessionActivity} entries
 * to `next(payload)` and return the merged payload. The registry's default
 * payload carries an empty list, so a composition without providers archives
 * freely. A non-empty result refuses an archive without `stopActivity` and
 * keeps an archive-all from writing anything.
 * @constant
 * @category Workspace
 */
export const WORKSPACE_SESSION_ACTIVITY_CHANNEL =
  "workspace/session-activity";

/**
 * @description Parallel channel dispatched after a durable archive written with
 * `stopActivity`, asking each provider to stop its own session work
 * @summary Dispatched after the archive is persisted and is never awaited to
 * settlement. A provider failure is logged and does not undo the archive.
 * @constant
 * @category Workspace
 */
export const WORKSPACE_SESSION_STOP_CHANNEL = "workspace/session-stop";

/**
 * @description Parallel channel admitted after durable archival so providers
 * can register archive follow-up work they own and drain themselves
 * @summary Dispatched once per newly archived session, both for a single
 * archive and for archive-all. A failure is logged; it does not undo the
 * archive.
 * @constant
 * @category Workspace
 */
export const WORKSPACE_SESSION_ARCHIVED_CHANNEL = "workspace/session-archived";

/**
 * @description Parallel channel dispatched before a session leaves the archive
 * set
 * @summary A rejection propagates and retains the archived state; the archive
 * set is only rewritten after every provider admits the unarchive.
 * @constant
 * @category Workspace
 */
export const WORKSPACE_SESSION_UNARCHIVING_CHANNEL =
  "workspace/session-unarchiving";

/**
 * @description Parallel channel dispatched before the events of a conversation
 * the user deletes for good are removed
 * @summary Payload `{ sessionId }`. Owners remove what they keep for the
 * conversation; an owner failure is logged and the delete goes on.
 * @constant
 * @category Workspace
 */
export const WORKSPACE_SESSION_DELETED_CHANNEL = "workspace/session-deleted";

/**
 * @description Payload shared by the workspace session activity channels
 * @property {string} sessionId - the session a provider is asked about.
 * @category Workspace
 */
export interface WorkspaceSessionRequest {
  sessionId: string;
}

/**
 * @description Payload returned through the activity waterfall
 * @summary Providers prepend their entries to `activity` and return the merged
 * payload; the registry merges the result by `kind` and unions `items`.
 * @property {WorkspaceSessionActivity[]} activity - active families reported so
 * far.
 * @category Workspace
 */
export interface WorkspaceActivityPayload extends WorkspaceSessionRequest {
  activity: WorkspaceSessionActivity[];
  /** Cache shared by all sessions read in one workspace operation, when present. */
  readonly scope?: WorkspaceActivityScope;
}

const REGISTRY_STATE_ID = "workspace-registry";

/**
 * @description Default configuration for the workspace registry
 * @summary Bounds indexing with {@link DEFAULT_WORKSPACE_INDEX_CONCURRENCY} and
 * {@link DEFAULT_WORKSPACE_INDEX_LIMIT}; `initialize(...)` accepts overrides in
 * {@link WorkspaceRegistryConfig}.
 * @constant
 * @category Workspace
 */
export const DEFAULT_WORKSPACE_REGISTRY_CONFIG = {
  adapter: "fs" as WorkspaceAdapterKind,
  root: "./harness/.harness/data",
  alias: "harness-workspace-registry",
  watch: false,
  indexConcurrency: DEFAULT_WORKSPACE_INDEX_CONCURRENCY,
  indexLimit: DEFAULT_WORKSPACE_INDEX_LIMIT,
};

function defaultAllowedRoots(): ReadonlyArray<string> {
  return [resolve(process.cwd()), resolve(homedir()), resolve(tmpdir())];
}

interface RegistrySnapshot {
  initialized: boolean;
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  unreadSessionIds: string[];
  deletingSessions: DeletingSession[];
  defaultWorkspaceId?: string;
  activeWorkspaceId?: string;
}

/** Result of one bounded session resolution. */
interface WorkspaceIndexEntry {
  sessionId: string;
  title?: string;
  model?: string;
  updatedAt?: number;
  missing: boolean;
}

/** Progress of one bounded indexing run. */
interface WorkspaceIndexRun {
  total: number;
  indexed: number;
  inFlight: number;
  running: boolean;
}

function isArchiveOptions(value: unknown): value is WorkspaceArchiveOptions {
  return (
    value !== null &&
    typeof value === "object" &&
    Object.prototype.hasOwnProperty.call(value, "stopActivity")
  );
}

function positiveInteger(
  value: unknown,
  fallback: number,
  field: string
): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new WorkspaceError(
      "WORKSPACE_INVALID_INDEX",
      `Workspace registry ${field} must be a positive integer`
    );
  }
  return value;
}

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

function sameIds(left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

/**
 * @description Durable registry of workspaces, their allowed roots, and session
 * activity/archive state
 * @summary Persists workspace records through a model service, enforces the
 * configured allowed-root and forbidden-root path policy, maintains a bounded,
 * concurrency-limited file index, and routes session activity, stop, archive,
 * and unarchive through the registry's waterfall/parallel channels.
 * @class WorkspaceRegistry
 * @category Workspace
 */
@service("harness-workspace-registry")
export class WorkspaceRegistry extends Service {
  private config: WorkspaceRegistryConfig = {};
  private deps: WorkspaceRegistryDependencies = {};
  private adapter?: Adapter<any, any, any, any>;
  private ownsAdapter = false;
  private records?: ModelService<WorkspaceRecord>;
  private state?: ModelService<WorkspaceRegistryState>;
  private snapshot?: RegistrySnapshot;
  private readonly entities = new Map<string, WorkspaceRecord>();
  private initializing?: Promise<void>;
  private mutationTail: Promise<void> = Promise.resolve();
  private allowedRoots?: ReadonlyArray<string>;
  private resolvedAllowedRoots?: string[];
  private readonly indexEntries = new Map<string, WorkspaceIndexEntry>();
  private indexRun?: WorkspaceIndexRun;
  private indexing?: Promise<WorkspaceIndexStatus>;

  constructor() {
    super();
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  async initialize(
    deps: WorkspaceRegistryDependencies = {},
    config: WorkspaceRegistryConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<() => Promise<void>> {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.deps = { ...this.deps, ...deps };
    this.config = { ...this.config, ...config };
    if (config.allowedRoots !== undefined) {
      this.allowedRoots = config.allowedRoots;
      this.resolvedAllowedRoots = undefined;
    }
    this.indexConcurrencyValue();
    this.indexLimitValue();
    this.releasePersistence();
    await this.ensureReady();
    this.ensureIndexStarted();
    log.debug(`Workspace registry ready on adapter "${this.adapterAlias ?? "none"}"`);
    return () => this.dispose();
  }

  /**
   * @description Create or resolve a workspace for a filesystem path
   * @summary The request path is canonicalised with `realpathNormalize` and
   * then checked for containment before anything is persisted: a protected
   * system or secret location is rejected with `WORKSPACE_FORBIDDEN_ROOT` and
   * a path outside every allowed root is rejected with
   * `WORKSPACE_PATH_NOT_ALLOWED`. Allowed roots come from
   * {@link WorkspaceRegistryConfig.allowedRoots}; when that is unset they
   * default to the current working directory, the user home directory, and the
   * OS temporary directory. An already-registered canonical path returns the
   * existing workspace with `created: false`. A request with `taskId` makes the
   * record the folder of a code task: stored with its `taskId`, it never enters
   * the list, order, default or baseline of the person and is never published,
   * and `get`, `requireRoot` and `resolveByPath` still find it.
   * @param {WorkspaceCreateRequest} request - the path and optional title and task.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<WorkspaceCreateValue>} the workspace view and whether it was created.
   * @method create
   * @category Workspace
   */
  async create(
    request: WorkspaceCreateRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceCreateValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.create);
    return this.enqueue(async () => {
      await this.ensureReady();
      const path = request?.path;
      if (typeof path !== "string" || path.length === 0) {
        throw new WorkspaceError(
          "WORKSPACE_INVALID_PATH",
          "A workspace create request requires a path string"
        );
      }
      const canonical = await realpathNormalize(path);
      await this.assertAllowedRoot(canonical);
      let info;
      try {
        info = await stat(canonical);
      } catch {
        throw new WorkspaceError(
          "WORKSPACE_INVALID_PATH",
          `Workspace path cannot be read: "${canonical}"`
        );
      }
      if (!info.isDirectory()) {
        throw new WorkspaceError(
          "WORKSPACE_NOT_DIRECTORY",
          `Cannot create a workspace at "${canonical}": path is not a directory`
        );
      }
      const existing = this.findByPath(canonical);
      if (existing) {
        log.debug(`Resolved existing workspace "${existing.id}"`);
        return { workspace: this.view(existing), created: false };
      }
      let taskId: string | undefined;
      if (request.taskId !== undefined) {
        if (
          typeof request.taskId !== "string" ||
          request.taskId.trim().length === 0 ||
          request.taskId.trim().length > 120
        ) {
          throw new WorkspaceError(
            "WORKSPACE_INVALID_PATH",
            "A workspace taskId must be a non-empty string of at most 120 characters"
          );
        }
        taskId = request.taskId.trim();
      }
      const now = Date.now();
      const record = new WorkspaceRecord({
        id: `workspace-${randomUUID()}`,
        path: canonical,
        title: this.titleOrDefault(
          request.title,
          defaultWorkspaceTitle(canonical)
        ),
        sessionIds: [],
        ...(taskId !== undefined ? { taskId } : {}),
        createdAt: now,
        updatedAt: now,
      });
      const saved = this.normalizeRecord(
        await this.records!.create(record, ...args)
      );
      this.entities.set(saved.id, saved);
      if (saved.taskId !== undefined) {
        // The folder of a task belongs to the task: no list, order, default or
        // baseline of the person sees it, so nothing is stored or published.
        log.info(`Registered the folder of task "${saved.taskId}"`);
        return { workspace: this.view(saved), created: true };
      }
      const snapshot = this.requireSnapshot();
      const next: RegistrySnapshot = {
        ...snapshot,
        initialized: true,
        workspaceIds: [saved.id, ...snapshot.workspaceIds],
      };
      if (next.activeWorkspaceId === undefined) {
        next.activeWorkspaceId = saved.id;
      }
      await this.persistSnapshot(next);
      this.publish({ type: "upsert", workspace: this.view(saved) });
      if (next.activeWorkspaceId !== snapshot.activeWorkspaceId) {
        this.publish({ type: "active", workspaceId: next.activeWorkspaceId });
      }
      log.info(`Created workspace "${saved.id}" at "${saved.path}"`);
      return { workspace: this.view(saved), created: true };
    });
  }

  async list(...args: MaybeContextualArg<any>): Promise<WorkspaceView[]> {
    const { log } = this.logCtx(withHarnessContext(args), this.list);
    await this.ensureReady();
    const snapshot = this.requireSnapshot();
    const items: WorkspaceView[] = [];
    for (const id of snapshot.workspaceIds) {
      const record = this.entities.get(id);
      if (record) items.push(await this.viewWithActivity(record, ...args));
    }
    log.debug(`Listed ${items.length} workspace(s)`);
    return items;
  }

  async get(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceView | undefined> {
    const { log } = this.logCtx(withHarnessContext(args), this.get);
    await this.ensureReady();
    const record = this.entities.get(workspaceId);
    log.debug(
      record
        ? `Resolved workspace "${workspaceId}"`
        : `Workspace "${workspaceId}" was not found`
    );
    return record ? this.viewWithActivity(record, ...args) : undefined;
  }

  async resolveByPath(
    path: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceView | undefined> {
    const { log } = this.logCtx(withHarnessContext(args), this.resolveByPath);
    await this.ensureReady();
    const canonical = await realpathNormalize(path);
    const record = this.findByPath(canonical);
    log.debug(
      record
        ? `Resolved workspace "${record.id}" by path`
        : `No workspace registered for path "${canonical}"`
    );
    return record ? this.view(record) : undefined;
  }

  async rename(
    workspaceId: string,
    title: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.rename);
    return this.enqueue(async () => {
      await this.ensureReady();
      const record = await this.requireWorkspace(workspaceId);
      const nextTitle = this.titleOrThrow(title);
      const conflict = [...this.entities.values()].some(
        (candidate) =>
          candidate.id !== workspaceId && candidate.title === nextTitle
      );
      if (conflict) {
        throw new WorkspaceError(
          "WORKSPACE_NAME_CONFLICT",
          `Workspace name "${nextTitle}" is already in use`
        );
      }
      if (record.title === nextTitle) {
        return { workspace: this.view(record) };
      }
      const updated = await this.updateRecord(
        record,
        { title: nextTitle, updatedAt: Date.now() },
        ...args
      );
      this.publish({ type: "upsert", workspace: this.view(updated) });
      log.info(`Renamed workspace "${workspaceId}" to "${nextTitle}"`);
      return { workspace: this.view(updated) };
    });
  }

  /**
   * @description Remove one workspace registration
   * @summary The folder record of a code task (one with `taskId`) is removed
   * from its table and nothing is stored or published, since it is in no list;
   * any other record leaves the order and the active or default choice.
   * @param {string} workspaceId - the registered workspace id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} whether a record was removed.
   * @method
   * @category Workspace
   */
  async delete(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = this.logCtx(withHarnessContext(args), this.delete);
    return this.enqueue(async () => {
      await this.ensureReady();
      const record = this.entities.get(workspaceId);
      if (!record) return false;
      await this.records!.delete(workspaceId, ...args);
      this.entities.delete(workspaceId);
      if (record.taskId !== undefined) {
        // A task folder is in no list and in no baseline: nothing to store or publish.
        log.info(`Deleted the folder record of task "${record.taskId}"`);
        return true;
      }
      const snapshot = this.requireSnapshot();
      const workspaceIds = snapshot.workspaceIds.filter(
        (id) => id !== workspaceId
      );
      const next: RegistrySnapshot = { ...snapshot, workspaceIds };
      if (next.activeWorkspaceId === workspaceId) {
        next.activeWorkspaceId = workspaceIds[0];
      }
      if (next.defaultWorkspaceId === workspaceId) {
        next.defaultWorkspaceId = undefined;
      }
      await this.persistSnapshot(next);
      this.publish({ type: "remove", workspaceId });
      if (next.activeWorkspaceId !== snapshot.activeWorkspaceId) {
        this.publish({ type: "active", workspaceId: next.activeWorkspaceId });
      }
      log.info(`Deleted workspace registration "${workspaceId}"`);
      return true;
    });
  }

  async insertBefore(
    workspaceId: string,
    beforeWorkspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceOrderValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.insertBefore);
    return this.enqueue(async () => {
      await this.ensureReady();
      const snapshot = this.requireSnapshot();
      if (!snapshot.workspaceIds.includes(workspaceId)) {
        throw new WorkspaceError(
          "WORKSPACE_ORDER_INVALID",
          `Cannot reorder unknown workspace "${workspaceId}"`
        );
      }
      if (
        beforeWorkspaceId !== undefined &&
        !snapshot.workspaceIds.includes(beforeWorkspaceId)
      ) {
        throw new WorkspaceError(
          "WORKSPACE_ORDER_INVALID",
          `Cannot reorder before unknown workspace "${beforeWorkspaceId}"`
        );
      }
      if (beforeWorkspaceId === workspaceId) {
        return { workspaceIds: [...snapshot.workspaceIds] };
      }
      const without = snapshot.workspaceIds.filter((id) => id !== workspaceId);
      const at =
        beforeWorkspaceId === undefined
          ? without.length
          : without.indexOf(beforeWorkspaceId);
      const workspaceIds = [
        ...without.slice(0, at),
        workspaceId,
        ...without.slice(at),
      ];
      if (sameIds(workspaceIds, snapshot.workspaceIds)) {
        return { workspaceIds };
      }
      await this.persistSnapshot({ ...snapshot, workspaceIds });
      this.publish({ type: "order", workspaceIds });
      log.debug(`Reordered workspace "${workspaceId}"`);
      return { workspaceIds };
    });
  }

  async select(
    workspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceValue | undefined> {
    const { log } = this.logCtx(withHarnessContext(args), this.select);
    return this.enqueue(async () => {
      await this.ensureReady();
      const snapshot = this.requireSnapshot();
      const target = workspaceId ?? snapshot.workspaceIds[0];
      if (target === undefined) return undefined;
      const record = await this.requireWorkspace(target);
      if (snapshot.activeWorkspaceId !== target) {
        await this.persistSnapshot({ ...snapshot, activeWorkspaceId: target });
        this.publish({ type: "active", workspaceId: target });
      }
      log.info(`Selected workspace "${target}"`);
      return { workspace: this.view(record) };
    });
  }

  async attachSession(
    workspaceId: string,
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.attachSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const record = await this.requireWorkspace(workspaceId);
      const session = this.sessionIdOrThrow(sessionId);
      if (record.sessionIds.includes(session)) {
        return { workspace: this.view(record) };
      }
      await this.assertSessionKnown(session);
      const updated = await this.updateRecord(
        record,
        {
          sessionIds: [session, ...record.sessionIds],
          updatedAt: Date.now(),
        },
        ...args
      );
      this.publish({ type: "upsert", workspace: this.view(updated) });
      log.debug(`Attached session "${session}" to workspace "${workspaceId}"`);
      return { workspace: this.view(updated) };
    });
  }

  async detachSession(
    workspaceId: string,
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.detachSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const record = await this.requireWorkspace(workspaceId);
      const session = this.sessionIdOrThrow(sessionId);
      if (!record.sessionIds.includes(session)) {
        return { workspace: this.view(record) };
      }
      const updated = await this.updateRecord(
        record,
        {
          sessionIds: record.sessionIds.filter((id) => id !== session),
          updatedAt: Date.now(),
        },
        ...args
      );
      this.publish({ type: "upsert", workspace: this.view(updated) });
      log.debug(`Detached session "${session}" from workspace "${workspaceId}"`);
      return { workspace: this.view(updated) };
    });
  }

  async insertSessionBefore(
    workspaceId: string,
    sessionId: string,
    beforeSessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceValue> {
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.insertSessionBefore
    );
    return this.enqueue(async () => {
      await this.ensureReady();
      const record = await this.requireWorkspace(workspaceId);
      const session = this.sessionIdOrThrow(sessionId);
      if (!record.sessionIds.includes(session)) {
        throw new WorkspaceError(
          "WORKSPACE_MOVE_INVALID",
          `Session "${session}" is not accounted to workspace "${workspaceId}"`
        );
      }
      if (
        beforeSessionId !== undefined &&
        !record.sessionIds.includes(beforeSessionId)
      ) {
        throw new WorkspaceError(
          "WORKSPACE_MOVE_INVALID",
          `Session anchor "${beforeSessionId}" is not accounted to workspace "${workspaceId}"`
        );
      }
      if (beforeSessionId === session) {
        return { workspace: this.view(record) };
      }
      const without = record.sessionIds.filter((id) => id !== session);
      const at =
        beforeSessionId === undefined
          ? without.length
          : without.indexOf(beforeSessionId);
      const sessionIds = [
        ...without.slice(0, at),
        session,
        ...without.slice(at),
      ];
      if (sameIds(sessionIds, record.sessionIds)) {
        return { workspace: this.view(record) };
      }
      const updated = await this.updateRecord(
        record,
        { sessionIds, updatedAt: Date.now() },
        ...args
      );
      this.publish({ type: "upsert", workspace: this.view(updated) });
      log.debug(
        `Reordered session "${session}" in workspace "${workspaceId}"`
      );
      return { workspace: this.view(updated) };
    });
  }

  /**
   * @description Archive one session in the registry
   * @summary The session must be known (`WORKSPACE_SESSION_UNKNOWN`, 404).
   * Without {@link WorkspaceArchiveOptions.stopActivity}, every composed
   * `workspace/session-activity` provider (plus the built-in `turn` family) is
   * asked what still runs; a non-empty answer throws `WORKSPACE_SESSION_ACTIVE`
   * (409) and writes nothing. The archive is persisted before any stop is
   * requested: `stopActivity` cancels the session's turns, dispatches
   * `workspace/session-stop`, and logs (without undoing the archive) any stop
   * failure; an already-archived session is asked again the same way (it
   * returns `409` when active without `stopActivity`, or stops and returns the
   * current archive set when `stopActivity` is true). Otherwise an
   * already-archived session is a no-op that returns the current archive set.
   * With {@link WorkspaceArchiveOptions.unlessPinned} a pinned session is left as
   * it is and the current archive set is returned.
   * Archive follow-up is then admitted on `workspace/session-archived`.
   * @param {string} sessionId - the session to archive.
   * @param {WorkspaceArchiveOptions | MaybeContextualArg} [optionsOrArg] -
   * archive choices; when omitted, a contextual argument may take its place.
   * @param {...MaybeContextualArg} rest - trailing contextual arguments.
   * @return {Promise<WorkspaceArchiveValue>} the current registry archive set.
   * @method
   * @category Workspace
   */
  async archiveSession(
    sessionId: string,
    optionsOrArg?: WorkspaceArchiveOptions | MaybeContextualArg<any>,
    ...rest: MaybeContextualArg<any>[]
  ): Promise<WorkspaceArchiveValue> {
    const options = isArchiveOptions(optionsOrArg) ? optionsOrArg : {};
    const args = isArchiveOptions(optionsOrArg)
      ? rest
      : [optionsOrArg, ...rest].filter(
          (value): value is MaybeContextualArg<any> => value !== undefined
        );
    const { log } = this.logCtx(withHarnessContext(args), this.archiveSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (options.unlessPinned && snapshot.pinnedSessionIds.includes(session)) {
        return { archivedSessionIds: [...snapshot.archivedSessionIds] };
      }
      if (snapshot.archivedSessionIds.includes(session)) {
        if (options.stopActivity === true) {
          await this.stopSessionActivity(session, ...args);
        } else {
          const activity = await this.collectActivity(session, undefined, ...args);
          if (activity.length > 0) {
            throw new WorkspaceError(
              "WORKSPACE_SESSION_ACTIVE",
              `Cannot archive session "${session}": the session is active (${activity
                .map((entry) => entry.kind)
                .join(", ")})`,
              { activity }
            );
          }
        }
        return { archivedSessionIds: [...snapshot.archivedSessionIds] };
      }
      await this.assertSessionKnown(session);
      if (options.stopActivity !== true) {
        const activity = await this.collectActivity(session, undefined, ...args);
        if (activity.length > 0) {
          throw new WorkspaceError(
            "WORKSPACE_SESSION_ACTIVE",
            `Cannot archive session "${session}": the session is active (${activity
              .map((entry) => entry.kind)
              .join(", ")})`,
            { activity }
          );
        }
      }
      const archivedSessionIds = [...snapshot.archivedSessionIds, session];
      const pinnedSessionIds = snapshot.pinnedSessionIds.filter(
        (id) => id !== session
      );
      const unreadSessionIds = snapshot.unreadSessionIds.filter(
        (id) => id !== session
      );
      await this.persistSnapshot({
        ...snapshot,
        archivedSessionIds,
        pinnedSessionIds,
        unreadSessionIds,
      });
      this.publish({ type: "archived", archivedSessionIds });
      void this.deps.bus
        ?.dispatch(SESSION_CHANGE_CHANNEL, { type: "removed", sessionId: session })
        .catch(() => undefined);
      if (pinnedSessionIds.length !== snapshot.pinnedSessionIds.length) {
        this.publish({ type: "pinned", pinnedSessionIds, sessionId: session });
      }
      if (unreadSessionIds.length !== snapshot.unreadSessionIds.length) {
        this.publish({ type: "unread", unreadSessionIds, sessionId: session });
      }
      if (options.stopActivity === true) {
        await this.stopSessionActivity(session, ...args);
      }
      await this.admitArchiveFollowUp(session, ...args);
      log.debug(`Archived session "${session}"`);
      return { archivedSessionIds: [...archivedSessionIds] };
    });
  }

  /**
   * @description Archive a session only when nobody uses it, for a rule that runs by itself
   * @summary A pinned one stays, and one with a turn, a question, an approval, a job, a subagent or a schedule.
   * Nothing is stopped for it. With {@link before}, the row and the events are asked again: a conversation
   * restored or written to since the rule read them is left as it is.
   * @param {string} sessionId - the session.
   * @param {number} [before] - the moment the rule counts the old conversations from, in milliseconds.
   * @param {...MaybeContextualArg} args - trailing contextual arguments.
   * @return {Promise<boolean>} whether it was archived now.
   * @method
   * @category Workspace
   */
  async archiveUnusedSession(
    sessionId: string,
    before?: number,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (await this.isSessionArchived(sessionId, ...args)) return false;
    if (before !== undefined) {
      const idle = await this.deps.sessions?.isIdleBefore?.(sessionId, before, ...args);
      if (idle === false) return false;
    }
    const { running, waiting } = await this.liveState(sessionId, ...args);
    if (running || waiting) return false;
    try {
      const { archivedSessionIds } = await this.archiveSession(
        sessionId,
        { stopActivity: false, unlessPinned: true },
        ...args
      );
      return archivedSessionIds.includes(sessionId);
    } catch (error: unknown) {
      if (error instanceof WorkspaceError && error.reason === "WORKSPACE_SESSION_ACTIVE") return false;
      throw error;
    }
  }

  /**
   * @description Archive every unarchived session a workspace accounts
   * @summary One durable write archives all candidates and drops their pins and unread marks;
   * the workspace and its accounting slots stay unchanged so each session can
   * be restored individually. Each candidate is asked once through the
   * `workspace/session-activity` providers; when any is active the call throws
   * `WORKSPACE_SESSION_ACTIVE` and writes nothing. Archive follow-up is
   * admitted for every newly archived session.
   * @param {string} workspaceId - the workspace whose sessions to archive.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<WorkspaceArchiveAllValue | undefined>} the archived ids, or
   * `undefined` when the workspace is unknown.
   * @method
   * @category Workspace
   */
  async archiveAllSessions(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceArchiveAllValue | undefined> {
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.archiveAllSessions
    );
    return this.enqueue(async () => {
      await this.ensureReady();
      const record = this.entities.get(workspaceId);
      if (!record) return undefined;
      const snapshot = this.requireSnapshot();
      const archivedSet = new Set(snapshot.archivedSessionIds);
      const candidates = record.sessionIds.filter((id) => !archivedSet.has(id));
      if (candidates.length === 0) {
        return {
          workspaceId,
          archivedSessionIds: [...snapshot.archivedSessionIds],
          archived: [],
        };
      }
      const active: Array<{
        sessionId: string;
        activity: WorkspaceSessionActivity[];
      }> = [];
      const scope: WorkspaceActivityScope = { cache: new Map() };
      for (const sessionId of candidates) {
        const activity = await this.collectActivity(sessionId, scope, ...args);
        if (activity.length > 0) active.push({ sessionId, activity });
      }
      if (active.length > 0) {
        throw new WorkspaceError(
          "WORKSPACE_SESSION_ACTIVE",
          `Cannot archive the sessions of workspace "${workspaceId}": ${active.length} session(s) are active (${active
            .map((entry) => entry.sessionId)
            .join(", ")})`
        );
      }
      const archivedSessionIds = [...snapshot.archivedSessionIds, ...candidates];
      const added = new Set(candidates);
      const pinnedRemoved = snapshot.pinnedSessionIds.filter((id) => added.has(id));
      const pinnedSessionIds = snapshot.pinnedSessionIds.filter(
        (id) => !added.has(id)
      );
      const unreadRemoved = snapshot.unreadSessionIds.filter((id) => added.has(id));
      const unreadSessionIds = snapshot.unreadSessionIds.filter(
        (id) => !added.has(id)
      );
      await this.persistSnapshot({
        ...snapshot,
        archivedSessionIds,
        pinnedSessionIds,
        unreadSessionIds,
      });
      this.publish({ type: "archived", archivedSessionIds });
      for (const sessionId of candidates) {
        void this.deps.bus
          ?.dispatch(SESSION_CHANGE_CHANNEL, { type: "removed", sessionId })
          .catch(() => undefined);
      }
      for (const sessionId of pinnedRemoved) {
        this.publish({ type: "pinned", pinnedSessionIds, sessionId });
      }
      for (const sessionId of unreadRemoved) {
        this.publish({ type: "unread", unreadSessionIds, sessionId });
      }
      for (const sessionId of candidates) {
        await this.admitArchiveFollowUp(sessionId, ...args);
      }
      log.debug(
        `Archived ${candidates.length} session(s) of workspace "${workspaceId}"`
      );
      return {
        workspaceId,
        archivedSessionIds: [...archivedSessionIds],
        archived: [...candidates],
      };
    });
  }

  async unarchiveSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceArchiveValue> {
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.unarchiveSession
    );
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (!snapshot.archivedSessionIds.includes(session)) {
        return { archivedSessionIds: [...snapshot.archivedSessionIds] };
      }
      if (snapshot.deletingSessions.some((row) => row.sessionId === session)) {
        throw new WorkspaceError(
          "WORKSPACE_SESSION_ARCHIVED",
          `Cannot unarchive session "${session}": it is being deleted; delete it again to finish`
        );
      }
      await this.dispatchUnarchiving(session, ...args);
      const archivedSessionIds = snapshot.archivedSessionIds.filter(
        (id) => id !== session
      );
      await this.persistSnapshot({ ...snapshot, archivedSessionIds });
      this.publish({ type: "archived", archivedSessionIds });
      let restoredInRow = false;
      try {
        if (typeof this.deps.sessions?.updateSessionStatus === "function") {
          const row = await this.deps.sessions.getSession(session, ...args);
          if (row?.status === "archived") {
            await this.deps.sessions.updateSessionStatus(
              session,
              "active",
              ...args
            );
            restoredInRow = true;
          } else {
            // Restored is used: an old one would be archived again by the next check.
            await this.deps.sessions.touchSession?.(session, ...args);
          }
        }
      } catch (error: unknown) {
        const { log: unarchiveLog } = this.logCtx(
          withHarnessContext(args),
          this.unarchiveSession
        );
        unarchiveLog.warn(
          `Session "${session}" unarchived, but its row status could not be restored`,
          error
        );
      }
      if (!restoredInRow) {
        void this.deps.bus
          ?.dispatch(SESSION_CHANGE_CHANNEL, { type: "restored", sessionId: session })
          .catch(() => undefined);
      }
      log.debug(`Unarchived session "${session}"`);
      return { archivedSessionIds: [...archivedSessionIds] };
    });
  }

  async pinSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspacePinValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.pinSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (snapshot.pinnedSessionIds.includes(session)) {
        return { pinnedSessionIds: [...snapshot.pinnedSessionIds] };
      }
      if (snapshot.archivedSessionIds.includes(session)) {
        throw new WorkspaceError(
          "WORKSPACE_SESSION_ARCHIVED",
          `Cannot pin session "${session}": the session is archived`
        );
      }
      await this.assertSessionKnown(session);
      const pinnedSessionIds = [session, ...snapshot.pinnedSessionIds];
      await this.persistSnapshot({ ...snapshot, pinnedSessionIds });
      this.publish({ type: "pinned", pinnedSessionIds, sessionId: session });
      log.debug(`Pinned session "${session}"`);
      return { pinnedSessionIds: [...pinnedSessionIds] };
    });
  }

  async unpinSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspacePinValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.unpinSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (!snapshot.pinnedSessionIds.includes(session)) {
        return { pinnedSessionIds: [...snapshot.pinnedSessionIds] };
      }
      const pinnedSessionIds = snapshot.pinnedSessionIds.filter(
        (id) => id !== session
      );
      await this.persistSnapshot({ ...snapshot, pinnedSessionIds });
      this.publish({ type: "pinned", pinnedSessionIds, sessionId: session });
      log.debug(`Unpinned session "${session}"`);
      return { pinnedSessionIds: [...pinnedSessionIds] };
    });
  }

  /**
   * @description Mark a session as unread
   * @summary The mark is kept in the registry row; an already unread session is a no-op. An
   * unknown session is `WORKSPACE_SESSION_UNKNOWN` (404), an archived one
   * `WORKSPACE_SESSION_ARCHIVED` (409).
   * @param {string} sessionId - the session to mark.
   * @param {...MaybeContextualArg} args - trailing contextual arguments.
   * @return {Promise<WorkspaceUnreadValue>} the current unread set.
   * @method
   * @category Workspace
   */
  async markUnread(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceUnreadValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.markUnread);
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (snapshot.archivedSessionIds.includes(session)) {
        throw new WorkspaceError(
          "WORKSPACE_SESSION_ARCHIVED",
          `Cannot mark session "${session}" as unread: the session is archived`
        );
      }
      await this.assertSessionKnown(session);
      if (snapshot.unreadSessionIds.includes(session)) {
        return { unreadSessionIds: [...snapshot.unreadSessionIds] };
      }
      const unreadSessionIds = [session, ...snapshot.unreadSessionIds];
      await this.persistSnapshot({ ...snapshot, unreadSessionIds });
      this.publish({ type: "unread", unreadSessionIds, sessionId: session });
      log.debug(`Marked session "${session}" as unread`);
      return { unreadSessionIds: [...unreadSessionIds] };
    });
  }

  /**
   * @description Mark a session as read
   * @summary Removes the unread mark; a session not marked unread is a no-op. An unknown
   * session is `WORKSPACE_SESSION_UNKNOWN` (404), an archived one
   * `WORKSPACE_SESSION_ARCHIVED` (409).
   * @param {string} sessionId - the session to clear.
   * @param {...MaybeContextualArg} args - trailing contextual arguments.
   * @return {Promise<WorkspaceUnreadValue>} the current unread set.
   * @method
   * @category Workspace
   */
  async markRead(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceUnreadValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.markRead);
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (snapshot.archivedSessionIds.includes(session)) {
        throw new WorkspaceError(
          "WORKSPACE_SESSION_ARCHIVED",
          `Cannot mark session "${session}" as read: the session is archived`
        );
      }
      await this.assertSessionKnown(session);
      if (!snapshot.unreadSessionIds.includes(session)) {
        return { unreadSessionIds: [...snapshot.unreadSessionIds] };
      }
      const unreadSessionIds = snapshot.unreadSessionIds.filter(
        (id) => id !== session
      );
      await this.persistSnapshot({ ...snapshot, unreadSessionIds });
      this.publish({ type: "unread", unreadSessionIds, sessionId: session });
      log.debug(`Marked session "${session}" as read`);
      return { unreadSessionIds: [...unreadSessionIds] };
    });
  }

  async status(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<"ok" | "missing-dir"> {
    const { log } = this.logCtx(withHarnessContext(args), this.status);
    const record = await this.requireWorkspace(workspaceId);
    try {
      const info = await stat(record.path);
      const state = info.isDirectory() ? "ok" : "missing-dir";
      log.debug(`Workspace "${workspaceId}" status is "${state}"`);
      return state;
    } catch {
      log.debug(`Workspace "${workspaceId}" directory is missing`);
      return "missing-dir";
    }
  }

  /**
   * @description Read the current git branch of one workspace
   * @summary Resolves the workspace root through the registry's canonical
   * containment rules and reads the checked-out branch with the lazily
   * imported `GitService`. Returns `{ branch: null }` when the path is not a
   * git repository, the directory cannot be resolved, or git fails; returns
   * `undefined` when the workspace id is unknown.
   * @param {string} workspaceId - the registered workspace id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @return {Promise<{ branch: string | null } | undefined>} the branch read,
   * or `undefined` when the workspace is unknown.
   * @method
   * @category Workspace
   */
  async branch(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ branch: string | null } | undefined> {
    const { log } = this.logCtx(withHarnessContext(args), this.branch);
    await this.ensureReady();
    const record = this.entities.get(workspaceId);
    if (!record) return undefined;
    let root: string;
    try {
      root = await this.requireRoot(workspaceId);
    } catch {
      log.debug(`Workspace "${workspaceId}" root is unavailable for a branch read`);
      return { branch: null };
    }
    try {
      // Variable specifier keeps the node-only git module out of browser bundles.
      const specifier: string = "@decaf-ts/integrations/devops/git";
      const module = (await import(specifier)) as Record<string, unknown>;
      const Constructor = module.GitService;
      if (typeof Constructor !== "function") return { branch: null };
      const git = new (Constructor as new (config: {
        cwd: string;
        env?: Record<string, string>;
      }) => {
        isRepository(): Promise<boolean>;
        currentBranch(): Promise<string>;
      })({ cwd: root, env: isolatedEnvironment() as Record<string, string> });
      if (!(await git.isRepository())) return { branch: null };
      const branch = await git.currentBranch();
      return { branch: typeof branch === "string" && branch.length > 0 ? branch : null };
    } catch {
      log.debug(`Workspace "${workspaceId}" branch could not be read`);
      return { branch: null };
    }
  }

  /**
   * @description Whether one session is in the registry archive set
   * @summary Reads only the durable registry snapshot; it never lists workspaces,
   * sessions or their schedules.
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @return {Promise<boolean>} `true` when the session is archived.
   * @method
   * @category Workspace
   */
  async isSessionArchived(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = this.logCtx(withHarnessContext(args), this.isSessionArchived);
    await this.ensureReady();
    const archived = this.requireSnapshot().archivedSessionIds.includes(sessionId);
    log.debug(`Session "${sessionId}" archived=${archived}`);
    return archived;
  }

  /**
   * @description Ids of every session in the registry archive set
   * @summary Reads only the durable registry snapshot, as {@link isSessionArchived}.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @return {Promise<string[]>} the ids.
   * @method
   * @category Workspace
   */
  async archivedSessions(...args: MaybeContextualArg<any>): Promise<string[]> {
    const { log } = this.logCtx(withHarnessContext(args), this.archivedSessions);
    await this.ensureReady();
    const ids = [...this.requireSnapshot().archivedSessionIds];
    log.debug(`${ids.length} archived session(s)`);
    return ids;
  }

  /**
   * @description Ids of the pinned sessions, the last pinned first
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @return {Promise<string[]>} the ids.
   * @method
   * @category Workspace
   */
  async pinnedSessions(...args: MaybeContextualArg<any>): Promise<string[]> {
    const { log } = this.logCtx(withHarnessContext(args), this.pinnedSessions);
    await this.ensureReady();
    const ids = [...this.requireSnapshot().pinnedSessionIds];
    log.debug(`${ids.length} pinned session(s)`);
    return ids;
  }

  /**
   * @description Ids of the sessions the registry accounts to one workspace
   * @param {string} workspaceId - the workspace.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @return {Promise<string[]>} the ids; none for an unknown workspace.
   * @method
   * @category Workspace
   */
  async sessionsOf(workspaceId: string, ...args: MaybeContextualArg<any>): Promise<string[]> {
    const { log } = this.logCtx(withHarnessContext(args), this.sessionsOf);
    await this.ensureReady();
    const ids = [...(this.entities.get(workspaceId)?.sessionIds ?? [])];
    log.debug(`${ids.length} session(s) of workspace "${workspaceId}"`);
    return ids;
  }

  /**
   * @description Title of every registered workspace, by its id
   * @summary Reads no activity and no session, unlike {@link list}.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @return {Promise<Map<string, string>>} the titles.
   * @method
   * @category Workspace
   */
  async titles(...args: MaybeContextualArg<any>): Promise<Map<string, string>> {
    const { log } = this.logCtx(withHarnessContext(args), this.titles);
    await this.ensureReady();
    const titles = new Map([...this.entities.values()].map(({ id, title }) => [id, title]));
    log.debug(`${titles.size} workspace title(s)`);
    return titles;
  }

  async baseline(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceBaseline> {
    const { log } = this.logCtx(withHarnessContext(args), this.baseline);
    const items = await this.list(...args);
    const snapshot = this.requireSnapshot();
    const active =
      snapshot.activeWorkspaceId !== undefined &&
      this.entities.has(snapshot.activeWorkspaceId)
        ? snapshot.activeWorkspaceId
        : undefined;
    log.debug(
      `Built workspace baseline with ${items.length} workspace(s)`
    );
    return {
      items,
      workspaceIds: [...snapshot.workspaceIds],
      archivedSessionIds: [...snapshot.archivedSessionIds],
      pinnedSessionIds: [...snapshot.pinnedSessionIds],
      unreadSessionIds: [...snapshot.unreadSessionIds],
      ...(active === undefined ? {} : { activeWorkspaceId: active }),
    };
  }

  /**
   * @description Conversations a delete still has to finish
   * @summary Written by {@link recordDeletion} and cleared by {@link forgetSession}.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<DeletingSession[]>} each conversation with its parent.
   * @method
   * @category Workspace
   */
  async deletingSessions(
    ...args: MaybeContextualArg<any>
  ): Promise<DeletingSession[]> {
    const { log } = this.logCtx(withHarnessContext(args), this.deletingSessions);
    await this.ensureReady();
    const deleting = [...this.requireSnapshot().deletingSessions];
    log.debug(`${deleting.length} session(s) being deleted`);
    return deleting;
  }

  /**
   * @description Record the conversations of one delete before anything is removed
   * @summary One write names them and leaves every one of them archived, with no pin or
   * unread mark; none can be unarchived from then on. They stay named until {@link forgetSession}.
   * @param {readonly DeletingSession[]} sessions - each conversation with its parent.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<void>}
   * @method
   * @category Workspace
   */
  async recordDeletion(
    sessions: readonly DeletingSession[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = this.logCtx(withHarnessContext(args), this.recordDeletion);
    return this.enqueue(async () => {
      await this.ensureReady();
      const snapshot = this.requireSnapshot();
      const ids = new Set(sessions.map((row) => row.sessionId));
      await this.persistSnapshot({
        ...snapshot,
        archivedSessionIds: [
          ...new Set([...snapshot.archivedSessionIds, ...ids]),
        ],
        pinnedSessionIds: snapshot.pinnedSessionIds.filter((id) => !ids.has(id)),
        unreadSessionIds: snapshot.unreadSessionIds.filter((id) => !ids.has(id)),
        deletingSessions: [
          ...snapshot.deletingSessions.filter((row) => !ids.has(row.sessionId)),
          ...sessions,
        ],
      });
      log.debug(`Recorded the deletion of ${ids.size} session(s)`);
    });
  }

  /**
   * @description Remove every registry trace of a deleted session
   * @summary Removes the session, and the descendants deleted with it, from every
   * workspace membership; then one write takes them out of the archived, pinned and
   * unread sets and out of the record of {@link recordDeletion}. The memberships go
   * first, so a stop between the two leaves the record and a retry finishes.
   * @param {string} sessionId - the session to forget.
   * @param {readonly string[]} descendants - the sessions deleted with it.
   * @param {...MaybeContextualArg} args - trailing contextual arguments.
   * @return {Promise<void>}
   * @method
   * @category Workspace
   */
  async forgetSession(
    sessionId: string,
    descendants: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = this.logCtx(withHarnessContext(args), this.forgetSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const gone = new Set([this.sessionIdOrThrow(sessionId), ...descendants]);
      const without = (ids: string[]): string[] =>
        ids.filter((id) => !gone.has(id));
      for (const record of [...this.entities.values()]) {
        const sessionIds = without(record.sessionIds);
        if (sessionIds.length === record.sessionIds.length) continue;
        const workspace = await this.updateRecord(
          record,
          { sessionIds, updatedAt: Date.now() },
          ...args
        );
        this.publish({ type: "upsert", workspace: this.view(workspace) });
      }
      const snapshot = this.requireSnapshot();
      const archivedSessionIds = without(snapshot.archivedSessionIds);
      const pinnedSessionIds = without(snapshot.pinnedSessionIds);
      const unreadSessionIds = without(snapshot.unreadSessionIds);
      await this.persistSnapshot({
        ...snapshot,
        archivedSessionIds,
        pinnedSessionIds,
        unreadSessionIds,
        deletingSessions: snapshot.deletingSessions.filter(
          (row) => !gone.has(row.sessionId)
        ),
      });
      if (archivedSessionIds.length !== snapshot.archivedSessionIds.length) {
        this.publish({ type: "archived", archivedSessionIds });
      }
      if (pinnedSessionIds.length !== snapshot.pinnedSessionIds.length) {
        this.publish({ type: "pinned", pinnedSessionIds });
      }
      if (unreadSessionIds.length !== snapshot.unreadSessionIds.length) {
        this.publish({ type: "unread", unreadSessionIds });
      }
      log.debug(`Forgot ${gone.size} deleted session(s)`);
    });
  }

  /**
   * @description Read the activity descriptor of one workspace
   * @summary Returns the active sessions accounted to the workspace, the
   * subset of the registry archive set the workspace accounts, and the current
   * bounded-index status. Returns `undefined` when the workspace is unknown.
   * @param {string} workspaceId - the workspace to describe.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<WorkspaceActivityView | undefined>} the descriptor, or
   * `undefined` when the workspace is unknown or no session store is configured.
   * @method
   * @category Workspace
   */
  async activity(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceActivityView | undefined> {
    await this.ensureReady();
    const record = this.entities.get(workspaceId);
    if (!record) return undefined;
    return this.activityFor(record, ...args);
  }

  /**
   * @description Run one bounded indexing pass over every workspace session
   * @summary Resolves each distinct session id through the session store,
   * indexed by the most recently created workspace order, capped at
   * `indexLimit` and executed with at most `indexConcurrency` resolutions in
   * flight. A repeated call while a run is active returns that run's status.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<WorkspaceIndexStatus>} the completed status.
   * @method
   * @category Workspace
   */
  async indexSessions(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceIndexStatus> {
    await this.ensureReady();
    return this.startIndex(undefined, ...args);
  }

  /**
   * @description Run one bounded indexing pass over one workspace's sessions
   * @param {string} workspaceId - the workspace whose sessions to index.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<WorkspaceIndexStatus>} the completed status.
   * @method
   * @category Workspace
   */
  async indexWorkspace(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceIndexStatus> {
    const record = await this.requireWorkspace(workspaceId);
    return this.startIndex(record.sessionIds, ...args);
  }

  /**
   * @description Read the current bounded-index status
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<WorkspaceIndexStatus>} the live counts.
   * @method
   * @category Workspace
   */
  async indexStatus(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceIndexStatus> {
    const { log } = this.logCtx(withHarnessContext(args), this.indexStatus);
    await this.ensureReady();
    const status = this.computeIndexStatus();
    log.debug(
      `Workspace index ${status.indexed}/${status.indexLimit} (${status.inFlight} in flight)`
    );
    return status;
  }

  /**
   * @description Look up one registered workspace record
   * @param {string} workspaceId - the registered workspace id.
   * @returns {Promise<WorkspaceRecord>} the stored workspace record.
   * @throws {WorkspaceError} `WORKSPACE_NOT_FOUND` when the id is missing or
   * does not match a registered workspace.
   * @method requireWorkspace
   * @category Workspace
   */
  async requireWorkspace(workspaceId: string): Promise<WorkspaceRecord> {
    await this.ensureReady();
    if (typeof workspaceId !== "string" || workspaceId.length === 0) {
      throw new WorkspaceError(
        "WORKSPACE_NOT_FOUND",
        "A workspace id is required"
      );
    }
    const record = this.entities.get(workspaceId);
    if (!record) {
      throw new WorkspaceError(
        "WORKSPACE_NOT_FOUND",
        `Workspace "${workspaceId}" was not found`
      );
    }
    return record;
  }

  /**
   * @description Resolve the canonical root directory of a workspace
   * @summary Re-resolves the stored path with `realpath` and re-applies the
   * same containment checks used by {@link WorkspaceRegistry.create}, so a
   * directory that was moved, replaced, or turned into a symlink after
   * registration cannot be used to escape the allowed roots. Throws
   * `WORKSPACE_NOT_FOUND` when the directory cannot be resolved, and
   * `WORKSPACE_FORBIDDEN_ROOT` / `WORKSPACE_PATH_NOT_ALLOWED` when the
   * canonical target is now protected or outside the allowed roots.
   * @param {string} workspaceId - the registered workspace id.
   * @return {Promise<string>} the canonical absolute workspace root.
   * @method requireRoot
   * @category Workspace
   */
  async requireRoot(workspaceId: string): Promise<string> {
    const record = await this.requireWorkspace(workspaceId);
    let canonical: string;
    try {
      canonical = await realpath(record.path);
    } catch {
      throw new WorkspaceError(
        "WORKSPACE_NOT_FOUND",
        `Workspace "${workspaceId}" directory cannot be resolved`
      );
    }
    await this.assertAllowedRoot(canonical);
    return canonical;
  }

  /**
   * @description Enforce the registry's allowed/forbidden-root policy
   * @summary Applies the same protected-location and allowed-root checks used
   * when creating or resolving a workspace, so callers such as the directory
   * picker can validate canonical paths before touching the filesystem.
   * @param {string} canonical - canonical absolute path to validate.
   * @returns {Promise<void>} resolves when the path is permitted.
   * @throws {WorkspaceError} `WORKSPACE_FORBIDDEN_ROOT` for protected system or
   * secret locations, or `WORKSPACE_PATH_NOT_ALLOWED` outside the allowed roots.
   * @method assertAllowedPath
   * @category Workspace
   */
  async assertAllowedPath(canonical: string): Promise<void> {
    await this.assertAllowedRoot(canonical);
  }

  /**
   * @description List the canonical allowed workspace root paths
   * @summary Resolves and caches the configured `allowedRoots`, falling back to
   * the current working directory, home directory, and temp directory when
   * unset; filesystem roots and duplicates are filtered out.
   * @returns {Promise<string[]>} a copy of the canonical allowed root paths.
   * @method allowedRootPaths
   * @category Workspace
   */
  async allowedRootPaths(): Promise<string[]> {
    return [...(await this.resolvedAllowedRootSet())];
  }

  async dispose(): Promise<void> {
    this.releasePersistence();
    this.snapshot = undefined;
    this.entities.clear();
    this.resolvedAllowedRoots = undefined;
  }

  private ensureReady(): Promise<void> {
    if (this.records && this.state) return Promise.resolve();
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error) => {
        this.initializing = undefined;
        throw error;
      });
    }
    return this.initializing;
  }

  private async resolvedAllowedRootSet(): Promise<string[]> {
    if (this.resolvedAllowedRoots) return this.resolvedAllowedRoots;
    const roots = this.allowedRoots ?? defaultAllowedRoots();
    const resolved: string[] = [];
    for (const root of roots) {
      if (typeof root !== "string" || root.length === 0) continue;
      if (!fullyQualifiedWorkspacePath(root)) {
        throw new WorkspaceError(
          "WORKSPACE_INVALID_PATH",
          `Workspace allowed root is not fully qualified: "${root}"`
        );
      }
      let canonical: string;
      try {
        canonical = await realpath(root);
      } catch {
        canonical = resolve(root);
      }
      if (isFilesystemRoot(canonical)) continue;
      if (!resolved.includes(canonical)) resolved.push(canonical);
    }
    this.resolvedAllowedRoots = resolved;
    return resolved;
  }

  private async assertAllowedRoot(canonical: string): Promise<void> {
    if (isForbiddenWorkspaceRoot(canonical)) {
      throw new WorkspaceError(
        "WORKSPACE_FORBIDDEN_ROOT",
        `Workspace path "${canonical}" is a protected system or secret location`
      );
    }
    const roots = await this.resolvedAllowedRootSet();
    if (!roots.some((root) => isSameOrInside(root, canonical))) {
      throw new WorkspaceError(
        "WORKSPACE_PATH_NOT_ALLOWED",
        `Workspace path "${canonical}" is outside the configured allowed roots`
      );
    }
  }

  private async buildPersistence(): Promise<void> {
    const alias = this.config.alias ?? DEFAULT_WORKSPACE_REGISTRY_CONFIG.alias;
    const root = this.config.root ?? DEFAULT_WORKSPACE_REGISTRY_CONFIG.root;
    const watch =
      this.config.watch ?? DEFAULT_WORKSPACE_REGISTRY_CONFIG.watch;
    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    const kind: WorkspaceAdapterKind =
      this.config.adapter ??
      ((adapter?.flavour as WorkspaceAdapterKind | undefined) ??
        DEFAULT_WORKSPACE_REGISTRY_CONFIG.adapter);
    if (adapter && adapter.flavour !== kind) {
      throw new WorkspaceError(
        "WORKSPACE_INVALID_PATH",
        `Adapter alias "${alias}" is already bound to flavour "${adapter.flavour}", not "${kind}"`
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(kind, alias, root, watch);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;

    const recordRepository = Repository.forModel<
      WorkspaceRecord,
      Repo<WorkspaceRecord>
    >(WorkspaceRecord, adapter.alias);
    const stateRepository = Repository.forModel<
      WorkspaceRegistryState,
      Repo<WorkspaceRegistryState>
    >(WorkspaceRegistryState, adapter.alias);
    this.records = new AdapterBoundModelService(
      WorkspaceRecord,
      recordRepository
    );
    this.state = new AdapterBoundModelService(
      WorkspaceRegistryState,
      stateRepository
    );
    await this.loadSnapshot();
    await this.loadRecords();
  }

  private async createAdapter(
    kind: WorkspaceAdapterKind,
    alias: string,
    root: string,
    watch: boolean
  ): Promise<Adapter<any, any, any, any>> {
    if (kind === "ram") {
      const { RamAdapter } = await import("@decaf-ts/core/ram");
      const adapter = new RamAdapter({ user: "harness" }, alias);
      await adapter.initialize();
      return adapter;
    }
    const { HarnessFilesystemAdapter } = await import(
      "../persistence/HarnessFilesystemAdapter"
    );
    const adapter = new HarnessFilesystemAdapter(
      { user: "harness", rootDir: root, watch },
      alias
    );
    await adapter.initialize();
    return adapter;
  }

  private async loadSnapshot(): Promise<void> {
    let row: WorkspaceRegistryState | undefined;
    try {
      row = await this.state!.read(REGISTRY_STATE_ID);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      row = undefined;
    }
    if (!row) {
      row = await this.state!.create(
        new WorkspaceRegistryState({
          id: REGISTRY_STATE_ID,
          initialized: true,
          workspaceIds: [],
          archivedSessionIds: [],
          pinnedSessionIds: [],
          unreadSessionIds: [],
        })
      );
    }
    this.snapshot = {
      initialized: row.initialized !== false,
      workspaceIds: [...(row.workspaceIds ?? [])],
      archivedSessionIds: [...(row.archivedSessionIds ?? [])],
      pinnedSessionIds: [...(row.pinnedSessionIds ?? [])],
      unreadSessionIds: [...(row.unreadSessionIds ?? [])],
      deletingSessions: [...(row.deletingSessions ?? [])],
      ...(row.defaultWorkspaceId
        ? { defaultWorkspaceId: row.defaultWorkspaceId }
        : {}),
      ...(row.activeWorkspaceId
        ? { activeWorkspaceId: row.activeWorkspaceId }
        : {}),
    };
  }

  private async loadRecords(): Promise<void> {
    const rows = (await this.records!.select().execute()) as WorkspaceRecord[];
    this.entities.clear();
    for (const row of rows) {
      const normalized = this.normalizeRecord(row);
      this.entities.set(normalized.id, normalized);
    }
  }

  private async persistSnapshot(next: RegistrySnapshot): Promise<void> {
    const row = new WorkspaceRegistryState({
      id: REGISTRY_STATE_ID,
      initialized: next.initialized,
      workspaceIds: [...next.workspaceIds],
      archivedSessionIds: [...next.archivedSessionIds],
      pinnedSessionIds: [...next.pinnedSessionIds],
      unreadSessionIds: [...next.unreadSessionIds],
      deletingSessions: [...next.deletingSessions],
      defaultWorkspaceId: next.defaultWorkspaceId,
      activeWorkspaceId: next.activeWorkspaceId,
    });
    await this.state!.update(row);
    this.snapshot = {
      ...next,
      workspaceIds: [...next.workspaceIds],
      archivedSessionIds: [...next.archivedSessionIds],
      pinnedSessionIds: [...next.pinnedSessionIds],
      unreadSessionIds: [...next.unreadSessionIds],
      deletingSessions: [...next.deletingSessions],
    };
  }

  private async updateRecord(
    record: WorkspaceRecord,
    patch: {
      title?: string;
      sessionIds?: string[];
      updatedAt?: number;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceRecord> {
    const row = new WorkspaceRecord({
      id: record.id,
      path: record.path,
      title: patch.title ?? record.title,
      sessionIds: patch.sessionIds
        ? [...patch.sessionIds]
        : [...record.sessionIds],
      ...(record.taskId !== undefined ? { taskId: record.taskId } : {}),
      createdAt: record.createdAt,
      updatedAt: patch.updatedAt ?? record.updatedAt,
    });
    const updated = this.normalizeRecord(
      await this.records!.update(row, ...args)
    );
    this.entities.set(updated.id, updated);
    return updated;
  }

  private normalizeRecord(row: WorkspaceRecord): WorkspaceRecord {
    if (!Array.isArray(row.sessionIds)) row.sessionIds = [];
    if (!Number.isFinite(row.createdAt)) row.createdAt = Date.now();
    if (!Number.isFinite(row.updatedAt)) row.updatedAt = row.createdAt;
    return row;
  }

  private findByPath(path: string): WorkspaceRecord | undefined {
    for (const record of this.entities.values()) {
      if (record.path === path) return record;
    }
    return undefined;
  }

  private requireSnapshot(): RegistrySnapshot {
    if (!this.snapshot) {
      throw new WorkspaceError(
        "WORKSPACE_NOT_FOUND",
        "The workspace registry is not initialized"
      );
    }
    return this.snapshot;
  }

  private titleOrDefault(title: string | undefined, fallback: string): string {
    if (title === undefined) return fallback;
    return this.titleOrThrow(title);
  }

  private titleOrThrow(title: string): string {
    if (typeof title !== "string") {
      throw new WorkspaceError(
        "WORKSPACE_INVALID_TITLE",
        "A workspace title must be a string"
      );
    }
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      throw new WorkspaceError(
        "WORKSPACE_INVALID_TITLE",
        "A workspace title cannot be blank"
      );
    }
    if (trimmed.length > 200) {
      throw new WorkspaceError(
        "WORKSPACE_INVALID_TITLE",
        "A workspace title must be at most 200 characters"
      );
    }
    return trimmed;
  }

  private sessionIdOrThrow(sessionId: string): string {
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      throw new WorkspaceError(
        "WORKSPACE_SESSION_UNKNOWN",
        "A session id is required"
      );
    }
    return sessionId.trim();
  }

  private async assertSessionKnown(sessionId: string): Promise<void> {
    if (!this.deps.sessions) return;
    try {
      await this.deps.sessions.getSession(sessionId);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new WorkspaceError(
          "WORKSPACE_SESSION_UNKNOWN",
          `Session "${sessionId}" was not found`
        );
      }
      throw error;
    }
  }

  private view(record: WorkspaceRecord): WorkspaceView {
    return {
      workspaceId: record.id,
      path: record.path,
      title: record.title,
      sessionIds: [...record.sessionIds],
      ...(record.taskId !== undefined ? { taskId: record.taskId } : {}),
      createdAt: new Date(record.createdAt).toISOString(),
      updatedAt: new Date(record.updatedAt).toISOString(),
    };
  }

  /**
   * @description Attach the activity descriptor to one workspace view
   * @summary Leaves the view untouched when the registry cannot describe
   * sessions, so a bare registry emits no `activity` field at all.
   * @private
   */
  private async viewWithActivity(
    record: WorkspaceRecord,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceView> {
    const view = this.view(record);
    const activity = await this.activityFor(record, ...args);
    return activity ? { ...view, activity } : view;
  }

  /**
   * @description Build the activity descriptor of one workspace
   * @summary Skips archived sessions, reports sessions with provider activity,
   * a running turn, or a pending question/approval, keeps `running` and
   * `waiting` as separate fields (`waiting` means only a pending question or
   * approval, and `waitingCount` says how many), marks the coarse `state`
   * `running` when a turn runs and `waiting` otherwise, stamps `rev` before the
   * first reading, and enriches each entry from the bounded index when it has
   * already resolved the session. The `index` field is only attached when a
   * session store is configured and the run has indexed, pending or in-flight
   * work; without a session store or bus the whole descriptor is `undefined`.
   * @private
   */
  private async activityFor(
    record: WorkspaceRecord,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceActivityView | undefined> {
    if (!this.deps.sessions && !this.deps.bus) return undefined;
    this.ensureIndexStarted();
    const snapshot = this.requireSnapshot();
    const archived = new Set(snapshot.archivedSessionIds);
    const rev = nextLiveRevision();
    const waitingCounts = this.waitingCounts(...args);
    const activeSessions: WorkspaceActiveSessionView[] = [];
    const activityScope: WorkspaceActivityScope = { cache: new Map() };
    for (const sessionId of record.sessionIds) {
      if (archived.has(sessionId)) continue;
      const activity = await this.collectActivity(sessionId, activityScope, ...args);
      const running = this.runsTurn(sessionId, activity, ...args);
      const waitingCount = waitingCounts.get(sessionId) ?? 0;
      const waiting = waitingCount > 0;
      if (!running && activity.length === 0 && !waiting) continue;
      const state = running ? "running" : "waiting";
      const entry = this.indexEntries.get(sessionId);
      activeSessions.push({
        sessionId,
        state,
        running,
        waiting,
        ...(waiting ? { waitingCount } : {}),
        ...(entry?.title ? { title: entry.title } : {}),
        ...(entry?.model ? { model: entry.model } : {}),
        ...(entry?.updatedAt !== undefined
          ? { updatedAt: entry.updatedAt }
          : {}),
        activity,
      });
    }
    const activity: WorkspaceActivityView = {
      rev,
      activeSessions,
      archivedSessionIds: record.sessionIds.filter((id) => archived.has(id)),
    };
    if (this.deps.sessions) {
      const index = this.computeIndexStatus();
      if (index.indexed > 0 || index.pending > 0 || index.inFlight > 0) {
        activity.index = index;
      }
    }
    return activity;
  }

  /**
   * @description Read what one session does now, whole
   * @summary The same reading as the `running` and `waiting` of the activity descriptor. Of two
   * readings the one with the higher `rev` is right, also when they overlap.
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<SessionLiveState>} the state, with the order of the reading.
   * @method
   * @category Workspace
   */
  async liveState(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionLiveState> {
    const rev = nextLiveRevision();
    const activity = await this.collectActivity(sessionId, undefined, ...args);
    return {
      sessionId,
      running: this.runsTurn(sessionId, activity, ...args),
      waiting: this.waitingCounts(...args).has(sessionId),
      rev,
    };
  }

  /**
   * Whether a turn runs in this server: one a client started, one a provider reports, or one the
   * turn tracker saw start by itself (a goal, a schedule, a webhook).
   */
  private runsTurn(
    sessionId: string,
    activity: ReadonlyArray<WorkspaceSessionActivity>,
    ...args: MaybeContextualArg<any>
  ): boolean {
    return (
      activity.some((item) => item.kind === "turn") ||
      this.readLive<TurnTrackingService, boolean>(
        "harness-turn-tracking",
        (tracking) => tracking.isTurnInProgress(sessionId),
        false,
        ...args
      )
    );
  }

  /**
   * @description Count the questions and approvals this server can answer, per session
   * @summary A request another server of the same data root waits for is not counted:
   * no answer or end of it ever reaches this one. A request of the work
   * conversation of a talk counts for the conversations above it too, by
   * `talkAskerOf` of the task flow, at most 32 steps.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Map<string, number>} pending count by session id.
   * @private
   */
  private waitingCounts(...args: MaybeContextualArg<any>): Map<string, number> {
    const counts = new Map<string, number>();
    const requests = [
      ...this.readLive<InteractionService, Array<{ sessionId?: string }>>(
        "harness-interactions",
        (interactions) => interactions.answerable(),
        [],
        ...args
      ),
      ...this.readLive<ApprovalBrokerService, Array<{ sessionId?: string }>>(
        "harness-approval-broker",
        (broker) => broker.pending(),
        [],
        ...args
      ),
    ];
    const askerOf = this.readLive<
      { talkAskerOf?: (sessionId: string) => string | undefined },
      (sessionId: string) => string | undefined
    >(
      "harness-task-flow",
      (flow) => (sessionId) =>
        typeof flow?.talkAskerOf === "function"
          ? flow.talkAskerOf(sessionId)
          : undefined,
      () => undefined,
      ...args
    );
    for (const { sessionId } of requests) {
      if (!sessionId) continue;
      counts.set(sessionId, (counts.get(sessionId) ?? 0) + 1);
      const seen = new Set<string>([sessionId]);
      let above = askerOf(sessionId);
      for (let step = 0; above && step < 32 && !seen.has(above); step += 1) {
        seen.add(above);
        counts.set(above, (counts.get(above) ?? 0) + 1);
        above = askerOf(above);
      }
    }
    return counts;
  }

  /** Reads a live service of this process. One that is absent has nothing; a failure is logged. */
  private readLive<S, T>(
    key: string,
    read: (service: S) => T,
    absent: T,
    ...args: MaybeContextualArg<any>
  ): T {
    const { log } = this.logCtx(withHarnessContext(args), this.readLive);
    let live: S | undefined;
    try {
      live = Service.get(key) as unknown as S | undefined;
    } catch (error: unknown) {
      log.debug(`Service "${key}" is not in this process`, error as Error);
    }
    if (!live) return absent;
    try {
      return read(live);
    } catch (error: unknown) {
      log.warn(`Could not read "${key}" for the session activity`, error as Error);
      return absent;
    }
  }

  /**
   * @description Collect every activity family a session reports
   * @summary Seeds the built-in `turn` family from the session store, then runs
   * the `workspace/session-activity` waterfall and merges entries by `kind`,
   * unioning their `items` by id. Returns an empty list when nothing is active.
   * @private
   */
  private async collectActivity(
    sessionId: string,
    scope?: WorkspaceActivityScope,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceSessionActivity[]> {
    const merged = new Map<string, WorkspaceSessionActivity>();
    const remember = (entry: WorkspaceSessionActivity): void => {
      if (!entry || typeof entry.kind !== "string" || entry.kind.length === 0) {
        return;
      }
      const items = Array.isArray(entry.items)
        ? entry.items.filter((item) => item && typeof item.id === "string")
        : undefined;
      const existing = merged.get(entry.kind);
      if (!existing) {
        merged.set(entry.kind, {
          kind: entry.kind,
          ...(items && items.length
            ? { items: items.map((item) => ({ ...item })) }
            : {}),
        });
        return;
      }
      if (!items || items.length === 0) return;
      const known = existing.items ?? [];
      for (const item of items) {
        if (!known.some((candidate) => candidate.id === item.id)) {
          known.push({ ...item });
        }
      }
      existing.items = known;
    };
    for (const entry of this.builtinActivity(sessionId)) remember(entry);
    const bus = this.deps.bus;
    if (bus) {
      const payload: WorkspaceActivityPayload = {
        sessionId,
        activity: [],
        scope: scope ?? { cache: new Map() },
      };
      const result = await bus.dispatch<WorkspaceActivityPayload>(
        WORKSPACE_SESSION_ACTIVITY_CHANNEL,
        payload,
        ...args
      );
      const provided = Array.isArray(result?.activity) ? result.activity : [];
      for (const entry of provided) remember(entry);
    }
    return [...merged.values()];
  }

  /**
   * @description Built-in activity families derived from the session store
   * @private
   */
  private builtinActivity(sessionId: string): WorkspaceSessionActivity[] {
    return this.isSessionTurnRunning(sessionId) ? [{ kind: "turn" }] : [];
  }

  /**
   * @description Whether the session store reports a running turn
   * @private
   */
  private isSessionTurnRunning(sessionId: string): boolean {
    return this.deps.sessions?.isTurnRunning
      ? this.deps.sessions.isTurnRunning(sessionId)
      : false;
  }

  /**
   * @description Ask every provider to stop a session's running work
   * @summary Cancels turns through the session store, then dispatches
   * `workspace/session-stop`. Running work is not awaited to settlement and a
   * provider failure is logged without undoing the archive.
   * @private
   */
  private async stopSessionActivity(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.stopSessionActivity
    );
    try {
      this.deps.sessions?.cancelRunningTurns?.(sessionId);
    } catch (error: unknown) {
      log.warn(
        `Session "${sessionId}" archived, but cancelling its turns failed`,
        error
      );
    }
    const bus = this.deps.bus;
    if (!bus) return;
    try {
      await bus.dispatch(
        WORKSPACE_SESSION_STOP_CHANNEL,
        { sessionId },
        ...args
      );
    } catch (error: unknown) {
      log.warn(
        `Session "${sessionId}" archived, but a stop provider failed`,
        error
      );
    }
  }

  /**
   * @description Admit provider-owned archive follow-up work
   * @summary Dispatches `workspace/session-archived`; a provider failure is
   * logged and does not undo the archive.
   * @private
   */
  private async admitArchiveFollowUp(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const bus = this.deps.bus;
    if (!bus) return;
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.admitArchiveFollowUp
    );
    try {
      await bus.dispatch(
        WORKSPACE_SESSION_ARCHIVED_CHANNEL,
        { sessionId },
        ...args
      );
    } catch (error: unknown) {
      log.warn(
        `Session "${sessionId}" archived, but archive follow-up admission failed`,
        error
      );
    }
  }

  /**
   * @description Ask providers before a session leaves the archive set
   * @summary Dispatches `workspace/session-unarchiving`; unlike archive
   * follow-up, a rejection propagates and retains the archived state.
   * @private
   */
  private async dispatchUnarchiving(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const bus = this.deps.bus;
    if (!bus) return;
    await bus.dispatch(
      WORKSPACE_SESSION_UNARCHIVING_CHANNEL,
      { sessionId },
      ...args
    );
  }

  /**
   * @description Effective bounded-index concurrency
   * @summary Validates the configured value and falls back to
   * {@link DEFAULT_WORKSPACE_INDEX_CONCURRENCY}; a non-positive or non-integer
   * value raises `WORKSPACE_INVALID_INDEX`.
   * @private
   */
  private indexConcurrencyValue(): number {
    return positiveInteger(
      this.config.indexConcurrency,
      DEFAULT_WORKSPACE_INDEX_CONCURRENCY,
      "indexConcurrency"
    );
  }

  /**
   * @description Effective bounded-index limit
   * @summary Validates the configured value and falls back to
   * {@link DEFAULT_WORKSPACE_INDEX_LIMIT}; a non-positive or non-integer value
   * raises `WORKSPACE_INVALID_INDEX`.
   * @private
   */
  private indexLimitValue(): number {
    return positiveInteger(
      this.config.indexLimit,
      DEFAULT_WORKSPACE_INDEX_LIMIT,
      "indexLimit"
    );
  }

  /**
   * @description Distinct session ids across workspaces, in workspace order
   * @summary First-seen order follows the registry workspace order, so the most
   * recently created workspace is indexed first when the limit truncates the
   * run.
   * @private
   */
  private candidateSessions(): string[] {
    const snapshot = this.snapshot;
    if (!snapshot) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const workspaceId of snapshot.workspaceIds) {
      const record = this.entities.get(workspaceId);
      if (!record) continue;
      for (const sessionId of record.sessionIds) {
        if (seen.has(sessionId)) continue;
        seen.add(sessionId);
        result.push(sessionId);
      }
    }
    return result;
  }

  /**
   * @description Current bounded-index status
   * @summary Derives `pending` from the run's total minus finished and in-flight
   * resolutions, and reports `complete` only when a run exists and is settled or
   * there is nothing to index. A store-less registry still reports the
   * configured limits with zero counts.
   * @private
   */
  private computeIndexStatus(): WorkspaceIndexStatus {
    const indexConcurrency = this.indexConcurrencyValue();
    const indexLimit = this.indexLimitValue();
    const total = Math.min(this.candidateSessions().length, indexLimit);
    const run = this.indexRun;
    const indexed = run ? Math.min(run.indexed, run.total) : 0;
    const inFlight = run && run.running ? run.inFlight : 0;
    const pending = Math.max(0, total - indexed - inFlight);
    const complete = run ? !run.running && pending === 0 : total === 0;
    return { indexConcurrency, indexLimit, indexed, pending, inFlight, complete };
  }

  /**
   * @description Kick off one background index run when none is active
   * @summary No-op without a session store; a start failure is swallowed so a
   * read never rejects because indexing failed.
   * @private
   */
  private ensureIndexStarted(): void {
    if (this.indexing || this.indexRun?.running || !this.deps.sessions) return;
    void this.startIndex().catch(() => undefined);
  }

  /**
   * @description Start one index run, or reuse the run already in flight
   * @summary A repeated call while a run is active returns that run's promise,
   * so overlapping reads and explicit `indexWorkspace` calls share one pass.
   * @private
   */
  private startIndex(
    sessionIds?: ReadonlyArray<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceIndexStatus> {
    if (this.indexing) return this.indexing;
    const run = this.runIndex(sessionIds, ...args).finally(() => {
      if (this.indexing === run) this.indexing = undefined;
    });
    this.indexing = run;
    return run;
  }

  /**
   * @description Resolve one bounded batch of sessions through the store
   * @summary De-duplicates the source ids, truncates to `indexLimit`, and runs
   * at most `indexConcurrency` workers, each resolving one session at a time.
   * A missing session and a store failure both record a `missing` entry and do
   * not abort the run; only an unexpected store failure is logged. The settled
   * status is published as an `index` follow frame.
   * @private
   */
  private async runIndex(
    sessionIds?: ReadonlyArray<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceIndexStatus> {
    const { log } = this.logCtx(withHarnessContext(args), this.indexSessions);
    if (!this.deps.sessions) {
      this.indexRun = { total: 0, indexed: 0, inFlight: 0, running: false };
      return this.computeIndexStatus();
    }
    const indexLimit = this.indexLimitValue();
    const indexConcurrency = this.indexConcurrencyValue();
    const source = sessionIds ? [...sessionIds] : this.candidateSessions();
    const seen = new Set<string>();
    const candidates = source
      .filter((sessionId) => {
        if (typeof sessionId !== "string" || sessionId.length === 0) {
          return false;
        }
        if (seen.has(sessionId)) return false;
        seen.add(sessionId);
        return true;
      })
      .slice(0, indexLimit);
    const run: WorkspaceIndexRun = {
      total: candidates.length,
      indexed: 0,
      inFlight: 0,
      running: true,
    };
    this.indexRun = run;
    const queue = [...candidates];
    const worker = async (): Promise<void> => {
      for (;;) {
        const sessionId = queue.shift();
        if (sessionId === undefined) return;
        run.inFlight += 1;
        try {
          const session = await this.deps.sessions!.getSession(sessionId);
          this.indexEntries.set(sessionId, {
            sessionId,
            missing: false,
            ...(typeof session.title === "string" && session.title.length
              ? { title: session.title }
              : {}),
            ...(typeof session.model === "string" && session.model.length
              ? { model: session.model }
              : {}),
            ...(session.updatedAt !== undefined &&
            Number.isFinite(new Date(session.updatedAt).getTime())
              ? { updatedAt: new Date(session.updatedAt).getTime() }
              : {}),
          });
        } catch (error: unknown) {
          if (!(error instanceof NotFoundError)) {
            log.warn(`Could not index session "${sessionId}"`, error);
          }
          this.indexEntries.set(sessionId, { sessionId, missing: true });
        } finally {
          run.inFlight -= 1;
          run.indexed += 1;
        }
      }
    };
    const workers: Promise<void>[] = [];
    const width = Math.min(indexConcurrency, candidates.length);
    for (let index = 0; index < width; index += 1) {
      workers.push(worker());
    }
    await Promise.all(workers);
    run.running = false;
    const status = this.computeIndexStatus();
    this.publish({ type: "index", index: status });
    log.debug(`Indexed ${run.indexed}/${run.total} workspace session(s)`);
    return status;
  }

  private publish(frame: WorkspaceFollowFrame): void {
    const bus = this.deps.bus;
    if (!bus) return;
    // The folder of a task is in no list of the person, so no page follows it.
    if (frame.type === "upsert" && frame.workspace.taskId !== undefined) {
      return;
    }
    void Promise.resolve(
      bus.dispatch(WORKSPACE_REGISTRY_CHANNEL, frame)
    ).catch(() => undefined);
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationTail.then(operation);
    this.mutationTail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private releasePersistence(): void {
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.records = undefined;
    this.state = undefined;
    this.initializing = undefined;
    this.indexEntries.clear();
    this.indexRun = undefined;
    this.indexing = undefined;
  }
}
