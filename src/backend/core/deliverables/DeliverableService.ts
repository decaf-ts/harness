import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import {
  Adapter,
  Condition,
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
import { DeliverableError, DeliverableMissingReferenceError } from "./errors";
import { WorkspaceChangeLedger, statusForChange } from "./ledger";
import { Deliverable } from "./models";
import { isContextLike, resolveDeliverableOwner } from "./normalize";
import { resolveDeliverablePath } from "./paths";
import { deliverableReference, projectDeliverable } from "./projection";
import {
  DEFAULT_DELIVERABLE_ALIAS,
  type DeliverableServiceConfig,
  type DeliverableServiceDependencies,
  type DeliverableView,
  type PresentDeliverableContext,
  type PresentDeliverableInput,
  type WorkspaceChange,
  type WorkspaceSnapshot,
} from "./types";

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

function requireText(
  value: unknown,
  field: string,
  max: number
): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new DeliverableError(
      `${field} must be a non-empty string`,
      "DELIVERABLE_INVALID_ARGUMENT"
    );
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new DeliverableError(
      `${field} must be at most ${max} characters`,
      "DELIVERABLE_INVALID_ARGUMENT"
    );
  }
  return trimmed;
}

/**
 * @description Records delivered artifacts and watches their workspace paths
 * @summary `present` stores a durable {@link Deliverable} row and a stable
 * `deliverable://` reference, then registers the file with the
 * {@link WorkspaceChangeLedger}. `reconcile` folds ledger transitions back into
 * the persisted rows so the deliverables surface reports `present`, `changed`,
 * or `missing`. A missing file raises
 * {@link DeliverableMissingReferenceError} instead of silently succeeding.
 * @class DeliverableService
 * @extends Service
 * @category Deliverables
 */
@service(DEFAULT_DELIVERABLE_ALIAS)
export class DeliverableService extends Service {
  private config: DeliverableServiceConfig = {};
  private adapter?: Adapter<any, any, any, any>;
  private ownsAdapter = false;
  private records?: ModelService<Deliverable>;
  private changeLedger?: WorkspaceChangeLedger;
  private initializing?: Promise<void>;

