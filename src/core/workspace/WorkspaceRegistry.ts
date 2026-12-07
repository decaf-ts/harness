import "reflect-metadata";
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
import { WorkspaceError } from "./errors";
import { WorkspaceRecord, WorkspaceRegistryState } from "./models";
import {
  defaultWorkspaceTitle,
  fullyQualifiedWorkspacePath,
  isFilesystemRoot,
  isForbiddenWorkspaceRoot,
  isSameOrInside,
  realpathNormalize,
} from "./paths";
import type {
  WorkspaceAdapterKind,
  WorkspaceArchiveValue,
  WorkspaceBaseline,
  WorkspaceCreateRequest,
  WorkspaceCreateValue,
  WorkspaceFollowFrame,
  WorkspaceOrderValue,
  WorkspacePinValue,
  WorkspaceRegistryConfig,
  WorkspaceRegistryDependencies,
  WorkspaceValue,
  WorkspaceView,
} from "./types";

export const WORKSPACE_REGISTRY_CHANNEL = "workspace/registry";

const REGISTRY_STATE_ID = "workspace-registry";

export const DEFAULT_WORKSPACE_REGISTRY_CONFIG = {
  adapter: "fs" as WorkspaceAdapterKind,
  root: "./harness/.harness/data",
  alias: "harness-workspace-registry",
  watch: false,
};

function defaultAllowedRoots(): readonly string[] {
  return [resolve(process.cwd()), resolve(homedir()), resolve(tmpdir())];
}

interface RegistrySnapshot {
  initialized: boolean;
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  defaultWorkspaceId?: string;
  activeWorkspaceId?: string;
}

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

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
  private allowedRoots?: readonly string[];
  private resolvedAllowedRoots?: string[];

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
  ): Promise<() => void> {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.deps = { ...this.deps, ...deps };
    this.config = { ...this.config, ...config };
    if (config.allowedRoots !== undefined) {
      this.allowedRoots = config.allowedRoots;
      this.resolvedAllowedRoots = undefined;
    }
    this.releasePersistence();
    await this.ensureReady();
    log.debug(`Workspace registry ready on adapter "${this.adapterAlias ?? "none"}"`);
    return () => {
      void this.dispose();
    };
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
   * existing workspace with `created: false`.
   * @param {WorkspaceCreateRequest} request - the path and optional title.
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
      const now = Date.now();
      const record = new WorkspaceRecord({
        id: `workspace-${randomUUID()}`,
        path: canonical,
        title: this.titleOrDefault(
          request.title,
          defaultWorkspaceTitle(canonical)
        ),
        sessionIds: [],
        createdAt: now,
        updatedAt: now,
      });
      const saved = this.normalizeRecord(
        await this.records!.create(record, ...args)
      );
      this.entities.set(saved.id, saved);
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
    const items = snapshot.workspaceIds
      .map((id) => this.entities.get(id))
      .filter((record): record is WorkspaceRecord => record !== undefined)
      .map((record) => this.view(record));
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
    return record ? this.view(record) : undefined;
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

  async archiveSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceArchiveValue> {
    const { log } = this.logCtx(withHarnessContext(args), this.archiveSession);
    return this.enqueue(async () => {
      await this.ensureReady();
      const session = this.sessionIdOrThrow(sessionId);
      const snapshot = this.requireSnapshot();
      if (snapshot.archivedSessionIds.includes(session)) {
        return { archivedSessionIds: [...snapshot.archivedSessionIds] };
      }
      await this.assertSessionKnown(session);
      const archivedSessionIds = [...snapshot.archivedSessionIds, session];
      const pinnedSessionIds = snapshot.pinnedSessionIds.filter(
        (id) => id !== session
      );
      await this.persistSnapshot({
        ...snapshot,
        archivedSessionIds,
        pinnedSessionIds,
      });
      this.publish({ type: "archived", archivedSessionIds });
      if (pinnedSessionIds.length !== snapshot.pinnedSessionIds.length) {
        this.publish({ type: "pinned", pinnedSessionIds });
      }
      log.debug(`Archived session "${session}"`);
      return { archivedSessionIds: [...archivedSessionIds] };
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
      const archivedSessionIds = snapshot.archivedSessionIds.filter(
        (id) => id !== session
      );
      await this.persistSnapshot({ ...snapshot, archivedSessionIds });
      this.publish({ type: "archived", archivedSessionIds });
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
      this.publish({ type: "pinned", pinnedSessionIds });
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
      this.publish({ type: "pinned", pinnedSessionIds });
      log.debug(`Unpinned session "${session}"`);
      return { pinnedSessionIds: [...pinnedSessionIds] };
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
      ...(active === undefined ? {} : { activeWorkspaceId: active }),
    };
  }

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
    const { FilesystemAdapter } = await import("@decaf-ts/core/fs");
    const adapter = new FilesystemAdapter(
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
        })
      );
    }
    this.snapshot = {
      initialized: row.initialized !== false,
      workspaceIds: [...(row.workspaceIds ?? [])],
      archivedSessionIds: [...(row.archivedSessionIds ?? [])],
      pinnedSessionIds: [...(row.pinnedSessionIds ?? [])],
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
      defaultWorkspaceId: next.defaultWorkspaceId,
      activeWorkspaceId: next.activeWorkspaceId,
    });
    await this.state!.update(row);
    this.snapshot = {
      ...next,
      workspaceIds: [...next.workspaceIds],
      archivedSessionIds: [...next.archivedSessionIds],
      pinnedSessionIds: [...next.pinnedSessionIds],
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
      createdAt: new Date(record.createdAt).toISOString(),
      updatedAt: new Date(record.updatedAt).toISOString(),
    };
  }

  private publish(frame: WorkspaceFollowFrame): void {
    const bus = this.deps.bus;
    if (!bus) return;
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
  }
}
