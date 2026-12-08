import "reflect-metadata";
import {
  Adapter,
  Condition,
  ModelService,
  OrderDirection,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  asHarnessError,
  HarnessError,
  SessionNotFoundError,
} from "../errors";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../events/EventBus";
import {
  deriveMessageFromEvent,
  Session,
  SessionEvent,
  sessionEventTypes,
  type LlmMessage,
  type SessionStatus,
} from "./models";

/**
 * @description Adapter kinds the session log can persist through
 * @summary `fs` is the restart-safe default; `ram` is the deterministic test
 * adapter. Both are decaf core adapters, so switching is configuration only.
 * @typedef SessionLogAdapterKind
 * @category Session
 */
export type SessionLogAdapterKind = "fs" | "ram";

/**
 * @description Configuration for the session log persistence
 * @summary Mirrors the plan's `persistence` environment block: adapter kind,
 * filesystem root, and an optional adapter alias. A distinct alias gives tests
 * an isolated adapter instance without touching application data.
 * @interface SessionLogConfig
 * @category Session
 */
export interface SessionLogConfig {
  adapter?: SessionLogAdapterKind;
  root?: string;
  alias?: string;
  watch?: boolean;
}

/**
 * @description Default session log configuration
 * @summary Filesystem persistence under `./harness/.harness/data`, matching the
 * implementation plan. Tests override `adapter: "ram"` and a unique `alias`.
 * @const DEFAULT_SESSION_LOG_CONFIG
 * @category Session
 */
export const DEFAULT_SESSION_LOG_CONFIG: Required<SessionLogConfig> = {
  adapter: "fs",
  root: "./harness/.harness/data",
  alias: "harness-sessions",
  watch: false,
};

/**
 * @description Input accepted when opening a new session
 * @interface CreateSessionInput
 * @category Session
 */
export interface CreateSessionInput {
  sessionId?: string;
  title?: string;
  model?: string;
  status?: SessionStatus;
}

/**
 * @description Model service bound to an explicitly selected adapter
 * @summary `ModelService.forModel` resolves the current adapter flavour; the
 * session log needs a named adapter so fs and RAM instances never collide.
 * This thin subclass keeps the service-level CRUD contract while pinning the
 * repository to the adapter the session log created.
 * @class AdapterBoundModelService
 * @category Session
 */
class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

/**
 * @description Append-only durable session log
 * @summary The harness' "model-visible means logged" boundary. Every durable
 * session event is appended with a monotonically increasing per-session
 * sequence, persisted through the decaf model stack, then broadcast live on the
 * `session/event` bus channel. The log never updates or deletes event rows;
 * `deriveMessages` folds them into the LLM transcript exactly like upstream
 * `deriveMessages`.
 *
 * Persistence defaults to the filesystem adapter under `./harness/.harness/data`
 * and can be switched to RAM (tests) or any adapter alias through
 * {@link initialize}. Appends per session are serialized in-process so two
 * concurrent appends cannot claim the same sequence.
 * @class SessionLogService
 * @category Session
 * @example
 * ```typescript
 * const sessions = new SessionLogService();
 * await sessions.initialize({ adapter: "ram", alias: "session-log-test" });
 * const session = await sessions.createSession({ title: "Demo" });
 * await sessions.append(session.sessionId, "user/message", message);
 * const transcript = await sessions.deriveMessages(session.sessionId);
 * ```
 */
