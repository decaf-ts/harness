import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import { asFsStore, claimRecord, loadRecords } from "../persistence/fsStore";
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
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import {
  asHarnessError,
  HarnessError,
  SessionNotFoundError,
} from "../../../shared/errors";
import {
  EventBus,
  SESSION_CHANGE_CHANNEL,
  SESSION_EVENT_CHANNEL,
  type SessionChange,
} from "../events/EventBus";
import { SESSION_TITLE_EVENT } from "./titles";
import {
  currentRequestIsFullDevice,
  currentRequestIsLimitedDevice,
} from "../context/device-origin";
import { assertDeviceMayWriteSession } from "../interaction/device-session-write";
import { notifySessionLive } from "./liveState";
import { DeletedSession, deletedSessionKey } from "./deleted-session";
import { sessionFolderName } from "./working-directory";
import {
  DELEGATED_SESSION_ORIGINS,
  deriveMessageFromEvent,
  SESSION_STATUSES,
  Session,
  SessionEvent,
  sessionEventTypes,
  withoutProviderReplay,
  type LlmMessage,
  type SessionOrchestration,
  type SessionRoom,
  type SessionStatus,
} from "../../../shared/session/models";
import {
  SESSION_END_SEED_EVENT,
  findRewindBoundary,
  type ForkBeforeMessageInput,
  type ForkSessionInput,
  type ForkSessionResult,
} from "./fork";
import {
  SessionDataService,
  type SessionProjectionChangeListener,
  type SessionProjectionDefinition,
  type SessionProjectionEventChangeListener,
  type SessionProjectionSnapshot,
  type SessionStateEntry,
  type SessionStateKeySelection,
  type SessionStateRegistration,
  type SessionStateSnapshot,
} from "./sessionData";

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

// bounds a conflict that no new sequence number solves
const MAX_SEQ_ATTEMPTS = 1_000;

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
 * @summary Fields are optional; a plain session leaves the lineage fields
 * unset, while a fork or rewind child records `parentSessionId`, `origin`, and
 * `inheritedEventCount` so its inherited prefix is identifiable.
 * @interface CreateSessionInput
 * @category Session
 */
export interface CreateSessionInput {
  /** Pre-assigned session id; a random UUID is used when omitted. */
  sessionId?: string;
  /** Session title. */
  title?: string;
  /** Model id the session runs. */
  model?: string;
  /** Provider id backing {@link model}. */
  provider?: string;
  /** Reasoning effort of the session; unset keeps the provider's default. */
  reasoningEffort?: string;
  /** Context project the session belongs to, when scoped to a project. */
  projectId?: string;
  /** Context workspace the session belongs to, when scoped to a workspace. */
  workspaceId?: string;
  /** Session-specific settings; omitted when the session has none. */
  settings?: Record<string, any>;
  /** Lifecycle status; defaults to `"active"`. */
  status?: SessionStatus;
  /** Source session this session was forked from, when it is a child. */
  parentSessionId?: string;
  /** Creation origin, for example `"fork"` or `"rewind"`. */
  origin?: string;
  /** Number of events inherited from the parent before the child's live writes. */
  inheritedEventCount?: number;
  /** Agent profile whose conversation this is, when one owns it. */
  agentProfileId?: string;
  /** Published agent revision frozen for this conversation (a main conversation refreshes it at each person message); absent is the draft. */
  agentRevision?: number;
  /** Task whose agent works in this conversation. */
  taskId?: string;
  /** Team whose lead this conversation is, when it is an orchestration. */
  orchestration?: SessionOrchestration;
  /** The one conversation of its agent with the person in this workspace. */
  agentMain?: boolean;
  /** What makes this conversation a room, when it is one. */
  room?: SessionRoom;
}

/**
 * @description Mutable session fields persisted through {@link SessionLogService.updateSession}
 * @summary Only the listed fields are replaced; an omitted field keeps its
 * stored value. Context fields are cleared by passing an empty value.
 * @interface UpdateSessionInput
 * @category Session
 */
export interface UpdateSessionInput {
  /** Replacement session title. */
  title?: string;
  /** Replacement model id the session runs. */
  model?: string;
  /** Replacement provider id backing {@link model}. */
  provider?: string;
  /** Replacement reasoning effort; pass an empty string to clear it. */
  reasoningEffort?: string;
  /** Replacement context project id; pass an empty string to clear it. */
  projectId?: string;
  /** Replacement context workspace id; pass an empty string to clear it. */
  workspaceId?: string;
  /** Replacement settings object, or `null` to remove stored settings. */
  settings?: Record<string, any> | null;
  /** Replacement lifecycle status. */
  status?: SessionStatus;
  /** Replacement agent revision this conversation runs on. */
  agentRevision?: number;
  /** Replacement task whose agent works in this conversation. */
  taskId?: string;
  /** Replacement room of the conversation; pass `null` to clear it. */
  room?: SessionRoom | null;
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
 * @description Reason a turn is aborted with when the server closes
 * @const SERVER_CLOSING
 * @category Session
 */
export const SERVER_CLOSING = "server closing";

/**
 * @description Append callback given to work running inside a session's append queue
 * @summary Persists one event without re-entering the queue; the event is
 * published after the queued work settles.
 */
export type SessionQueueAppend = (
  type: string,
  payload?: Record<string, any>
) => Promise<SessionEvent>;

/** Queue of the forks of a conversation, apart from its append queue. */
function forkQueue(sessionId: string): string {
  return `fork\u0000${sessionId}`;
}

/**
 * @description Append-only durable session log
 * @summary The harness' "model-visible means logged" boundary. Every durable
 * session event is appended with a monotonically increasing per-session
 * sequence, persisted through the decaf model stack, then broadcast live on the
 * `session/event` bus channel. The log never updates, replaces or deletes event
 * rows, also with another process writing the same data root; the one exception
 * is a conversation the user deletes for good (`SessionDeletionService`), which
 * goes whole through {@link SessionLogService.deleteSession}.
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
  /**
   * Durable events already read per session, kept in sequence order and
   * advanced by appends and foreign files so every reader of one log does not
   * rebuild the whole history from the adapter again.
   */
  private readonly eventCache = new Map<
    string,
    { events: SessionEvent[]; publicEvents?: SessionEvent[]; tableSize?: number }
  >();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly turnControllers = new Map<
    string,
    Map<AbortController, string | undefined>
  >();
  /** Keys of the closed conversations, read from disk; every write for one of them is refused. */
  private readonly closedSessions = new Set<string>();
  private closedRows?: ModelService<DeletedSession>;
  /** Conversations whose deletion runs, used to refuse a concurrent fork or child. */
  private readonly deletingSessions = new Set<string>();
  private readonly deletedSessionListeners = new Set<(sessionId: string) => void>();
  private dataService?: SessionDataService;
  private closing = false;

  constructor() {
    super();
  }

  /**
   * @description Lazily created session-data service backed by this log
   * @summary The returned {@link SessionDataService} loads headers through
   * `requireSession` and events through the same `harness-sessions` persistence,
   * so state folds and projections see exactly the durable log this service
   * appends. `append` drives this service before broadcasting `session/event`,
   * and registrations made here are shared by every caller of the getter.
   * @return {SessionDataService} the process-wide data service for this log.
   * @memberOf SessionLogService
   */
  get sessionData(): SessionDataService {
    if (!this.dataService) {
      this.dataService = new SessionDataService({
        load: async (sessionId) => {
          const session = await this.requireSession(sessionId);
          await this.loadForeignEvents(sessionId);
          return {
            session,
            events: withoutProviderReplay(
              (await this.events!
                .select()
                .where(Condition.attr<SessionEvent>("sessionId").eq(sessionId))
                .orderBy("seq", OrderDirection.ASC)
                .execute()) as SessionEvent[]
            ),
          };
        },
        fork: (input: ForkSessionInput) => this.forkSession(input),
      });
    }
    return this.dataService;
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
    this.closing = false;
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
    this.notifySessionChange(this.changeOf(session, { type: "created" }));
    log.info(`Created harness session "${session.sessionId}"`);
    return session;
  }