  constructor() {
    super();
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  /**
   * @description The workspace-change ledger backing this service
   * @throws {DeliverableError} when the service has not been initialized.
   */
  get ledger(): WorkspaceChangeLedger {
    if (!this.changeLedger) {
      throw new DeliverableError(
        "The deliverable service is not initialized",
        "DELIVERABLE_NOT_READY"
      );
    }
    return this.changeLedger;
  }

  async initialize(
    deps: DeliverableServiceDependencies = {},
    config: DeliverableServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<() => void> {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (isContextLike(deps) && (!config || Object.keys(config).length === 0)) {
      log.debug(
        "Skipping deliverable service auto-boot until explicitly configured"
      );
      return () => undefined;
    }
    this.config = { ...this.config, ...config };
    this.releasePersistence();
    await this.ensureReady();
    log.debug(
      `Deliverable service ready on adapter "${this.adapterAlias ?? "none"}"`
    );
    return () => {
      void this.dispose();
    };
  }

  /**
   * @description Record and reference a delivered file
   * @summary Resolves the path inside the workspace root, fingerprints the file,
   * persists the deliverable, and starts observing it. Throws
   * {@link DeliverableMissingReferenceError} when the path does not exist or is
   * not a regular file.
   * @param {PresentDeliverableInput} input - the delivered path and metadata.
   * @param {PresentDeliverableContext} context - session, workspace, owner.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<DeliverableView>} the durable reference view.
   */
  async present(
    input: PresentDeliverableInput,
    context: PresentDeliverableContext,
    ...args: MaybeContextualArg<any>
  ): Promise<DeliverableView> {
    const { log } = (await this.logCtx(args, "present", true)).for(this.present);
    await this.ensureReady();
    const sessionId = requireText(context?.sessionId, "sessionId", 256);
    const owner =
      typeof context?.owner === "string" && context.owner.trim().length > 0
        ? context.owner.trim()
        : this.ownerOf(args);
    const kind = input?.kind ?? "file";
    if (kind !== "file") {
      throw new DeliverableError(
        `Unsupported deliverable kind "${kind}"; expected "file"`,
        "DELIVERABLE_INVALID_ARGUMENT"
      );
    }
    const workspaceRoot = this.workspaceRoot(context?.workspaceRoot);
    const resolved = await resolveDeliverablePath(
      workspaceRoot,
      input?.path
    );
    const snapshot = await this.ledger.snapshot(resolved.absolutePath);
    if (!snapshot.exists) {
      throw new DeliverableMissingReferenceError(
        `Delivered file "${input?.path}" does not exist or is not a regular file`,
        input?.path
      );
    }

    const requestedTitle =
      typeof input?.title === "string" ? input.title.trim() : "";
    const title =
      requestedTitle.length > 0
        ? requestedTitle.slice(0, 256)
        : basename(resolved.relativePath) || resolved.relativePath;
    const now = this.now();
    const id = `deliverable-${randomUUID()}`;
    const record = new Deliverable({
      id,
      owner,
      sessionId,
      kind,
      title,
      path: resolved.relativePath,
      reference: deliverableReference(id),
      status: "present",
      ...(typeof input?.mimeType === "string" && input.mimeType.trim().length > 0
        ? { mimeType: input.mimeType.trim() }
        : {}),
      ...(typeof input?.description === "string" &&
      input.description.trim().length > 0
        ? { description: input.description.trim() }
        : {}),
      sha256: snapshot.sha256,
      size: snapshot.size,
      mtimeMs: snapshot.mtimeMs,
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.records!.create(record, ...args);
    this.ledger.track(
      { id, path: resolved.relativePath, absolutePath: resolved.absolutePath },
      snapshot
    );
    log.info(`Presented deliverable "${id}" at "${resolved.relativePath}"`, {
      owner,
      size: snapshot.size,
    });
    return projectDeliverable(created);
  }

  /**
   * @description List the current owner's deliverables
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<DeliverableView[]>} newest first.
   */
  async list(...args: MaybeContextualArg<any>): Promise<DeliverableView[]> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    await this.ensureReady();
    const owner = this.ownerOf(args);
    const records = (await this.records!.select().execute()) as Deliverable[];
    const owned = records
      .filter((record) => record.owner === owner)
      .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0));
    log.debug(`Listed ${owned.length} deliverable(s) for owner "${owner}"`);
    return owned.map(projectDeliverable);
  }

  /**
   * @description Read a recorded deliverable
   * @param {string} id - the deliverable id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<DeliverableView>} the projected deliverable.
   */
  async get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<DeliverableView> {
    const record = await this.findOwned(id, ...args);
    return projectDeliverable(record);
  }

  /**
   * @description Require the referenced file to still exist
   * @summary Raises {@link DeliverableMissingReferenceError} when the recorded
   * file has disappeared since it was presented.
   * @param {string} id - the deliverable id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<DeliverableView>} the projected deliverable.
   */
  async requirePresent(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<DeliverableView> {
    const record = await this.findOwned(id, ...args);
    const snapshot = await this.ledger.snapshot(this.absolutePathOf(record));
    if (!snapshot.exists) {
      throw new DeliverableMissingReferenceError(
        `Deliverable "${record.reference}" no longer exists at "${record.path}"`,
        record.path
      );
    }
    return projectDeliverable(record);
  }

  /**
   * @description Detect and persist workspace changes for referenced files
   * @summary Rehydrates the ledger from persisted rows, snapshots every tracked
   * path, then folds create/change/delete events back into the rows.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<WorkspaceChange[]>} the newly detected changes.
   */
  async reconcile(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceChange[]> {
    const { log } = (await this.logCtx(args, "reconcile", true)).for(
      this.reconcile
    );
    await this.ensureReady();
    await this.rehydrate(...args);
    const changes = await this.ledger.reconcile();
    for (const change of changes) {
      await this.applyChange(change, ...args);
    }
    if (changes.length > 0) {
      log.info(
        `Reconciled ${changes.length} workspace change(s) for deliverables`
      );
    }
    return changes;
  }

  /**
   * @description Remove every deliverable row of a conversation
   * @summary Deletes the stored records and stops watching their files; the
   * files themselves are the user's work and stay.
   * @param {string} sessionId - conversation whose rows leave.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @method
   * @memberOf DeliverableService
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    await this.ensureReady();
    const rows = (await this.records!
      .select()
      .where(Condition.attr<Deliverable>("sessionId").eq(sessionId))
      .execute(...args)) as Deliverable[];
    for (const row of rows) {
      this.ledger.untrack(row.id);
      try {
        await this.records!.delete(row.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
  }

  async dispose(): Promise<void> {
    this.releasePersistence();
  }

  private now(): number {
    return (this.config.now ?? Date.now)();
  }

  private workspaceRoot(override?: string): string {
    const configured =
      override && override.trim().length > 0
        ? override
        : this.config.workspaceRoot;
    return resolve(configured ?? process.cwd());
  }

  private ownerOf(args: MaybeContextualArg<any>): string {
    const context = [...args]
      .reverse()
      .find((value) => value && typeof value === "object");
    return resolveDeliverableOwner(context);
  }

  private absolutePathOf(record: Deliverable): string {
    return resolve(this.workspaceRoot(), record.path);
  }

  private baselineOf(record: Deliverable): WorkspaceSnapshot {
    if (record.status === "missing" || record.sha256 === undefined) {
      return { exists: false };
    }
    return {
      exists: true,
      size: record.size ?? 0,
      mtimeMs: record.mtimeMs ?? 0,
      sha256: record.sha256,
    };
  }

  private async rehydrate(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const records = (await this.records!.select().execute(...args)) as Deliverable[];
    for (const record of records) {
      if (this.ledger.isTracked(record.id)) continue;
      this.ledger.track(
        {
          id: record.id,
          path: record.path,
          absolutePath: this.absolutePathOf(record),
        },
        this.baselineOf(record)
      );
    }
  }

  private async applyChange(
    change: WorkspaceChange,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    let record: Deliverable;
    try {
      record = await this.records!.read(change.id, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) return;
      throw error;
    }
    record.status = statusForChange(change.change);
    if (change.after.exists) {
      record.sha256 = change.after.sha256;
      record.size = change.after.size;
      record.mtimeMs = change.after.mtimeMs;
    }
    record.updatedAt = change.at;
    await this.records!.update(record, ...args);
  }

  private async findOwned(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Deliverable> {
    await this.ensureReady();
    if (typeof id !== "string" || id.trim().length === 0) {
      throw new DeliverableError(
        "A deliverable id is required",
        "DELIVERABLE_INVALID_ARGUMENT"
      );
    }
    let record: Deliverable;
    try {
      record = await this.records!.read(id, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new DeliverableError(
          `Deliverable "${id}" was not found`,
          "DELIVERABLE_NOT_FOUND"
        );
      }
      throw error;
    }
    const owner = this.ownerOf(args);
    if (record.owner !== owner) {
      throw new DeliverableError(
        `Deliverable "${id}" is not accessible to owner "${owner}"`,
        "DELIVERABLE_NOT_FOUND"
      );
    }
    return record;
  }

  private ensureReady(): Promise<void> {
    if (this.records && this.changeLedger) return Promise.resolve();
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error) => {
        this.initializing = undefined;
        throw error;
      });
    }
    return this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const alias = this.config.alias ?? DEFAULT_DELIVERABLE_ALIAS;
    const root = this.config.root ?? "./harness/.harness/data";
    const watch = this.config.watch ?? false;
    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(alias) as Adapter<any, any, any, any> | undefined;
    } catch {
      adapter = undefined;
    }
    const kind = this.config.adapter ?? ((adapter?.flavour as "fs" | "ram") ?? "fs");
    if (adapter && adapter.flavour !== kind && this.config.adapter) {
      throw new DeliverableError(
        `Adapter alias "${alias}" is already bound to flavour "${adapter.flavour}", not "${kind}"`,
        "DELIVERABLE_INVALID_ARGUMENT"
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(kind, alias, root, watch);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;

    const repository = Repository.forModel<Deliverable, Repo<Deliverable>>(
      Deliverable,
      adapter.alias
    );
    this.records = new AdapterBoundModelService(Deliverable, repository);
    this.changeLedger = new WorkspaceChangeLedger({ now: () => this.now() });
  }

  private async createAdapter(
    kind: "fs" | "ram",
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

  private releasePersistence(): void {
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.records = undefined;
    this.changeLedger = undefined;
    this.initializing = undefined;
  }
}
