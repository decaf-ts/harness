import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Sse,
  UseGuards,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Observable } from "rxjs";
import type { Session, SessionEvent } from "../../core/session/models";
import { HarnessError } from "../../core/errors";
import { SseBridgeService } from "../events/sse";
import {
  buildHistoryPage,
  resolveCursor,
  type SessionHistoryPage,
} from "../events/frames";
import { RemoteMethodGuard } from "../auth/remote-method.guard";
import {
  SessionsApiService,
  type CreateSessionBody,
  type EnqueuedMessage,
} from "../services/SessionsApiService";
import { CommandDispatcherService } from "../services/CommandDispatcherService";
import type {
  CommandDispatchRequest,
  CommandDispatchResult,
} from "../../plugins/commands/types";

/**
 * @description HTTP surface for durable harness sessions
 * @summary Generated model routes cover raw CRUD; this controller owns the
 * conversational routes that must flow a request context and delegate to
 * {@link SessionsApiService}.
 * @class SessionsController
 * @category Server
 */
@Controller("sessions")
@UseGuards(RemoteMethodGuard)
export class SessionsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly sessions: SessionsApiService,
    private readonly bridge: SseBridgeService,
    private readonly commands: CommandDispatcherService
  ) {}

  /**
   * @description Create a session
   * @param {CreateSessionBody} body - optional session attributes.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionsController
   */
  @Post()
  create(@Body() body: CreateSessionBody = {}): Promise<Session> {
    return this.sessions.create(body ?? {}, this.context);
  }

  /**
   * @description List sessions
   * @return {Promise<Session[]>} the persisted sessions.
   * @method
   * @memberOf SessionsController
   */
  @Get()
  list(): Promise<Session[]> {
    return this.sessions.list(this.context);
  }

  /**
   * @description Read one session
   * @param {string} id - the session id.
   * @return {Promise<Session>} the persisted session.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id")
  get(@Param("id") id: string): Promise<Session> {
    return this.sessions.get(id, this.context);
  }

  /**
   * @description Read the durable event history of a session
   * @param {string} id - the session id.
   * @return {Promise<SessionEvent[]>} the ordered events.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/events")
  events(@Param("id") id: string): Promise<SessionEvent[]> {
    return this.sessions.events(id, this.context);
  }

  /**
   * @description Read one cold-read page of a session's durable history
   * @summary A restart-safe read from the persisted log: `after` is an
   * exclusive lower-bound sequence, `limit` bounds the page, and the response
   * carries the inclusive `cursor` plus `hasMore` so a client can page forward
   * or resume a live stream from `cursor`.
   * @param {string} id - the session id.
   * @param {string} [after] - the exclusive lower-bound sequence.
   * @param {string} [limit] - the page size.
   * @return {Promise<SessionHistoryPage>} the typed history page.
   * @method
   * @memberOf SessionsController
   */
  @Get(":id/history")
  async history(
    @Param("id") id: string,
    @Query("after") after?: string,
    @Query("limit") limit?: string
  ): Promise<SessionHistoryPage> {
    const events = await this.sessions.events(id, this.context);
    return buildHistoryPage(id, events, after, limit);
  }

  /**
   * @description Reconnect-capable typed SSE stream for one session
   * @summary Replays the session's durable events after a cursor, then follows
   * live traffic. The cursor comes from `?after=` or the SSE `Last-Event-ID`
   * header (an `id` of `${sessionId}:${seq}`), so a client that dropped resumes
   * without duplication or loss; omitting both performs a full cold read
   * followed by live frames.
   * @param {string} id - the session id.
   * @param {string} [after] - explicit exclusive lower-bound sequence.
   * @param {string} [lastEventId] - the SSE `Last-Event-ID` header.
   * @return {Observable<MessageEvent>} the typed frame stream.
   * @method
   * @memberOf SessionsController
   */
  @Sse(":id/stream")
  stream(
    @Param("id") id: string,
    @Query("after") after?: string,
    @Headers("last-event-id") lastEventId?: string
  ): Observable<MessageEvent> {
    const cursor = resolveCursor(after, lastEventId);
    return this.bridge.sessionStream(id, cursor, this.context);
  }

  /**
   * @description Dispatch a plugin slash command inside this conversation
   * @summary Runs the command with the session bound as its execution context,
   * so `command/dispatch`, `command/result`, and `command/error` events append
   * to this conversation and the result is returned to the caller.
   * @param {string} id - the session id.
   * @param {Object} body - the command id plus optional args/task/timeout.
   * @return {Promise<CommandDispatchResult>} the redacted command result.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/commands")
  dispatchCommand(
    @Param("id") id: string,
    @Body()
    body: CommandDispatchRequest & { commandId?: string; id?: string } = {}
  ): Promise<CommandDispatchResult> {
    const commandId = body?.commandId ?? body?.id;
    if (typeof commandId !== "string" || !commandId.trim().length) {
      throw new HarnessError(
        "A command dispatch requires a commandId",
        "ValidationError",
        400
      );
    }
    return this.commands.dispatch(
      commandId,
      {
        sessionId: id,
        ...(body?.taskId !== undefined ? { taskId: body.taskId } : {}),
        ...(body?.args !== undefined ? { args: body.args } : {}),
        ...(body?.timeoutMs !== undefined ? { timeoutMs: body.timeoutMs } : {}),
      },
      this.context
    );
  }

  /**
   * @description Enqueue a user message
   * @param {string} id - the session id.
   * @param {Object} body - the user input (`content`, `message`, or `input`).
   * the user input.
   * @return {Promise<EnqueuedMessage>} the enqueue receipt.
   * @method
   * @memberOf SessionsController
   */
  @Post(":id/messages")
  send(
    @Param("id") id: string,
    @Body() body: { content?: string; message?: string; input?: string } = {}
  ): Promise<EnqueuedMessage> {
    const content = body?.content ?? body?.message ?? body?.input;
    if (typeof content !== "string") {
      throw new HarnessError(
        "A message body requires a content, message, or input string",
        "ValidationError",
        400
      );
    }
    return this.sessions.sendMessage(id, content, this.context);
  }
}
