import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import { randomUUID } from "node:crypto";
import { chmod, constants, copyFile, mkdir, rm, stat, utimes } from "node:fs/promises";
import type { Stats } from "node:fs";
import { dirname, join, resolve } from "node:path";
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
import { LocalBlobStoreService } from "@decaf-ts/integrations/blob/local";
import { withHarnessContext } from "../context";
import type { LlmMessage } from "../../../shared/session/models";
import { AttachmentStore } from "./AttachmentStore";
import {
  AttachmentForbiddenError,
  AttachmentNotFoundError,
  AttachmentValidationError,
} from "./errors";
import { Attachment } from "./models";
import { attachmentSessionFilePath, attachmentSessionRoot } from "./paths";
import type { AttachmentTurnCache } from "./request";
import {
  isContextLike,
  normalizeAttachmentInput,
  resolveAttachmentOwner,
} from "./normalize";
import { projectAttachment } from "./projection";
import {
  attachmentReferenceOf,
  resolveRequestAttachments,
} from "./request";
import {
  DEFAULT_ATTACHMENT_ADAPTER,
  DEFAULT_ATTACHMENT_ALIAS,
  type AttachmentAdapterKind,
  type AttachmentContent,
  type AttachmentLlmMessage,
  type AttachmentServiceConfig,
  type AttachmentServiceDependencies,
  type AttachmentUploadInput,
  type AttachmentView,
  type ComposeAttachmentMessageInput,
} from "./types";

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

/**
 * @description Whether a conversation view copy still matches its stored blob
 * @summary Compares the copy's size and modification time with the stored
 * blob's; copies are stamped with the blob's time when made, so an untouched
 * copy matches and a changed or missing one does not.
 * @param {Stats} source - stat of the stored content-addressed blob.
 * @param {string} target - absolute path of the conversation view copy.
 * @return {Promise<boolean>} true when the copy exists and is unchanged.
 */
async function copyIsCurrent(source: Stats, target: string): Promise<boolean> {
  try {
    const current = await stat(target);
    return (
      current.isFile() &&
      current.size === source.size &&
      Math.round(current.mtimeMs) === Math.round(source.mtimeMs)
    );
  } catch {
    return false;
  }
}

/**
 * @description Collect attachment ids cited in an arbitrary payload
 * @summary Walks nested arrays and objects up to a bounded depth and adds the
 * id of every object that carries both an `id` and a `sha256` attachment
 * reference. Used by session export and by session deletion to know which
 * attachment ids a conversation cites.
 * @param {unknown} value - the payload to inspect.
 * @param {Set<string>} ids - the set that receives the ids.
 * @param {number} [depth=0] - current recursion depth.
 * @param {Set<unknown>} [seen] - objects already visited, to end cycles.
 * @return {void}
 * @function collectAttachmentIds
 * @category Attachment
 */
export function collectAttachmentIds(
  value: unknown,
  ids: Set<string>,
  depth = 0,
  seen = new Set<unknown>()
): void {
  if (depth > 16 || value === null || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectAttachmentIds(entry, ids, depth + 1, seen);
    }
    return;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["sha256"] === "string" &&
    typeof record["id"] === "string" &&
    record["id"].length > 0
  ) {
    ids.add(record["id"]);
  }
  for (const entry of Object.values(record)) {
    collectAttachmentIds(entry, ids, depth + 1, seen);
  }
}

@service("harness-attachments")
export class AttachmentService extends Service {
  private config: AttachmentServiceConfig = {};
  private deps: AttachmentServiceDependencies = {};
  private adapter?: Adapter<any, any, any, any>;
  private ownsAdapter = false;
  private records?: ModelService<Attachment>;
  private store?: AttachmentStore;
  private localBlobRoot?: string;
  private initializing?: Promise<void>;
  /** Bytes are shared by content: storing and removing them take turns. */
  private bytesTurn: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  /** Whether the service was initialized and still holds its storage. */
  get isReady(): boolean {
    return Boolean(this.records && this.store);
  }

