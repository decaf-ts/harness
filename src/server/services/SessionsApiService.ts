import "reflect-metadata";
import {
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { AgentLoopService } from "../../core/agent/AgentLoopService";
import { LlmSelector } from "../../core/llm/LlmSelector";
import { HarnessError, asHarnessError } from "../../core/errors";
import { SessionLogService } from "../../core/session/SessionLogService";
import {
  Session,
  SessionEvent,
  type SessionStatus,
} from "../../core/session/models";

/**
 * @description Input accepted by `POST /sessions`
 * @interface CreateSessionBody
 * @category Server
 */
export interface CreateSessionBody {
  sessionId?: string;
  title?: string;
  model?: string;
  status?: SessionStatus;
}

/**
 * @description Result of enqueuing a user message
 * @interface EnqueuedMessage
 * @category Server
 */
export interface EnqueuedMessage {
  sessionId: string;
  accepted: boolean;
  queuedAt: number;
}

/**
 * @description Server-side session facade
 * @summary Controllers never touch the log or the agent loop directly; this
 * service owns session creation, reads, event history, and message
 * enqueuing. `sendMessage` starts an agent turn in the background and returns
 * immediately so the HTTP request can complete while SSE frames stream.
 * Turns are serialized per session to keep the append-only log ordered.
 * @class SessionsApiService
 * @category Server
 */
@service("harness-session-api")
export class SessionsApiService extends Service {
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  @service("harness-agents")
  protected agents!: AgentLoopService;

  @service("harness-llm")
  protected llm!: LlmSelector;

  private readonly queues = new Map<string, Promise<void>>();
  private readonly failures = new Map<string, string>();

  constructor() {
    super();
  }

  /**
   * @description Create a durable session
   * @param {CreateSessionBody} input - optional session attributes.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionsApiService
   */
  async create(
    input: CreateSessionBody = {},
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    const model =
      input.model && input.model.length > 0
        ? input.model
        : this.defaultModel();
    const session = await this.sessions.createSession(
      {
        ...input,
        model,
      },
      ...args
    );
    log.info(`Created harness session "${session.sessionId}"`);
    return session;
  }

  /**
   * @description List sessions, newest first
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session[]>} the persisted sessions.
   * @method
   * @memberOf SessionsApiService
   */
  async list(...args: MaybeContextualArg<any>): Promise<Session[]> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    const repo = Repository.forModel<Session, Repo<Session>>(Session);
    // Sorted here: the fs adapter returns createdAt as a string, which
    // `orderBy` rejects with "sorting not supported for type date".
    const sessions = ((await repo.select().execute(...args)) as Session[]).sort(
      (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)
    );
    log.debug(`Listed ${sessions.length} harness session(s)`);
    return sessions as Session[];
  }

  /**
   * @description Read one session
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionsApiService
   */
  async get(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const session = await this.sessions.getSession(sessionId, ...args);
    log.debug(`Read harness session "${sessionId}"`);
    return session;
  }

  /**
   * @description Read the durable events of a session
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<SessionEvent[]>} events in ascending sequence order.
   * @method
   * @memberOf SessionsApiService
   */
  async events(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionEvent[]> {
    const { log } = (await this.logCtx(args, "events", true)).for(this.events);
    const events = await this.sessions.history(sessionId, ...args);
    log.debug(`Read ${events.length} event(s) for session "${sessionId}"`);
    return events;
  }

  /**
   * @description Enqueue a user message and start an agent turn
   * @summary The message is committed by the agent loop (as `user/message`), so
   * this method only validates and schedules. Turns run one at a time per
   * session; failures are logged and recorded instead of escaping the HTTP
   * request.
   * @param {string} sessionId - the target session.
   * @param {string} content - the user input.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<EnqueuedMessage>} the enqueue receipt.
   * @method
   * @memberOf SessionsApiService
   */
  async sendMessage(
    sessionId: string,
    content: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EnqueuedMessage> {
    const { log, ctx } = (
      await this.logCtx(args, "sendMessage", true)
    ).for(this.sendMessage);
    if (!sessionId) {
      throw new HarnessError("A session id is required", "ValidationError", 400);
    }
    if (typeof content !== "string" || content.trim().length === 0) {
      throw new HarnessError(
        "A message must carry non-empty content",
        "ValidationError",
        400
      );
    }
    const session = await this.sessions.getSession(sessionId, ...args);
    const model =
      session.model && session.model.length > 0
        ? session.model
        : this.defaultModel();
    this.failures.delete(sessionId);
    const previous = this.queues.get(sessionId) ?? Promise.resolve();
    const turn = previous.then(
      () => this.runTurn(sessionId, content, model, log, ctx),
      () => this.runTurn(sessionId, content, model, log, ctx)
    );
    const tail = turn.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(sessionId, tail);
    void tail.finally(() => {
      if (this.queues.get(sessionId) === tail) this.queues.delete(sessionId);
    });
    log.info(`Enqueued user message for session "${sessionId}"`);
    return { sessionId, accepted: true, queuedAt: Date.now() };
  }

  /**
   * @description Wait for the session's queued turns to settle
   * @summary Test and shutdown helper; resolves once the serialized queue for
   * the session drains.
   * @param {string} sessionId - the session to wait for.
   * @return {Promise<void>} resolves when the queue is empty.
   * @method
   * @memberOf SessionsApiService
   */
  async whenIdle(sessionId: string): Promise<void> {
    await (this.queues.get(sessionId) ?? Promise.resolve());
  }

  /**
   * @description The last background turn failure recorded for a session
   * @param {string} sessionId - the session to inspect.
   * @return {string | undefined} the failure message, if any.
   * @method
   * @memberOf SessionsApiService
   */
  failureOf(sessionId: string): string | undefined {
    return this.failures.get(sessionId);
  }

  private defaultModel(): string | undefined {
    return this.llm.ready ? this.llm.modelName : undefined;
  }

  /**
   * @description Run one queued agent turn with a cancellable signal
   * @summary Registers a per-turn `AbortController` with the session log so a
   * rewind can abort the source's running work, passes its `signal` to the
   * agent loop, and releases the controller when the turn settles. A failure
   * is recorded on the session and logged instead of escaping the queue.
   * @param {string} sessionId - the session running the turn.
   * @param {string} content - the user input.
   * @param {string | undefined} model - the selected model, when resolved.
   * @param {object} log - the scoped logger.
   * @param {unknown} ctx - the request context, when present.
   * @return {Promise<void>} resolves when the turn settles.
   * @method
   * @memberOf SessionsApiService
   */
  private async runTurn(
    sessionId: string,
    content: string,
    model: string | undefined,
    log: { error: (message: string, error: unknown) => void },
    ctx: unknown
  ): Promise<void> {
    // Register the turn's abort controller so a rewind can stop the source's
    // running work. Cancellation is idempotent and rids the registry on settle.
    const controller = new AbortController();
    const release = this.sessions.beginTurn(sessionId, controller);
    try {
      await this.agents.runTurn(
        sessionId,
        content,
        { ...(model ? { model } : {}), signal: controller.signal },
        ...(ctx ? [ctx as any] : [])
      );
    } catch (error) {
      const failure = asHarnessError(
        error,
        `Agent turn failed for session "${sessionId}"`,
        "AgentTurnError"
      );
      this.failures.set(sessionId, failure.message);
      log.error(`Agent turn failed for session "${sessionId}"`, failure);
    } finally {
      release();
    }
  }
}