@service("harness-sessions")
export class SessionLogService extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  private config: SessionLogConfig = {};
  private adapter?: Adapter<any, any, any, any>;
  private ownsAdapter = false;
  private sessions?: ModelService<Session>;
  private events?: ModelService<SessionEvent>;
  private initializing?: Promise<void>;
  private readonly knownSessions = new Map<string, Session>();
  /**
   * Highest sequence known to be durable per session.
   * Seeded lazily from the persisted tail on the first append, advanced only
   * after a successful `create`, and cleared when persistence is released so a
   * re-initialized adapter re-reads its own tail instead of trusting a stale
   * value.
   */
  private readonly lastSeq = new Map<string, number>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor() {
    super();
  }

  /**
   * @description Configure and initialize the persistence layer
   * @summary Merges the supplied configuration with the defaults, releases a
   * previously created adapter, and builds the model services. Safe to call
   * multiple times; a later call re-initializes persistence.
   * @param {SessionLogConfig} [config] - adapter overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves once the adapter is ready.
   * @method
   * @memberOf SessionLogService
   */
  async initialize(
    config: SessionLogConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    this.config = { ...this.config, ...config };
    this.releasePersistence();
    log.info("Initializing harness session log", {
      adapter: this.config.adapter ?? DEFAULT_SESSION_LOG_CONFIG.adapter,
      alias: this.config.alias ?? DEFAULT_SESSION_LOG_CONFIG.alias,
    });
    await this.ensureReady();
    log.verbose("Harness session log ready", {
      adapter: this.adapter?.alias,
    });
  }

  /**
   * @description Open a new durable session
   * @param {CreateSessionInput} [input] - optional session attributes.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionLogService
   */
  async createSession(
    input: CreateSessionInput = {},
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "createSession", true)).for(
      this.createSession
    );
    await this.ensureReady();
    const session = await this.persistSession(input, ...args);
    log.info(`Created harness session "${session.sessionId}"`);
    return session;
  }

  /**
   * @description Read a session by id
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Session>} the persisted session.
   * @throws {SessionNotFoundError} when no session row exists.
   * @method
   * @memberOf SessionLogService
   */
  async getSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "getSession", true)).for(
      this.getSession
    );
    await this.ensureReady();
    this.assertSessionId(sessionId);
    const session = await this.requireSession(sessionId, ...args);
    log.debug(`Resolved harness session "${sessionId}"`);
    return session;
  }

  async listSessions(
    ...args: MaybeContextualArg<any>
  ): Promise<Session[]> {
    const { log } = (await this.logCtx(args, "listSessions", true)).for(
      this.listSessions
    );
    await this.ensureReady();
    // Sorted here: the fs adapter returns createdAt as a string, which
    // `orderBy` rejects with "sorting not supported for type date".
    const sessions = (
      (await this.sessions!.select().execute(...args)) as Session[]
    ).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    log.debug(`Listed ${sessions.length} harness session(s)`);
    return sessions;
  }

  /**
   * @description Append one durable event to a session log
   * @summary Opens the session on first use, assigns the next monotonic
   * sequence, persists the event as `${sessionId}:${seq}`, and publishes it live
   * on the `session/event` channel. Appends are serialized per session. After a
   * successful persist the in-memory {@link lastSeq} cache is advanced so later
   * appends skip the tail query.
   * @param {string} sessionId - the owning session.
   * @param {string} type - the session event type.
   * @param {Record<string, any>} [payload] - the event payload.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEvent>} the persisted event.
   * @method
   * @memberOf SessionLogService
   */
  async append(
    sessionId: string,
    type: string,
    payload: Record<string, any> = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent> {
    const { log } = (await this.logCtx(args, "append", true)).for(this.append);
    this.assertSessionId(sessionId);
    if (!type) {
      throw new HarnessError("Cannot append a session event without a type");
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new HarnessError(
        `Session event "${type}" payload must be an object`
      );
    }
    await this.ensureReady();

    const event = await this.enqueue(sessionId, async () => {
      await this.ensureSession(sessionId, log, ...args);
      const seq = await this.nextSeq(sessionId, ...args);
      const candidate = new SessionEvent({
        id: `${sessionId}:${seq}`,
        sessionId,
        seq,
        type,
        payload,
        ts: Date.now(),
      });
      log.verbose(
        `Appending "${type}" to session "${sessionId}" at seq ${seq}`
      );
      try {
        const created = await this.events!.create(candidate, ...args);
        this.lastSeq.set(sessionId, seq);
        return created;
      } catch (error) {
        throw asHarnessError(
          error,
          `Failed to append "${type}" to session "${sessionId}"`,
          "SessionAppendError"
        );
      }
    });

    if (!sessionEventTypes.has(type)) {
      log.debug(
        `Event type "${type}" is not registered; plugins may extend the registry`
      );
    }
    log.info(`Appended session event "${event.id}"`);
    await this.bus.dispatch(SESSION_EVENT_CHANNEL, event, ...args);
    return event;
  }

  /**
   * @description Read a session's durable events in sequence order
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEvent[]>} events ordered by ascending `seq`.
   * @throws {SessionNotFoundError} when no session row exists.
   * @method
   * @memberOf SessionLogService
   */
  async history(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[]> {
    const { log } = (await this.logCtx(args, "history", true)).for(
      this.history
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    await this.requireSession(sessionId, ...args);
    const events = await this.events!.select()
      .where(Condition.attr<SessionEvent>("sessionId").eq(sessionId))
      .orderBy("seq", OrderDirection.ASC)
      .execute(...args);
    log.debug(`Read ${events.length} event(s) for session "${sessionId}"`);
    return events as SessionEvent[];
  }

  /**
   * @description Wait for the session log to be durable
   * @summary Drains every append still queued for the session, then returns
   * the highest sequence known to be persisted. A checkpoint calls this before
   * a model request or tool side effect so recovery never depends on a write
   * that was still in flight.
   * @param {string} sessionId - the session to flush.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<number>} the durable tail sequence, or -1 for an empty log.
   * @method
   * @memberOf SessionLogService
   */
  async flush(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    const { log } = (await this.logCtx(args, "flush", true)).for(this.flush);
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const pending = this.queues.get(sessionId);
    if (pending) await pending;
    const cached = this.lastSeq.get(sessionId);
    if (cached !== undefined) {
      log.debug(`Flushed session "${sessionId}" at seq ${cached}`);
      return cached;
    }
    const tail = await this.events!.select()
      .where(Condition.attr<SessionEvent>("sessionId").eq(sessionId))
      .orderBy("seq", OrderDirection.DSC)
      .limit(1)
      .execute(...args);
    const [last] = tail as SessionEvent[];
    const seq = last ? last.seq : -1;
    this.lastSeq.set(sessionId, seq);
    log.debug(`Flushed session "${sessionId}" at seq ${seq}`);
    return seq;
  }

  /**
   * @description Project a session log into the LLM message history
   * @summary Folds the durable events through {@link deriveMessageFromEvent},
   * mirroring upstream `deriveMessages`: only message-producing event types
   * contribute, and empty system/developer/assistant messages are skipped.
   * @param {string} sessionId - the session to project.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmMessage[]>} the derived transcript.
   * @throws {SessionNotFoundError} when no session row exists.
   * @method
   * @memberOf SessionLogService
   */
  async deriveMessages(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmMessage[]> {
    const { log } = (await this.logCtx(args, "deriveMessages", true)).for(
      this.deriveMessages
    );
    const events = await this.history(sessionId, ...args);
    const messages: LlmMessage[] = [];
    for (const event of events) {
      const message = deriveMessageFromEvent(event);
      if (message) messages.push(message);
    }
    log.debug(
      `Derived ${messages.length} message(s) from ${events.length} event(s) for session "${sessionId}"`
    );
    return messages;
  }

  /**
   * @description The adapter alias backing the log
   * @return {string | undefined} the alias once persistence is initialized.
   * @method
   * @memberOf SessionLogService
   */
  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  private assertSessionId(sessionId: string): void {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError("A session id is required");
    }
  }

  private ensureReady(): Promise<void> {
    if (this.sessions && this.events) return Promise.resolve();
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error) => {
        this.initializing = undefined;
        throw error;
      });
    }
    return this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const config = { ...DEFAULT_SESSION_LOG_CONFIG, ...this.config };
    if (config.adapter !== "fs" && config.adapter !== "ram") {
      throw new HarnessError(
        `Unsupported session log adapter "${config.adapter}"; expected "fs" or "ram"`
      );
    }

    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(config.alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    if (adapter && adapter.flavour !== config.adapter) {
      throw new HarnessError(
        `Adapter alias "${config.alias}" is already bound to flavour "${adapter.flavour}", not "${config.adapter}"`
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(config);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    this.adapter = adapter;

    const sessionRepository = Repository.forModel<Session, Repo<Session>>(
      Session,
      adapter.alias
    );
    const eventRepository = Repository.forModel<SessionEvent, Repo<SessionEvent>>(
      SessionEvent,
      adapter.alias
    );
    this.sessions = new AdapterBoundModelService(Session, sessionRepository);
    this.events = new AdapterBoundModelService(SessionEvent, eventRepository);
  }

  private async createAdapter(
    config: Required<SessionLogConfig>
  ): Promise<Adapter<any, any, any, any>> {
    if (config.adapter === "ram") {
      const { RamAdapter } = await import("@decaf-ts/core/ram");
      const adapter = new RamAdapter({ user: "harness" }, config.alias);
      await adapter.initialize();
      return adapter;
    }
    const { FilesystemAdapter } = await import("@decaf-ts/core/fs");
    const adapter = new FilesystemAdapter(
      {
        user: "harness",
        rootDir: config.root,
        watch: config.watch,
      },
      config.alias
    );
    await adapter.initialize();
    return adapter;
  }

  /**
   * @description Drop cached persistence state before re-initializing
   * @summary Unregisters a self-owned adapter and clears every derived cache —
   * known sessions, the pending initializer, and the {@link lastSeq} sequence
   * cache — so the next adapter read rehydrates them from its own durable store.
   * @return {void}
   * @method
   * @memberOf SessionLogService
   */
  private releasePersistence(): void {
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.sessions = undefined;
    this.events = undefined;
    this.initializing = undefined;
    this.knownSessions.clear();
    this.lastSeq.clear();
  }

  private async persistSession(
    input: CreateSessionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const now = new Date();
    const sessionId = input.sessionId ?? crypto.randomUUID();
    const session = new Session({
      sessionId,
      title: input.title ?? "Untitled session",
      createdAt: now,
      updatedAt: now,
      model: input.model ?? "",
      status: input.status ?? "active",
    });
    try {
      const created = await this.sessions!.create(session, ...args);
      this.knownSessions.set(created.sessionId, created);
      return created;
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to create session "${sessionId}"`,
        "SessionCreateError"
      );
    }
  }

  private async ensureSession(
    sessionId: string,
    log: { verbose: (...args: any[]) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const known = this.knownSessions.get(sessionId);
    if (known) return known;
    try {
      const session = await this.sessions!.read(sessionId, ...args);
      this.knownSessions.set(sessionId, session);
      return session;
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        throw asHarnessError(
          error,
          `Failed to read session "${sessionId}"`,
          "SessionReadError"
        );
      }
      log.verbose(
        `Session "${sessionId}" not found; opening it on first append`
      );
      return this.persistSession({ sessionId }, ...args);
    }
  }

  private async requireSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const known = this.knownSessions.get(sessionId);
    if (known) return known;
    try {
      const session = await this.sessions!.read(sessionId, ...args);
      this.knownSessions.set(sessionId, session);
      return session;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new SessionNotFoundError(
          `Session "${sessionId}" was not found`
        );
      }
      throw asHarnessError(
        error,
        `Failed to read session "${sessionId}"`,
        "SessionReadError"
      );
    }
  }

  /**
   * @description Compute the next monotonic sequence for a session
   * @summary Returns `cached + 1` when {@link lastSeq} is warm. On a cache miss
   * it reads the highest persisted `seq` (or `-1` for an empty log), seeds the
   * cache with that value, and returns the following number. The cache is
   * advanced by {@link append} only after the event is persisted, so a failed
   * `create` leaves the number reusable.
   * @param {string} sessionId - the owning session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<number>} the next sequence, starting at 0.
   * @method
   * @memberOf SessionLogService
   */
  private async nextSeq(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    const cached = this.lastSeq.get(sessionId);
    if (cached !== undefined) return cached + 1;
    const tail = await this.events!.select()
      .where(Condition.attr<SessionEvent>("sessionId").eq(sessionId))
      .orderBy("seq", OrderDirection.DSC)
      .limit(1)
      .execute(...args);
    const [last] = tail as SessionEvent[];
    const lastSeq = last ? last.seq : -1;
    this.lastSeq.set(sessionId, lastSeq);
    return lastSeq + 1;
  }

  private enqueue<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(sessionId) ?? Promise.resolve();
    const result = previous.then(task, task);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(sessionId, tail);
    void tail.finally(() => {
      if (this.queues.get(sessionId) === tail) this.queues.delete(sessionId);
    });
    return result;
  }
}
