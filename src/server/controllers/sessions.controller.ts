import "reflect-metadata";
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { Session, SessionEvent } from "../../core/session/models.js";
import { HarnessError } from "../../core/errors.js";
import {
  SessionsApiService,
  type CreateSessionBody,
  type EnqueuedMessage,
} from "../services/SessionsApiService.js";

/**
 * @description HTTP surface for durable harness sessions
 * @summary Generated model routes cover raw CRUD; this controller owns the
 * conversational routes that must flow a request context and delegate to
 * {@link SessionsApiService}.
 * @class SessionsController
 * @category Server
 */
@Controller("sessions")
export class SessionsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly sessions: SessionsApiService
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