  /**
   * @description Subscribe to conversations deleted for good
   * @summary Called after the events, the row and the cached state of the
   * conversation are gone. Update sources use it to tell a page that follows
   * the conversation to stop.
   * @param {function(string): void} listener - called with the deleted session id.
   * @return {function(): void} an idempotent disposer.
   * @method
   * @memberOf SessionLogService
   */
  onSessionDeleted(listener: (sessionId: string) => void): () => void {
    this.deletedSessionListeners.add(listener);
    return () => {
      this.deletedSessionListeners.delete(listener);
    };
  }

  /**
   * @description Mark a conversation as being deleted
   * @summary Called by {@link SessionDeletionService} before it archives the
   * conversation. From then on a new turn, a new fork of it, a new conversation
   * it would delegate to, and a new conversation with the same session folder are
   * refused; a fork that already runs is waited for, so its copy is whole.
   * @param {string} sessionId - conversation being deleted.
   * @return {Promise<function(): void>} a disposer that clears the mark when the attempt settles.
   * @method
   * @memberOf SessionLogService
   */
  async markDeleting(sessionId: string): Promise<() => void> {
    this.assertSessionId(sessionId);
    this.deletingSessions.add(sessionId);
    await this.queues.get(forkQueue(sessionId));
    return () => {
      this.deletingSessions.delete(sessionId);
    };
  }