  async initialize(
    deps: AttachmentServiceDependencies = {},
    config: AttachmentServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<() => void> {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (
      isContextLike(deps) &&
      (!config || Object.keys(config).length === 0)
    ) {
      log.debug(
        "Skipping attachment service auto-boot until explicitly configured"
      );
      return () => undefined;
    }
    this.deps = {
      ...this.deps,
      ...(isContextLike(deps) ? {} : (deps as AttachmentServiceDependencies)),
    };
    this.config = { ...this.config, ...config };
    this.releasePersistence();
    await this.ensureReady();
    log.debug(
      `Attachment service ready on adapter "${this.adapterAlias ?? "none"}"`
    );
    return () => {
      void this.dispose();
    };
  }

  async upload(
    input: AttachmentUploadInput,
    ...args: MaybeContextualArg<any>
  ): Promise<AttachmentView> {
    const { log } = (await this.logCtx(args, "upload", true)).for(this.upload);
    await this.ensureReady();
    const normalized = normalizeAttachmentInput(input, this.config.maxBytes);
    const owner = this.ownerOf(args);
    const { stored, record } = await this.inBytesTurn(async () => {
      const stored = await this.store!.put(normalized.data);
      const record = await this.records!.create(
        new Attachment({
          id: randomUUID(),
          owner,
          filename: normalized.filename,
          contentType: normalized.contentType,
          size: normalized.size,
          sha256: stored.sha256,
          storageKey: stored.storageKey,
          createdAt: Date.now(),
        }),
        ...args
      );
      return { stored, record };
    });
    log.info(`Stored attachment "${record.id}" for owner "${owner}"`, {
      contentType: record.contentType,
      size: record.size,
      deduped: stored.deduped,
    });
    return projectAttachment(record);
  }

  async list(...args: MaybeContextualArg<any>): Promise<AttachmentView[]> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    await this.ensureReady();
    const owner = this.ownerOf(args);
    const records = (await this.records!.select().execute()) as Attachment[];
    const owned = records
      .filter((record) => record.owner === owner)
      .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0));
    log.debug(`Listed ${owned.length} attachment(s) for owner "${owner}"`);
    return owned.map(projectAttachment);
  }

  async get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AttachmentView> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const record = await this.findOwned(id, ...args);
    log.debug(`Read attachment "${record.id}"`);
    return projectAttachment(record);
  }

  async content(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AttachmentContent> {
    const { log } = (await this.logCtx(args, "content", true)).for(this.content);
    const record = await this.findOwned(id, ...args);
    const data = await this.store!.get(record.storageKey);
    log.debug(`Read attachment content "${record.id}"`, {
      size: data.length,
    });
    return { attachment: projectAttachment(record), data };
  }

  async delete(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "delete", true)).for(this.delete);
    const record = await this.findOwned(id, ...args);
    await this.removeRecord(record, log, ...args);
    log.info(`Deleted attachment "${record.id}"`);
  }

  /**
   * @description Remove one attachment without checking the request owner
   * @summary For {@link SessionDeletionService} alone: the owner of the
   * attachment is the one who uploaded it, not necessarily the deleted
   * conversation. Missing rows are a no-op; when no other attachment record
   * still has the same content the bytes leave before the record, so a failure
   * between the two can be finished by a retry.
   * @param {string} id - attachment id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} `true` when an attachment record was removed.
   * @method
   * @memberOf AttachmentService
   */
  async deleteUnscoped(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = (await this.logCtx(args, "deleteUnscoped", true)).for(
      this.deleteUnscoped
    );
    await this.ensureReady();
    let record: Attachment;
    try {
      record = await this.records!.read(id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return false;
      throw error;
    }
    await this.removeRecord(record, log, ...args);
    log.info(`Deleted attachment "${record.id}" for a deleted session`);
    return true;
  }

  private async removeRecord(
    record: Attachment,
    log: { info: (message: string) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.inBytesTurn(async () => {
      const records = (await this.records!.select().execute()) as Attachment[];
      const shared = records.some(
        (entry) => entry.id !== record.id && entry.sha256 === record.sha256
      );
      if (!shared) {
        await this.store!.delete(record.storageKey);
      }
      await this.records!.delete(record.id, ...args);
    });
    void log;
  }

  private inBytesTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.bytesTurn.then(work);
    this.bytesTurn = result.catch(() => undefined);
    return result;
  }

  /**
   * @description Compose one durable user message from stored attachments
   * @summary Builds the user message a session log keeps: the sent text, when
   * present, followed by one durable `image` or `file` block per attachment id,
   * in order. Only references travel in the message; the bytes stay in the
   * attachment store and are read when a provider request is built (see
   * {@link AttachmentService.resolveForRequest}). Every id is checked for
   * existence and owner before the message is returned; a missing or foreign
   * attachment rejects. The returned message also carries the safe attachment
   * projections under `attachments` for display.
   * @param {ComposeAttachmentMessageInput} input - text, attachment ids and optional message id.
   * @param {...MaybeContextualArg} args - request-scoped decaf context carrying the owner.
   * @return {Promise<AttachmentLlmMessage>} the durable user message with reference blocks.
   * @throws {AttachmentNotFoundError | AttachmentForbiddenError | AttachmentValidationError} when an attachment cannot be cited.
   * @method
   * @memberOf AttachmentService
   */
  async composeUserMessage(
    input: ComposeAttachmentMessageInput,
    ...args: MaybeContextualArg<any>
  ): Promise<AttachmentLlmMessage> {
    const { log } = (
      await this.logCtx(args, "composeUserMessage", true)
    ).for(this.composeUserMessage);
    const ids = Array.isArray(input?.attachmentIds)
      ? input.attachmentIds
      : [];
    const blocks: Array<Record<string, any>> = [];
    const text = typeof input?.text === "string" ? input.text : "";
    if (text.trim().length > 0) {
      blocks.push({ type: "text", text });
    }
    const attachments: AttachmentView[] = [];
    for (const id of ids) {
      const attachment = await this.get(id, ...args);
      const reference = attachmentReferenceOf(attachment);
      blocks.push({
        type: attachment.contentType.startsWith("image/") ? "image" : "file",
        attachment: reference,
      });
      attachments.push(attachment);
    }
    const message: AttachmentLlmMessage = {
      id:
        typeof input?.id === "string" && input.id.length > 0
          ? input.id
          : `user-${randomUUID()}`,
      role: "user",
      content: blocks.length > 0 ? (blocks as LlmMessage["content"]) : "",
      ...(attachments.length > 0 ? { attachments } : {}),
    };
    log.debug(
      `Composed user message with ${attachments.length} attachment(s)`
    );
    return message;
  }

  /**
   * @description Read-only path of one stored attachment inside a conversation view
   * @summary Keeps the conversation's copy of the stored blob and returns its
   * absolute path, making a fresh copy only when the copy is missing or its
   * size or modification time no longer matches the stored blob. `copyFile`
   * uses a reflink where the filesystem supports it and falls back to a byte
   * copy; the stored original is never hard-linked, modified or chmodded. A
   * copied view keeps the blob's modification time so a later turn can tell an
   * untouched copy from a changed one. The copy lives under the conversation's
   * view and leaves when the conversation is archived. Returns undefined when
   * the service has no local filesystem store (an injected memory blob store).
   * @param {string} sessionId - conversation that cites the attachment.
   * @param {string} id - attachment id.
   * @param {...MaybeContextualArg} args - request context carrying the owner.
   * @return {Promise<string | undefined>} absolute read-only path, or undefined.
   * @method
   * @memberOf AttachmentService
   */
  async readablePath(
    sessionId: string,
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const { log } = (
      await this.logCtx(args, "readablePath", true)
    ).for(this.readablePath);
    await this.ensureReady();
    if (!this.localBlobRoot || typeof sessionId !== "string" || sessionId.length === 0) {
      return undefined;
    }
    const record = await this.findOwned(id, ...args);
    const source = join(this.localBlobRoot, record.storageKey);
    const target = attachmentSessionFilePath(this.localBlobRoot, sessionId, {
      id: record.id,
      filename: record.filename,
    });
    const folder = dirname(target);
    try {
      await mkdir(folder, { recursive: true });
      const sourceStat = await stat(source);
      if (!(await copyIsCurrent(sourceStat, target))) {
        await rm(target, { force: true });
        try {
          await copyFile(source, target, constants.COPYFILE_FICLONE);
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
          await rm(target, { force: true });
          await copyFile(source, target);
        }
        // Stamp the copy with the blob's modification time so the next call
        // can tell an untouched copy from a changed one without reading it.
        await utimes(
          target,
          sourceStat.atime,
          new Date(Math.round(sourceStat.mtimeMs))
        );
      }
    } catch {
      return undefined;
    }
    await chmod(target, 0o444).catch(() => undefined);
    log.debug(`Resolved read-only copy of attachment "${record.id}"`);
    return target;
  }

  /**
   * @description Remove one conversation's attachment view copies
   * @summary Deletes only the conversation's own view directory; the stored
   * content-addressed blobs stay for other conversations and for a later
   * unarchive, where a new turn recreates the copies.
   * @param {string} sessionId - conversation whose view leaves.
   * @return {Promise<void>}
   * @method
   * @memberOf AttachmentService
   */
  async removeSessionView(sessionId: string): Promise<void> {
    await this.ensureReady();
    if (!this.localBlobRoot || typeof sessionId !== "string" || sessionId.length === 0) {
      return;
    }
    await rm(attachmentSessionRoot(this.localBlobRoot, sessionId), {
      recursive: true,
      force: true,
    });
  }

  /**
   * @description Expand the durable attachment blocks of a transcript for a provider request
   * @summary Delegates to {@link resolveRequestAttachments}, reading each cited
   * attachment through this service so the owner check of {@link AttachmentService.content}
   * applies. A per-turn cache shares bytes and paths across the steps of one
   * turn. Messages without durable attachment blocks are returned unchanged.
   * @param {readonly LlmMessage[]} messages - the derived transcript.
   * @param {{ acceptImages?: boolean; hasFileTools?: boolean; sessionId?: string; cache?: AttachmentTurnCache }} options - capabilities, conversation and optional turn cache.
   * @param {...MaybeContextualArg} args - request-scoped decaf context carrying the owner.
   * @return {Promise<LlmMessage[]>} the transcript ready for provider serialization.
   * @method
   * @memberOf AttachmentService
   */
  async resolveForRequest(
    messages: readonly LlmMessage[],
    options: {
      acceptImages?: boolean;
      hasFileTools?: boolean;
      sessionId?: string;
      cache?: AttachmentTurnCache;
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<LlmMessage[]> {
    const { log } = (
      await this.logCtx(args, "resolveForRequest", true)
    ).for(this.resolveForRequest);
    const cache = options.cache;
    const read = (id: string): Promise<AttachmentContent> => {
      if (!cache) return this.content(id, ...args);
      const cached = cache.content.get(id);
      if (cached) return cached;
      const pending = this.content(id, ...args);
      cache.content.set(id, pending);
      return pending;
    };
    const sessionId = options.sessionId;
    const readablePath =
      sessionId && typeof this.localBlobRoot === "string"
        ? (reference: { id: string }): Promise<string | undefined> => {
            if (!cache) return this.readablePath(sessionId, reference.id, ...args);
            const cached = cache.paths.get(reference.id);
            if (cached) return cached;
            const pending = this.readablePath(sessionId, reference.id, ...args);
            cache.paths.set(reference.id, pending);
            return pending;
          }
        : undefined;
    const resolved = await resolveRequestAttachments(messages, {
      acceptImages: options.acceptImages,
      hasFileTools: options.hasFileTools,
      readablePath,
      read,
    });
    log.debug(
      `Resolved attachments for ${resolved.length} message(s)`
    );
    return resolved;
  }

  async dispose(): Promise<void> {
    this.releasePersistence();
  }

  private ownerOf(args: MaybeContextualArg<any>): string {
    const context = [...args]
      .reverse()
      .find((value) => value && typeof value === "object");
    return resolveAttachmentOwner(context);
  }

  private async findOwned(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Attachment> {
    await this.ensureReady();
    if (typeof id !== "string" || id.trim().length === 0) {
      throw new AttachmentValidationError(
        "An attachment id is required"
      );
    }
    let record: Attachment;
    try {
      record = await this.records!.read(id, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new AttachmentNotFoundError(`Attachment "${id}" was not found`);
      }
      throw error;
    }
    const owner = this.ownerOf(args);
    if (record.owner !== owner) {
      throw new AttachmentForbiddenError(
        `Attachment "${id}" is not accessible to owner "${owner}"`
      );
    }
    return record;
  }

  private ensureReady(): Promise<void> {
    if (this.records && this.store) return Promise.resolve();
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error) => {
        this.initializing = undefined;
        throw error;
      });
    }
    return this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const alias = this.config.alias ?? DEFAULT_ATTACHMENT_ALIAS;
    const root = this.config.root ?? "./harness/.harness/data";
    const watch = this.config.watch ?? false;
    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    const kind: AttachmentAdapterKind =
      this.config.adapter ??
      ((adapter?.flavour as AttachmentAdapterKind | undefined) ??
        DEFAULT_ATTACHMENT_ADAPTER);
    if (adapter && adapter.flavour !== kind && this.config.adapter) {
      throw new AttachmentValidationError(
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

    const repository = Repository.forModel<Attachment, Repo<Attachment>>(
      Attachment,
      adapter.alias
    );
    this.records = new AdapterBoundModelService(Attachment, repository);

    const injected = this.config.store ?? this.deps.store;
    if (injected) {
      this.store = new AttachmentStore(injected, this.config.prefix);
      this.localBlobRoot = undefined;
    } else {
      const blobRoot = resolve(this.config.blobRoot ?? join(root, "blobs"));
      const blob = new LocalBlobStoreService();
      await blob.initialize({
        provider: "local",
        sourceId: "harness-attachments",
        rootPath: blobRoot,
      });
      this.store = new AttachmentStore(blob, this.config.prefix);
      this.localBlobRoot = blobRoot;
    }
  }

  private async createAdapter(
    kind: AttachmentAdapterKind,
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
    this.store = undefined;
    this.localBlobRoot = undefined;
    this.initializing = undefined;
  }
}