  /**
   * @description Close a conversation for every later write, also after a restart
   * @summary Stores the {@link DeletedSession} key of the id before anything of
   * the conversation is removed; its rows can still be read until they leave.
   * @param {string} sessionId - conversation to close.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @method
   * @memberOf SessionLogService
   */
  async closeSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "closeSession", true)).for(
      this.closeSession
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const id = deletedSessionKey(sessionId);
    if (this.closedSessions.has(id)) return;
    try {
      await this.closedRows!.create(new DeletedSession({ id }), ...args);
    } catch (error: unknown) {
      // Another server of the same data root closed it.
      if (!(error instanceof ConflictError)) throw error;
    }
    this.closedSessions.add(id);
    log.debug(`Closed session "${sessionId}"`);
  }

  private assertNotDeleting(sessionId: string): void {
    if (this.deletingSessions.has(sessionId)) {
      throw new HarnessError(
        `Session "${sessionId}" is being deleted`,
        "SessionDeletingError",
        409
      );
    }
  }

  /**
   * @description Delete one conversation for good
   * @summary Closes the id first ({@link closeSession}): later appends, queued
   * work and creates for it raise `SessionNotFoundError`. Then, inside the
   * conversation's append queue, reads what another process wrote, removes
   * every event of the conversation from the adapter in parallel groups of
   * five hundred that let the event loop breathe, then removes the session row
   * last; finally drops the in-memory caches (known sessions, sequence cache,
   * event cache, queue, turn controllers and session data views) and tells
   * listeners. A repeated call after a partial failure finishes the remaining
   * events and row.
   * @param {string} sessionId - conversation to delete.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<{ sessionId: string; events: number }>} the deleted id and
   * how many events were removed.
   * @method
   * @memberOf SessionLogService
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ sessionId: string; events: number }> {
    const { log } = (await this.logCtx(args, "deleteSession", true)).for(
      this.deleteSession
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    await assertDeviceMayWriteSession(sessionId);
    await this.closeSession(sessionId, ...args);
    const result = await this.enqueue(sessionId, async () => {
      await this.loadForeignEvents(sessionId);
      const rows = (await this.events!
        .select()
        .where(Condition.attr<SessionEvent>("sessionId").eq(sessionId))
        .orderBy("seq", OrderDirection.ASC)
        .execute(...args)) as SessionEvent[];
      const ids = rows.map((row) => row.id);
      const group = 500;
      for (let index = 0; index < ids.length; index += group) {
        await Promise.all(
          ids.slice(index, index + group).map(async (id) => {
            try {
              await this.events!.delete(id, ...args);
            } catch (error: unknown) {
              if (!(error instanceof NotFoundError)) throw error;
            }
          })
        );
        if (index + group < ids.length) {
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
      try {
        await this.sessions!.delete(sessionId, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
      this.knownSessions.delete(sessionId);
      this.lastSeq.delete(sessionId);
      this.eventCache.delete(sessionId);
      this.queues.delete(sessionId);
      this.turnControllers.delete(sessionId);
      this.dataService?.invalidate(sessionId);
      log.info(`Deleted session "${sessionId}"`, { events: ids.length });
      for (const listener of [...this.deletedSessionListeners]) {
        try {
          listener(sessionId);
        } catch {
          // A listener must not undo or block the deletion.
        }
      }
      return { sessionId, events: ids.length };
    });
    return result;
  }

  /** Build one session-change payload, copying the row scope when known. */
  private changeOf(
    session: Session,
    change: Omit<SessionChange, "sessionId" | "workspaceId" | "parentSessionId" | "origin">
  ): SessionChange {
    return {
      ...change,
      sessionId: session.sessionId,
      ...(session.workspaceId ? { workspaceId: session.workspaceId } : {}),
      ...(session.parentSessionId
        ? { parentSessionId: session.parentSessionId }
        : {}),
      ...(session.origin ? { origin: session.origin } : {}),
    };
  }

  /** Publish a session-change notification without blocking the caller. */
  private notifySessionChange(change: SessionChange): void {
    try {
      void this.bus
        ?.dispatch(SESSION_CHANGE_CHANNEL, change)
        .catch(() => undefined);
    } catch {
      // Event publication is best-effort; the session row is already persisted.
    }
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
    const sessions = (await this.sessions!
      .select()
      .orderBy("createdAt", OrderDirection.DSC)
      .execute(...args)) as Session[];
    log.debug(`Listed ${sessions.length} harness session(s)`);
    return sessions;
  }

  /**
   * @description Replace mutable session fields
   * @summary Persists the merged row with merge-on-update disabled so a
   * cleared context or settings value is durably removed instead of being
   * merged back from the stored row. The in-memory session cache is refreshed
   * on success. The row is read and written inside the queue of the session, so two
   * changes at the same time never undo each other.
   * @param {string} sessionId - the session to update.
   * @param {UpdateSessionInput} patch - the fields to replace.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Session>} the updated session.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionLogService
   */
  async updateSession(
    sessionId: string,
    patch: UpdateSessionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "updateSession", true)).for(
      this.updateSession
    );
    await this.ensureReady();
    this.assertSessionId(sessionId);
    await this.assertDeviceMayWrite(sessionId);
    const updated = await this.enqueue(sessionId, () =>
      this.writeSession(sessionId, patch, ...args)
    );
    log.debug(`Updated harness session "${sessionId}"`);
    return updated;
  }

  /**
   * @description Says that a session was used now, with no other change
   * @summary Moves `updatedAt`, which orders the lists and is what makes a session old.
   * @param {string} sessionId - the session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Session>} the updated session.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @method
   * @memberOf SessionLogService
   */
  async touchSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "touchSession", true)).for(this.touchSession);
    await this.ensureReady();
    this.assertSessionId(sessionId);
    const updated = await this.enqueue(sessionId, () => this.writeSession(sessionId, {}, ...args));
    log.debug(`Session "${sessionId}" used now`);
    return updated;
  }

  /**
   * @description Conversations with nothing newer than a moment, the oldest first
   * @summary Neither the row nor an event is newer: a message does not always move the row. A conversation with no
   * message counts by its row. Archived rows and delegated sessions, which no list shows, are left out.
   * @param {number} before - the moment, in milliseconds.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<string[]>} their ids.
   * @method
   * @memberOf SessionLogService
   */
  async idleSessions(
    before: number,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const { log } = (await this.logCtx(args, "idleSessions", true)).for(this.idleSessions);
    await this.ensureReady();
    const rows = (await this.sessions!.select()
      .where(
        Condition.attr<Session>("updatedAt")
          .lt(new Date(before))
          .and(Condition.attr<Session>("status").eq("active"))
      )
      .orderBy("updatedAt", OrderDirection.ASC)
      .execute(...args)) as Session[];
    if (!rows.length) return [];
    // One read of the events for all of them, and not one for each.
    const recent = (await this.events!.select(["sessionId"])
      .where(Condition.attr<SessionEvent>("ts").gte(before))
      .execute(...args)) as Pick<SessionEvent, "sessionId">[];
    const used = new Set(recent.map(({ sessionId }) => sessionId));
    const idle = rows.filter(
      ({ sessionId, origin }) => !used.has(sessionId) && !DELEGATED_SESSION_ORIGINS.has(origin ?? "")
    );
    log.debug(`${idle.length} idle session(s)`);
    return idle.map(({ sessionId }) => sessionId);
  }

  /**
   * @description Whether one conversation has nothing newer than a moment, read again now
   * @summary The rule of {@link SessionLogService.idleSessions} for one conversation: its row is older than the
   * moment, its status is active and no event of it is at or after the moment.
   * @param {string} sessionId - the session.
   * @param {number} before - the moment, in milliseconds.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<boolean>} whether it is idle before the moment.
   * @method
   * @memberOf SessionLogService
   */
  async isIdleBefore(
    sessionId: string,
    before: number,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = (await this.logCtx(args, "isIdleBefore", true)).for(this.isIdleBefore);
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const rows = (await this.sessions!.select()
      .where(
        Condition.attr<Session>("sessionId")
          .eq(sessionId)
          .and(Condition.attr<Session>("updatedAt").lt(new Date(before)))
          .and(Condition.attr<Session>("status").eq("active"))
      )
      .limit(1)
      .execute(...args)) as Session[];
    if (!rows.length) return false;
    const recent = (await this.events!.select(["sessionId"])
      .where(
        Condition.attr<SessionEvent>("sessionId")
          .eq(sessionId)
          .and(Condition.attr<SessionEvent>("ts").gte(before))
      )
      .limit(1)
      .execute(...args)) as Pick<SessionEvent, "sessionId">[];
    log.debug(`${sessionId} ${recent.length ? "is not" : "is"} idle before ${before}`);
    return recent.length === 0;
  }

  /** Reads the row, joins the patch and stores it; only for a task of the session queue. */
  private async writeSession(
    sessionId: string,
    patch: UpdateSessionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const current = await this.requireSession(sessionId, ...args);
    if (!patch || typeof patch !== "object") {
      throw new HarnessError("A session update request is required");
    }
    const next = new Session({
      ...current,
      title: patch.title === undefined ? current.title : patch.title,
      model: patch.model === undefined ? current.model : patch.model,
      provider:
        patch.provider === undefined ? current.provider : patch.provider,
      reasoningEffort:
        patch.reasoningEffort === undefined
          ? current.reasoningEffort
          : patch.reasoningEffort || undefined,
      projectId:
        patch.projectId === undefined ? current.projectId : patch.projectId,
      workspaceId:
        patch.workspaceId === undefined
          ? current.workspaceId
          : patch.workspaceId,
      settings:
        patch.settings === undefined
          ? current.settings
          : patch.settings === null
            ? undefined
            : patch.settings,
      status: patch.status === undefined ? current.status : patch.status,
      agentRevision:
        patch.agentRevision === undefined
          ? current.agentRevision
          : patch.agentRevision,
      taskId: patch.taskId === undefined ? current.taskId : patch.taskId,
      room:
        patch.room === undefined
          ? current.room
          : patch.room === null
            ? undefined
            : patch.room,
      updatedAt: new Date(),
    });
    try {
      const updated = await this.sessions!.repo
        .override({ mergeForUpdate: false })
        .update(next, ...args);
      this.knownSessions.set(updated.sessionId, updated);
      const archived = patch.status === "archived" && current.status !== "archived";
      this.notifySessionChange(
        this.changeOf(updated, {
          type: archived ? "removed" : "updated",
          ...(patch.title !== undefined && patch.title !== current.title
            ? { titleChanged: true }
            : {}),
        })
      );
      return updated as Session;
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        `Failed to update session "${sessionId}"`,
        "SessionUpdateError"
      );
    }
  }

  /**
   * @description Refuse a remote device write in a conversation left in full mode
   * @summary A conversation deleted for good, or being removed, is refused with
   * `404` for everybody. The single rule for conversation writes: the session log owns it,
   * every append, queued mutation, row update and rewind calls it, and the
   * synchronous entry points (message, command, goal, action, answer, resume
   * and job) call it before their side effects. The visitor comes from the
   * request context, or from an explicit device flag where the caller knows it.
   * An owner that stores a row for a conversation calls it before the write.
   * A fork is not a write of the source and stays allowed: the child starts
   * within the device limit.
   * @param {string} sessionId - conversation about to be written.
   * @param {boolean} [device=false] - true when the caller knows it is a device.
   * @return {Promise<void>} resolves when the write is allowed.
   * @throws {SessionNotFoundError} `404` when the conversation was deleted.
   * @throws {ComputerOnlyError} 403 in plain words when the conversation is in full mode.
   * @method
   * @memberOf SessionLogService
   */
  async assertDeviceMayWrite(
    sessionId: string,
    device = false
  ): Promise<void> {
    this.assertSessionId(sessionId);
    await this.ensureReady();
    this.assertNotDeleted(sessionId);
    await assertDeviceMayWriteSession(sessionId, device);
  }

  /**
   * @description Append one durable event to a session log
   * @summary Requires an existing conversation (a missing or deleted id throws
   * `SessionNotFoundError` 404; an append never opens one), assigns the next
   * monotonic sequence, persists the event as `${sessionId}:${seq}`, and publishes it live
   * on the `session/event` channel. Appends are serialized per session; a
   * sequence already taken by another writer is read again and skipped. After a
   * successful persist the in-memory {@link lastSeq} cache is advanced so later
   * appends skip the tail query. A `session/title` event also copies its
   * normalized title onto the stored session row so reading the row returns the
   * rename. When any state or projection is registered, the
   * event is driven through {@link sessionData} before the live
   * `session/event` dispatch, so folds and projection listeners observe the event
   * before external subscribers do; a drive failure is logged and never prevents
   * the broadcast.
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
    this.validateAppend(type, payload);
    await this.ensureReady();
    await this.assertDeviceMayWrite(sessionId);

    const event = await this.enqueue(sessionId, async () => {
      await this.ensureSession(sessionId, log, ...args);
      return this.appendQueued(sessionId, type, payload, log, ...args);
    });
    return this.publishSessionEvent(event, log, ...args);
  }

  /**
   * @description Run work inside the session's serialized append queue
   * @summary Reads and appends made inside `task` cannot interleave with any
   * other append to the same session: a goal check and its continuation
   * message, or a goal read and its `goal/change` mutation, stay atomic. The
   * callback's `append` persists an event without re-entering the queue; the
   * events it stored are driven and published after the queued work settles.
   * @param {string} sessionId - the session whose queue to hold.
   * @param {function(SessionQueueAppend): Promise<T>} task - queued work; call its `append` to store events.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<T>} the value returned by `task`.
   * @throws {SessionNotFoundError} `404` when the conversation does not exist or
   * was deleted.
   * @method
   * @memberOf SessionLogService
   */
  async runInAppendQueue<T>(
    sessionId: string,
    task: (append: SessionQueueAppend) => Promise<T>,
    ...args: MaybeContextualArg<any>
  ): Promise<T> {
    const { log } = (await this.logCtx(args, "runInAppendQueue", true)).for(
      this.runInAppendQueue
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    await this.assertDeviceMayWrite(sessionId);
    const appended: SessionEvent[] = [];
    let taskError: unknown;
    let result: T | undefined;
    try {
      result = await this.enqueue(sessionId, async () => {
        await this.ensureSession(sessionId, log, ...args);
        return task(async (type, payload = {}) => {
          this.validateAppend(type, payload);
          const event = await this.appendQueued(
            sessionId,
            type,
            payload,
            log,
            ...args
          );
          appended.push(event);
          return event;
        });
      });
    } catch (error: unknown) {
      taskError = error;
    }
    for (const event of appended) {
      try {
        await this.publishSessionEvent(event, log, ...args);
      } catch (error: unknown) {
        if (taskError === undefined) taskError = error;
      }
    }
    if (taskError !== undefined) throw taskError;
    return result as T;
  }

  private validateAppend(
    type: string,
    payload: Record<string, any>
  ): void {
    if (!type) {
      throw new HarnessError("Cannot append a session event without a type");
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new HarnessError(
        `Session event "${type}" payload must be an object`
      );
    }
  }

  private async appendQueued(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    log: {
      verbose: (message: string) => void;
      warn: (message: string, error?: unknown) => void;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent> {
    // another writer may hold the number this process thinks is next
    for (let attempt = 1; ; attempt += 1) {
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
        const created = await this.createEvent(candidate, ...args);
        this.lastSeq.set(sessionId, seq);
        if (type === SESSION_TITLE_EVENT) {
          await this.copyTitle(sessionId, payload.title, log, ...args);
        } else if (type === "user/message") {
          await this.markUsed(sessionId, log, ...args);
        }
        return created;
      } catch (error) {
        if (error instanceof ConflictError && attempt < MAX_SEQ_ATTEMPTS) {
          await this.skipTakenSeq(sessionId, seq, ...args);
          continue;
        }
        throw asHarnessError(
          error,
          `Failed to append "${type}" to session "${sessionId}"`,
          "SessionAppendError"
        );
      }
    }
  }

  private async publishSessionEvent(
    event: SessionEvent,
    log: {
      debug: (message: string) => void;
      info: (message: string) => void;
      warn: (message: string, error?: unknown) => void;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent> {
    if (!sessionEventTypes.has(event.type)) {
      log.debug(
        `Event type "${event.type}" is not registered; plugins may extend the registry`
      );
    }
    log.info(`Appended session event "${event.id}"`);
    // What leaves this service never carries the signed reasoning of a provider.
    const published = withoutProviderReplay(event);
    if (this.dataService?.hasRegistrations()) {
      try {
        await this.dataService.drive(event.sessionId, published);
      } catch (error) {
        log.warn(
          `Failed to drive session data for "${event.sessionId}": ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    await this.bus.dispatch(SESSION_EVENT_CHANNEL, published, ...args);
    return published;
  }

  /** A message of the person is the last use of the conversation: the lists put it first. A failure never holds the message. */
  private async markUsed(
    sessionId: string,
    log: { warn: (message: string) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.writeSession(sessionId, {}, ...args);
    } catch (error: unknown) {
      log.warn(`Could not move the date of session "${sessionId}": ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Copies the title of an event onto the stored session row, so a read through the row route (and
   * a fork copying its source) sees the rename. The event stays the durable source of truth. Only
   * for a task of the session queue, where the copies keep the order of the log.
   */
  private async copyTitle(
    sessionId: string,
    title: unknown,
    log: { warn: (message: string) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof title !== "string" || title.length === 0) return;
    try {
      const row = await this.requireSession(sessionId, ...args);
      if (row.title !== title) {
        await this.writeSession(sessionId, { title }, ...args);
      }
    } catch (error) {
      log.warn(
        `Could not sync the session row title for "${sessionId}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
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
    const stored = await this.storedEvents(sessionId, ...args);
    const entry = this.eventCache.get(sessionId);
    if (entry) {
      const publicEvents = entry.publicEvents ?? [];
      while (publicEvents.length < entry.events.length) {
        publicEvents.push(
          withoutProviderReplay(entry.events[publicEvents.length])
        );
      }
      entry.publicEvents = publicEvents;
      return publicEvents.slice();
    }
    return withoutProviderReplay(stored);
  }

  /**
   * @description Read the last user message of a session from its stored log
   * @summary Queries only the tail of the log for the event of type `user/message`
   * with the highest `seq`, without loading the rest of the history. Loads the
   * rows another process appended to the fs store before the query.
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEvent | undefined>} the last user message, or `undefined`.
   * @throws {SessionNotFoundError} when no session row exists.
   * @method
   * @memberOf SessionLogService
   */
  async lastUserMessage(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent | undefined> {
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const pending = this.queues.get(sessionId);
    if (pending) await pending;
    await this.requireSession(sessionId, ...args);
    await this.loadForeignEvents(sessionId);
    const rows = (await this.events!
      .select()
      .where(
        Condition.attr<SessionEvent>("sessionId")
          .eq(sessionId)
          .and(Condition.attr<SessionEvent>("type").eq("user/message"))
      )
      .orderBy("seq", OrderDirection.DSC)
      .limit(1)
      .execute(...args)) as SessionEvent[];
    return rows[0];
  }

  /**
   * @description Read the events of a session as they are stored
   * @summary Includes the signed reasoning of the providers, so it is only for the model
   * history and for a fork. Everything else reads {@link SessionLogService.history}.
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionEvent[]>} events ordered by ascending `seq`.
   * @throws {SessionNotFoundError} when no session row exists.
   * @method
   * @memberOf SessionLogService
   */
  private async storedEvents(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[]> {
    const { log } = (await this.logCtx(args, "storedEvents", true)).for(
      this.storedEvents
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    await this.requireSession(sessionId, ...args);
    await this.loadForeignEvents(sessionId);
    const entry = this.eventCache.get(sessionId);
    if (entry) {
      const fresh = await this.freshEvents(sessionId, entry, ...args);
      if (fresh === null) {
        this.eventCache.delete(sessionId);
      } else {
        const current = this.eventCache.get(sessionId);
        if (current) {
          this.mergeFreshEvents(current, fresh);
          log.debug(`Read ${current.events.length} event(s) for session "${sessionId}"`);
          return current.events.slice();
        }
      }
    }
    const tableSize = this.eventTable()?.size;
    const events = await this.events!.select()
      .where(Condition.attr<SessionEvent>("sessionId").eq(sessionId))
      .orderBy("seq", OrderDirection.ASC)
      .execute(...args);
    this.eventCache.set(sessionId, {
      events: events as SessionEvent[],
      tableSize,
    });
    log.debug(`Read ${events.length} event(s) for session "${sessionId}"`);
    return events as SessionEvent[];
  }

  private eventTable(): Map<unknown, unknown> | undefined {
    return (
      this.adapter as unknown as {
        client?: Map<string, Map<unknown, unknown>>;
      }
    )?.client?.get(Model.tableName(SessionEvent));
  }

  /**
   * Read only the events another writer appended after the cached tail. The
   * adapter's in-memory table tells whether anything changed since the last
   * look and whether the cached tail still exists; `null` asks for a full reload
   * when the cached tail is gone, or when the table holds a different number of
   * rows up to the tail than the cache (a row written below the tail, or a
   * duplicate, must not hide behind a max-sequence scan).
   */
  private async freshEvents(
    sessionId: string,
    entry: { events: SessionEvent[]; tableSize?: number },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[] | null> {
    const table = this.eventTable();
    if (!table) return [];
    const cached = entry.events;
    const tail = cached.length > 0 ? cached[cached.length - 1].seq : -1;
    if (tail >= 0 && !table.has(`${sessionId}:${tail}`)) return null;
    if (entry.tableSize === table.size) return [];
    entry.tableSize = table.size;
    let max = tail;
    let rowsUpToTail = 0;
    const prefix = `${sessionId}:`;
    for (const key of table.keys()) {
      if (typeof key !== "string" || !key.startsWith(prefix)) continue;
      const seq = Number(key.slice(prefix.length));
      if (!Number.isSafeInteger(seq)) continue;
      if (seq <= tail) rowsUpToTail += 1;
      else if (seq > max) max = seq;
    }
    if (rowsUpToTail !== cached.length) return null;
    if (max <= tail) return [];
    const fresh = await this.events!.select()
      .where(
        Condition.attr<SessionEvent>("sessionId")
          .eq(sessionId)
          .and(Condition.attr<SessionEvent>("seq").gt(tail))
      )
      .orderBy("seq", OrderDirection.ASC)
      .execute(...args);
    return fresh as SessionEvent[];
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
    const events = await this.storedEvents(sessionId, ...args);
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
   * @description Register an in-memory state fold on the session data layer
   * @summary Convenience delegation to {@link sessionData}; the fold advances on
   * every later `append` for every open session. The returned disposer is
   * idempotent.
   * @template S The state value type produced by the fold.
   * @param {SessionStateRegistration} registration - the state definition plus optional persisted form.
   * @return {function(): void} an idempotent release disposer.
   * @method
   * @memberOf SessionLogService
   */
  registerState<S>(
    registration: SessionStateRegistration<string, S>
  ): () => void {
    return this.sessionData.registerState(registration);
  }

  /**
   * @description Register a client-visible projection on the session data layer
   * @summary Convenience delegation to {@link sessionData}. A projection with a
   * wire publishes changes on `append`; a host-only projection folds and
   * checkpoints without publishing.
   * @template S The state value type produced by the fold.
   * @param {SessionProjectionDefinition} definition - the projection fold plus durable form and optional wire.
   * @return {function(): void} an idempotent release disposer.
   * @method
   * @memberOf SessionLogService
   */
  registerProjection<S>(
    definition: SessionProjectionDefinition<string, S>
  ): () => void {
    return this.sessionData.registerProjection(definition);
  }

  /**
   * @description Subscribe to per-unit projection changes caused by appends
   * @param {SessionProjectionChangeListener} listener - receives one change per changed unit.
   * @return {function(): void} an idempotent unsubscribe disposer.
   * @method
   * @memberOf SessionLogService
   */
  onProjectionChanged(listener: SessionProjectionChangeListener): () => void {
    return this.sessionData.onChanged(listener);
  }

  /**
   * @description Subscribe to one combined projection change per driven event
   * @param {SessionProjectionEventChangeListener} listener - receives the per-event batch.
   * @return {function(): void} an idempotent unsubscribe disposer.
   * @method
   * @memberOf SessionLogService
   */
  onProjectionEventChanged(
    listener: SessionProjectionEventChangeListener
  ): () => void {
    return this.sessionData.onEventChanged(listener);
  }

  /**
   * @description Read one registered state for a session
   * @summary Validates the id, ensures persistence is ready, then reads through
   * {@link sessionData}, which folds the key to the log watermark first.
   * @param {string} sessionId - the session to read.
   * @param {string} key - the state key.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionStateEntry | undefined>} the value and metadata, or
   * `undefined` when the key was never registered.
   * @method
   * @memberOf SessionLogService
   */
  async getState(
    sessionId: string,
    key: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionStateEntry<unknown> | undefined> {
    const { log } = (await this.logCtx(args, "getState", true)).for(
      this.getState
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const entry = await this.sessionData.getState(sessionId, key);
    log.debug(
      `Read session state "${key}" for session "${sessionId}"${
        entry ? "" : " (unregistered)"
      }`
    );
    return entry;
  }

  /**
   * @description Read several registered states for a session as one snapshot
   * @param {string} sessionId - the session to read.
   * @param {SessionStateKeySelection} [keys] - optional key filter; all registered keys when omitted.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionStateSnapshot>} the values, per-key metadata, and any first error.
   * @method
   * @memberOf SessionLogService
   */
  async getStates(
    sessionId: string,
    keys?: SessionStateKeySelection,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionStateSnapshot> {
    const { log } = (await this.logCtx(args, "getStates", true)).for(
      this.getStates
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const snapshot = await this.sessionData.getStates(sessionId, keys);
    log.debug(
      `Read ${Object.keys(snapshot.states).length} session state(s) at seq ${snapshot.asOfSeq} for session "${sessionId}"`
    );
    return snapshot;
  }

  /**
   * @description Read the client-visible projections for a session
   * @summary Returns only client-visible units in `values`, with metadata for
   * every registered unit, at the current log watermark.
   * @param {string} sessionId - the session to read.
   * @param {SessionStateKeySelection} [keys] - optional key filter; all registered keys when omitted.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionProjectionSnapshot>} client values, metadata, and any first error.
   * @method
   * @memberOf SessionLogService
   */
  async getProjections(
    sessionId: string,
    keys?: SessionStateKeySelection,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionProjectionSnapshot> {
    const { log } = (await this.logCtx(args, "getProjections", true)).for(
      this.getProjections
    );
    this.assertSessionId(sessionId);
    await this.ensureReady();
    const snapshot = await this.sessionData.getProjections(sessionId, keys);
    log.debug(
      `Read ${Object.keys(snapshot.values).length} projection(s) at seq ${snapshot.asOfSeq} for session "${sessionId}"`
    );
    return snapshot;
  }

  /**
   * @description Fork a session at an inclusive durable boundary
   * @summary Copies the source prefix `[0..boundarySeq]` into a child, appends
   * a `session/end-seed` boundary at the first live seq, and records child
   * lineage (`parentSessionId`, `origin`, `inheritedEventCount`). A new child
   * inherits the source's `workspaceId`/`projectId` scope. The source
   * log is never modified, so it stays readable. A caller that retries with an
   * already-written `childSessionId` receives the existing child and any
   * missing prefix/seed events are filled in, making a retry idempotent.
   * @param {ForkSessionInput} input - source id, boundary, and optional child lineage.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<ForkSessionResult>} the child session plus fork diagnostics.
   * @throws {HarnessError} `400` for an invalid source id or boundary, `409`
   * when the boundary seq does not exist or the source is being deleted.
   * @method
   * @memberOf SessionLogService
   */
  async forkSession(
    input: ForkSessionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<ForkSessionResult> {
    const { log } = (await this.logCtx(args, "forkSession", true)).for(
      this.forkSession
    );
    const sourceSessionId = input?.sourceSessionId;
    this.assertSessionId(sourceSessionId);
    // One fork of a source at a time, so a deletion can wait for the copy.
    return this.enqueue(forkQueue(sourceSessionId), () =>
      this.copyFork(input, log, ...args)
    );
  }

  private async copyFork(
    input: ForkSessionInput,
    log: { info: (message: string) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<ForkSessionResult> {
    const sourceSessionId = input.sourceSessionId;
    if (
      !Number.isInteger(input?.boundarySeq) ||
      input.boundarySeq < 0
    ) {
      throw new HarnessError(
        "A fork boundary must be a non-negative integer sequence",
        "SessionForkError",
        400
      );
    }
    await this.ensureReady();
    this.assertNotDeleted(sourceSessionId);
    this.assertNotDeleting(sourceSessionId);
    const source = await this.requireSession(sourceSessionId, ...args);
    const events = await this.storedEvents(sourceSessionId, ...args);
    const boundaryEvent = events.find(
      (event) => event.seq === input.boundarySeq
    );
    if (!boundaryEvent) {
      throw new HarnessError(
        `Session "${sourceSessionId}" has no event at seq ${input.boundarySeq}`,
        "SessionForkError",
        409
      );
    }
    const prefix = events.filter((event) => event.seq <= input.boundarySeq);
    const childId = input.childSessionId ?? crypto.randomUUID();
    const existing = await this.readExistingSession(childId, ...args);
    if (existing) {
      const inheritedEventCount = existing.inheritedEventCount ?? prefix.length;
      await this.completeForkPrefix(
        childId,
        prefix,
        sourceSessionId,
        input.boundarySeq,
        ...args
      );
      log.info(
        `Fork of session "${sourceSessionId}" reused child "${childId}"`
      );
      return {
        session: existing,
        childSessionId: existing.sessionId,
        sourceSessionId,
        boundarySeq: inheritedEventCount - 1,
        inheritedEventCount,
        seedSeq: inheritedEventCount,
        reused: true,
      };
    }

    let child: Session;
    try {
      child = await this.persistSession(
        {
          sessionId: childId,
          title: input.title ?? source.title,
          model: source.model,
          provider: source.provider,
          reasoningEffort: source.reasoningEffort,
          projectId: source.projectId,
          workspaceId: source.workspaceId,
          status: "active",
          parentSessionId: input.parentSessionId ?? sourceSessionId,
          origin: input.origin ?? "fork",
          inheritedEventCount: prefix.length,
          ...(source.agentProfileId
            ? { agentProfileId: source.agentProfileId }
            : {}),
          ...(source.agentRevision !== undefined
            ? { agentRevision: source.agentRevision }
            : {}),
          ...((input.origin ?? "fork") === "rewind" && source.orchestration
            ? { orchestration: source.orchestration }
            : {}),
          ...((input.origin ?? "fork") === "rewind" && source.agentMain
            ? { agentMain: source.agentMain }
            : {}),
          ...(source.room ? { room: source.room } : {}),
        },
        ...args
      );
    } catch (error) {
      // A concurrent creator may have won the id race; reuse its child.
      const raced = await this.readExistingSession(childId, ...args);
      if (!raced) throw error;
      child = raced;
    }

    const seedSeq = prefix.length;
    await this.completeForkPrefix(
      childId,
      prefix,
      sourceSessionId,
      input.boundarySeq,
      ...args
    );
    this.notifySessionChange(this.changeOf(child, { type: "created" }));

    log.info(
      `Forked session "${sourceSessionId}" into "${childId}" at seq ${input.boundarySeq}`
    );
    return {
      session: child,
      childSessionId: childId,
      sourceSessionId,
      boundarySeq: input.boundarySeq,
      inheritedEventCount: prefix.length,
      seedSeq,
      reused: false,
    };
  }

  // Copy any missing prefix events and the seed boundary into a child. Safe to
  // run on an existing fully-written child (a retry): present events are kept,
  // missing ones are appended, and the sequence cache advances to the true tail.
  private async completeForkPrefix(
    childId: string,
    prefix: SessionEvent[],
    sourceSessionId: string,
    boundarySeq: number,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const seedSeq = prefix.length;
    this.eventCache.delete(childId);
    await this.enqueue(childId, async () => {
      const existing = (await this.events!.select()
        .where(Condition.attr<SessionEvent>("sessionId").eq(childId))
        .orderBy("seq", OrderDirection.ASC)
        .execute(...args)) as SessionEvent[];
      const present = new Set(existing.map((event) => event.seq));
      for (let index = 0; index < prefix.length; index += 1) {
        if (present.has(index)) continue;
        const sourceEvent = prefix[index];
        const copied = new SessionEvent({
          id: `${childId}:${index}`,
          sessionId: childId,
          seq: index,
          type: sourceEvent.type,
          payload: structuredClone(sourceEvent.payload ?? {}),
          ts: sourceEvent.ts,
        });
        try {
          await this.events!.create(copied, ...args);
        } catch (error) {
          throw asHarnessError(
            error,
            `Failed to copy event ${sourceEvent.seq} into session "${childId}"`,
            "SessionForkError"
          );
        }
      }
      if (!present.has(seedSeq)) {
        const seed = new SessionEvent({
          id: `${childId}:${seedSeq}`,
          sessionId: childId,
          seq: seedSeq,
          type: SESSION_END_SEED_EVENT,
          payload: {
            inherited: true,
            sourceSessionId,
            boundarySeq,
            inheritedEventCount: prefix.length,
          },
          ts: Date.now(),
        });
        try {
          await this.events!.create(seed, ...args);
        } catch (error) {
          throw asHarnessError(
            error,
            `Failed to write the seed boundary for session "${childId}"`,
            "SessionForkError"
          );
        }
      }
      const tail = Math.max(
        seedSeq,
        ...existing.map((event) => event.seq)
      );
      this.lastSeq.set(childId, tail);
      this.eventCache.delete(childId);
    });
  }

  /**
   * @description Fork a session at the completed-turn boundary before a message
   * @summary Resolves the inclusive boundary with {@link findRewindBoundary},
   * delegates the copy to {@link forkSession} with `origin: "rewind"`, and, by
   * default, aborts turns still running on the source once the copy exists so
   * their work never continues in the archived source. Aborting twice is a
   * no-op, and a reused child leaves the source turns running.
   * @param {ForkBeforeMessageInput} input - source id, retracted message id, and lineage.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<ForkSessionResult>} the child session plus fork diagnostics.
   * @throws {HarnessError} `400` for a missing source/message id, `409` when
   * there is no completed turn before the message.
   * @method
   * @memberOf SessionLogService
   */
  async forkBeforeMessage(
    input: ForkBeforeMessageInput,
    ...args: MaybeContextualArg<any>
  ): Promise<ForkSessionResult> {
    const sourceSessionId = input?.sourceSessionId;
    this.assertSessionId(sourceSessionId);
    if (
      !input?.retractedUserMessageId ||
      typeof input.retractedUserMessageId !== "string"
    ) {
      throw new HarnessError(
        "A rewind requires the retracted user message id",
        "ValidationError",
        400
      );
    }
    await this.ensureReady();
    await this.assertDeviceMayWrite(sourceSessionId);
    const events = await this.history(sourceSessionId, ...args);
    const boundarySeq = findRewindBoundary(
      events,
      input.retractedUserMessageId
    );
    if (boundarySeq === undefined) {
      throw new HarnessError(
        `Session "${sourceSessionId}" has no completed turn before message "${input.retractedUserMessageId}"`,
        "SessionForkUnavailableError",
        409
      );
    }
    const result = await this.forkSession(
      {
        sourceSessionId,
        boundarySeq,
        childSessionId: input.childSessionId,
        title: input.title,
        origin: input.origin ?? "rewind",
        metadata: input.metadata,
      },
      ...args
    );
    if (input.cancelSourceTurns !== false && !result.reused) {
      this.cancelRunningTurns(sourceSessionId, "rewind");
    }
    return result;
  }

  /**
   * @description Set a session's lifecycle status
   * @summary Validates the status, preserves every other field of the session
   * (scope, provider, settings and lineage included), and returns the unchanged session when the status already matches. A rewind
   * uses this to archive the source after forking the child.
   * @param {string} sessionId - the session to update.
   * @param {SessionStatus} status - `"active"` or `"archived"`.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the persisted session.
   * @throws {HarnessError} `400` for an unknown status, `404` for an unknown id.
   * @method
   * @memberOf SessionLogService
   */
  async updateSessionStatus(
    sessionId: string,
    status: SessionStatus,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "updateSessionStatus", true)).for(
      this.updateSessionStatus
    );
    this.assertSessionId(sessionId);
    if (!(SESSION_STATUSES as readonly string[]).includes(status)) {
      throw new HarnessError(
        `Unknown session status "${String(status)}"`,
        "ValidationError",
        400
      );
    }
    await this.ensureReady();
    await this.assertDeviceMayWrite(sessionId);
    const updated = await this.enqueue(sessionId, () =>
      this.writeStatus(sessionId, status, ...args)
    );
    log.info(`Session "${sessionId}" status set to "${status}"`);
    return updated;
  }

  /** Reads the row and stores it with the status; only for a task of the session queue. */
  private async writeStatus(
    sessionId: string,
    status: SessionStatus,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const session = await this.requireSession(sessionId, ...args);
    if (session.status === status) return session;
    const updated = new Session({
      ...session,
      status,
      updatedAt: new Date(),
    });
    try {
      const persisted = await this.sessions!.update(updated, ...args);
      this.knownSessions.set(sessionId, persisted);
      if (status === "archived") {
        this.notifySessionChange(this.changeOf(persisted, { type: "removed" }));
      } else if (session.status === "archived") {
        this.notifySessionChange(this.changeOf(persisted, { type: "restored" }));
      }
      return persisted;
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to set session "${sessionId}" status to "${status}"`,
        "SessionUpdateError"
      );
    }
  }

  /**
   * @description Register an in-flight turn's abort controller
   * @summary The agent loop registers every turn, whoever started it, so a stop or a
   * rewind reaches it. No turn begins on a conversation being deleted. The returned
   * disposer unregisters the controller when the turn settles; calling it more
   * than once is a no-op.
   * @param {string} sessionId - the session running the turn.
   * @param {AbortController} controller - the turn's controller.
   * @param {string} [inputId] - id of the message that opened the turn, to stop it by name.
   * @return {function(): void} an idempotent release callback.
   * @throws {HarnessError} `409` while the conversation is being deleted, `404` after.
   * @method
   * @memberOf SessionLogService
   */
  beginTurn(
    sessionId: string,
    controller: AbortController,
    inputId?: string
  ): () => void {
    this.assertSessionId(sessionId);
    this.assertNotDeleted(sessionId);
    this.assertNotDeleting(sessionId);
    let controllers = this.turnControllers.get(sessionId);
    if (!controllers) {
      controllers = new Map<AbortController, string | undefined>();
      this.turnControllers.set(sessionId, controllers);
    }
    controllers.set(controller, inputId);
    if (controllers.size === 1) notifySessionLive(this.bus, sessionId);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.turnControllers.get(sessionId);
      if (!current) return;
      current.delete(controller);
      if (current.size > 0) return;
      this.turnControllers.delete(sessionId);
      notifySessionLive(this.bus, sessionId);
    };
  }

  /**
   * @description Abort every turn currently running on a session
   * @summary Best-effort: already-aborted controllers are skipped and an abort
   * failure is ignored, so calling this twice or on a settled turn is a no-op.
   * @param {string} sessionId - the session whose turns to abort.
   * @param {unknown} [reason] - the `AbortController.abort` reason.
   * @param {string} [inputId] - only the turn this message opened.
   * @return {number} the number of controllers aborted by this call.
   * @method
   * @memberOf SessionLogService
   */
  cancelRunningTurns(
    sessionId: string,
    reason?: unknown,
    inputId?: string
  ): number {
    this.assertSessionId(sessionId);
    const controllers = this.turnControllers.get(sessionId);
    if (!controllers || controllers.size === 0) return 0;
    const pending = [...controllers]
      .filter(([, input]) => inputId === undefined || input === inputId)
      .map(([controller]) => controller);
    for (const controller of pending) controllers.delete(controller);
    if (controllers.size === 0) this.turnControllers.delete(sessionId);
    let aborted = 0;
    for (const controller of pending) {
      if (controller.signal.aborted) continue;
      try {
        controller.abort(reason);
        aborted += 1;
      } catch {
        // Aborting is best-effort; an already-settled turn is a no-op.
      }
    }
    // The release of these turns finds nothing to drop, so it tells nobody.
    if (pending.length > 0) notifySessionLive(this.bus, sessionId);
    return aborted;
  }

  /**
   * @description Abort every running turn because the server closes, and let no other begin
   * @summary The turns are aborted with {@link SERVER_CLOSING}: they end in the log as after a crash, so
   * the next start can go on with them. {@link initialize} opens the log again.
   * @return {number} the number of turns aborted by this call.
   * @method
   * @memberOf SessionLogService
   */
  closeTurns(): number {
    this.closing = true;
    let aborted = 0;
    for (const sessionId of [...this.turnControllers.keys()]) {
      aborted += this.cancelRunningTurns(sessionId, SERVER_CLOSING);
    }
    return aborted;
  }

  /**
   * @description Whether the server closes and no turn may begin
   * @return {boolean} true from {@link closeTurns} on.
   * @method
   * @memberOf SessionLogService
   */
  isClosing(): boolean {
    return this.closing;
  }

  /**
   * @description Abort the running turns that the agents of a session started
   * @summary Its sub-agents, and the ones these started. A fork, a rewind and the conversation of a
   * schedule go on: they are conversations of their own.
   * @param {string} sessionId - the session that was stopped.
   * @param {unknown} [reason] - the `AbortController.abort` reason.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<number>} the number of turns aborted by this call.
   * @method
   * @memberOf SessionLogService
   */
  async cancelDelegatedTurns(
    sessionId: string,
    reason?: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    let aborted = 0;
    for (const running of [...this.turnControllers.keys()]) {
      if (running === sessionId) continue;
      let child = await this.readExistingSession(running, ...args);
      let taskOwned = Boolean(child?.taskId);
      while (
        child?.parentSessionId &&
        child.parentSessionId !== sessionId &&
        DELEGATED_SESSION_ORIGINS.has(child.origin ?? "")
      ) {
        child = await this.readExistingSession(child.parentSessionId, ...args);
        if (child?.taskId) taskOwned = true;
      }
      if (taskOwned) continue;
      if (
        child?.parentSessionId === sessionId &&
        DELEGATED_SESSION_ORIGINS.has(child.origin ?? "")
      ) {
        aborted += this.cancelRunningTurns(running, reason);
      }
    }
    return aborted;
  }

  /**
   * @description Ids of the messages whose turns are currently registered for a session
   * @param {string} sessionId - the session to inspect.
   * @return {string[]} input ids of the running turns, in registration order.
   * @method
   * @memberOf SessionLogService
   */
  runningTurnInputIds(sessionId: string): string[] {
    this.assertSessionId(sessionId);
    const controllers = this.turnControllers.get(sessionId);
    if (!controllers) return [];
    return [...controllers.values()].filter(
      (inputId): inputId is string => typeof inputId === "string"
    );
  }

  /**
   * @description Ids of the sessions that have a running turn in this process
   * @summary Snapshot of the turn registry in registration order; it follows
   * running work instead of scanning the session table.
   * @return {string[]} session ids with at least one turn controller registered.
   * @method
   * @memberOf SessionLogService
   */
  runningSessionIds(): string[] {
    return [...this.turnControllers.keys()];
  }

  /**
   * @description Whether a session currently has a running turn
   * @param {string} sessionId - the session to inspect.
   * @return {boolean} true when at least one turn controller is registered.
   * @method
   * @memberOf SessionLogService
   */
  isTurnRunning(sessionId: string): boolean {
    return (this.turnControllers.get(sessionId)?.size ?? 0) > 0;
  }

  private async readExistingSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session | undefined> {
    const known = this.knownSessions.get(sessionId);
    if (known) return known;
    try {
      const session = await this.readSessionRow(sessionId, ...args);
      this.knownSessions.set(sessionId, session);
      return session;
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      throw asHarnessError(
        error,
        `Failed to read session "${sessionId}"`,
        "SessionReadError"
      );
    }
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

  /**
   * @description Refuse a write for a conversation deleted for good
   * @summary It holds from the moment a deletion closes the conversation, before
   * it removes anything, and after a restart. {@link assertDeviceMayWrite} calls it.
   * @param {string} sessionId - conversation about to be written.
   * @return {void}
   * @throws {SessionNotFoundError} `404` when the conversation was deleted.
   * @method
   */
  assertNotDeleted(sessionId: string): void {
    if (this.closedSessions.has(deletedSessionKey(sessionId))) {
      throw new SessionNotFoundError(
        `Session "${sessionId}" was deleted`
      );
    }
  }

  /**
   * @description Whether a deletion of the conversation runs in this process
   * @summary True from the moment a deletion marks the conversation until the
   * attempt settles (its own disposer clears the mark, whether it ended or not).
   * A caller that must not start anything in a conversation being deleted asks
   * this before writing.
   * @param {string} sessionId - the conversation.
   * @return {boolean} true while a deletion of the conversation is marked.
   * @method
   * @memberOf SessionLogService
   */
  isDeleting(sessionId: string): boolean {
    return this.deletingSessions.has(sessionId);
  }

  /** Refuse a new row that a deletion made impossible or would remove by mistake. */
  private assertMayOpen(session: Session): void {
    this.assertNotDeleted(session.sessionId);
    const parent = DELEGATED_SESSION_ORIGINS.has(session.origin ?? "")
      ? session.parentSessionId
      : undefined;
    if (parent) {
      this.assertNotDeleted(parent);
      this.assertNotDeleting(parent);
    }
    const folder = sessionFolderName(session.sessionId);
    for (const id of this.deletingSessions) {
      if (sessionFolderName(id) === folder) this.assertNotDeleting(id);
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
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;

    const sessionRepository = Repository.forModel<Session, Repo<Session>>(
      Session,
      adapter.alias
    );
    const eventRepository = Repository.forModel<SessionEvent, Repo<SessionEvent>>(
      SessionEvent,
      adapter.alias
    );
    const closedRows = new AdapterBoundModelService(
      DeletedSession,
      Repository.forModel<DeletedSession, Repo<DeletedSession>>(
        DeletedSession,
        adapter.alias
      )
    );
    for (const row of (await closedRows.select().execute()) as DeletedSession[]) {
      this.closedSessions.add(row.id);
    }
    this.closedRows = closedRows;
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
    const { HarnessFilesystemAdapter } = await import(
      "../persistence/HarnessFilesystemAdapter"
    );
    const adapter = new HarnessFilesystemAdapter(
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
    this.eventCache.clear();
    this.turnControllers.clear();
    this.closedSessions.clear();
    this.closedRows = undefined;
    this.deletingSessions.clear();
    this.deletedSessionListeners.clear();
    this.dataService?.invalidate();
  }

  /** Whether a session or any ancestor was opened from a remote device. */
  private async lineageIsDevice(sessionId: string): Promise<boolean> {
    const seen = new Set<string>();
    let current: string | undefined = sessionId;
    for (let depth = 0; current && depth < 64 && !seen.has(current); depth += 1) {
      seen.add(current);
      const session: Session | undefined = await this.getSession(current).catch(() => undefined);
      if (!session) return false;
      if (session.deviceOrigin === true) return true;
      current = session.parentSessionId;
    }
    return false;
  }

  /**
   * @description Resolve the workspace id stored on a new conversation
   * @summary Keeps an explicitly supplied workspace. A conversation of a
   * delegated origin without its own workspace takes the workspace of its
   * parent, so every delegated child works in the parent folder; a missing
   * parent row or a non-delegated origin keeps the input unchanged. Any other
   * parent read failure propagates.
   * @param {CreateSessionInput} input - the requested session fields.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string | undefined>} the workspace id to store, if any.
   * @private
   */
  private async workspaceIdForSession(
    input: CreateSessionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    const own = input.workspaceId?.trim();
    if (own) return input.workspaceId;
    if (!DELEGATED_SESSION_ORIGINS.has(input.origin ?? "")) {
      return input.workspaceId;
    }
    const parentSessionId = input.parentSessionId?.trim();
    if (!parentSessionId) return input.workspaceId;
    const parent = await this.getSession(parentSessionId, ...args).catch(
      (error: unknown) => {
        if (error instanceof SessionNotFoundError) return undefined;
        throw error;
      }
    );
    const inherited = parent?.workspaceId?.trim();
    return inherited ? parent!.workspaceId : input.workspaceId;
  }

  private async persistSession(
    input: CreateSessionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const now = new Date();
    const sessionId = input.sessionId ?? crypto.randomUUID();
    const deviceOrigin =
      !currentRequestIsFullDevice() &&
      (currentRequestIsLimitedDevice() ||
        (!!input.parentSessionId && (await this.lineageIsDevice(input.parentSessionId))));
    const workspaceId = await this.workspaceIdForSession(input, ...args);
    const session = new Session({
      sessionId,
      title: input.title ?? "Untitled session",
      createdAt: now,
      updatedAt: now,
      model: input.model ?? "",
      provider: input.provider,
      reasoningEffort: input.reasoningEffort,
      projectId: input.projectId,
      workspaceId,
      settings: input.settings,
      status: input.status ?? "active",
      parentSessionId: input.parentSessionId,
      origin: input.origin,
      inheritedEventCount: input.inheritedEventCount,
      ...(input.agentProfileId
        ? { agentProfileId: input.agentProfileId }
        : {}),
      ...(input.agentRevision !== undefined
        ? { agentRevision: input.agentRevision }
        : {}),
      ...(input.taskId ? { taskId: input.taskId } : {}),
      ...(input.orchestration
        ? {
            orchestration: {
              teamId: input.orchestration.teamId,
              worktrees: input.orchestration.worktrees,
            },
          }
        : {}),
      ...(input.agentMain ? { agentMain: true } : {}),
      ...(input.room ? { room: input.room } : {}),
      ...(deviceOrigin ? { deviceOrigin: true } : {}),
    });
    this.assertMayOpen(session);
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

  // the fs adapter refuses only ids in its own cache: reserve the id on disk
  private async createEvent(
    event: SessionEvent,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent> {
    const store = asFsStore(this.adapter);
    const unclaim =
      store &&
      (await claimRecord(store, Model.tableName(SessionEvent), event.id));
    try {
      const created = await this.events!.create(event, ...args);
      this.rememberEvent(created);
      return created;
    } catch (error) {
      await unclaim?.();
      this.eventCache.delete(event.sessionId);
      throw error;
    }
  }

  private mergeFreshEvents(
    entry: { events: SessionEvent[]; tableSize?: number },
    fresh: SessionEvent[]
  ): void {
    if (fresh.length === 0) return;
    const tail = entry.events.length > 0
      ? entry.events[entry.events.length - 1].seq
      : -1;
    const extra = fresh.filter((event) => event.seq > tail);
    if (extra.length > 0) entry.events.push(...extra);
  }

  private rememberEvent(event: SessionEvent): void {
    const entry = this.eventCache.get(event.sessionId);
    if (!entry) return;
    const cached = entry.events;
    const last = cached.length > 0 ? cached[cached.length - 1].seq : -1;
    if (event.seq === last + 1) {
      cached.push(event);
    } else if (event.seq <= last && cached[event.seq]?.id === event.id) {
      return;
    } else {
      this.eventCache.delete(event.sessionId);
    }
  }

  // Refresh the sequence cache after `seq` proved taken. It always moves past
  // `seq`, even when that record cannot be read.
  private async skipTakenSeq(
    sessionId: string,
    seq: number,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const store = asFsStore(this.adapter);
    if (store) {
      await loadRecords(
        store,
        Model.tableName(SessionEvent),
        `${sessionId}:`
      );
    }
    this.lastSeq.delete(sessionId);
    const next = await this.nextSeq(sessionId, ...args);
    this.lastSeq.set(sessionId, Math.max(seq, next - 1));
  }

  // Events another process appended are on disk and not in the fs adapter's
  // cache. The log is append-only, so a cached event never needs reading again.
  private async loadForeignEvents(sessionId: string): Promise<void> {
    const store = asFsStore(this.adapter);
    if (!store) return;
    const table = Model.tableName(SessionEvent);
    await loadRecords(store, table, `${sessionId}:`, (id) =>
      Boolean(store.client.get(table)?.has(id))
    );
  }

  // A row another process created is on disk and not in the fs adapter's cache.
  private async readSessionRow(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    try {
      return await this.sessions!.read(sessionId, ...args);
    } catch (error) {
      const store = asFsStore(this.adapter);
      if (!store || !(error instanceof NotFoundError)) throw error;
      await loadRecords(store, Model.tableName(Session), sessionId);
      return this.sessions!.read(sessionId, ...args);
    }
  }

  private async ensureSession(
    sessionId: string,
    log: { verbose: (...args: any[]) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    this.assertNotDeleted(sessionId);
    const known = this.knownSessions.get(sessionId);
    if (known) return known;
    try {
      const session = await this.readSessionRow(sessionId, ...args);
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
        `Session "${sessionId}" not found; an append never opens a missing conversation`
      );
      throw new SessionNotFoundError(
        `Session "${sessionId}" was not found`
      );
    }
  }

  private async requireSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const known = this.knownSessions.get(sessionId);
    if (known) return known;
    try {
      const session = await this.readSessionRow(sessionId, ...args);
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
