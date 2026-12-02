import "reflect-metadata";
import { Controller, Query, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { Observable } from "rxjs";
import { SseBridgeService } from "../events/sse.js";

/**
 * @description SSE surface mounted under `/sse`
 * @class SseController
 * @category Server
 */
@Controller("sse")
export class SseController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly bridge: SseBridgeService
  ) {}

  /**
   * @description Stream live harness frames
   * @param {string} [sessionId] - optional session filter.
   * @return {Observable<MessageEvent>} the frame stream.
   * @method
   * @memberOf SseController
   */
  @Sse("events/stream")
  stream(
    @Query("sessionId") sessionId?: string
  ): Observable<MessageEvent> {
    return this.bridge.stream(sessionId, this.context);
  }

  /**
   * @description Stream plugin catalog changes
   * @return {Observable<MessageEvent>} the `plugin.catalog` frame stream.
   * @method
   * @memberOf SseController
   */
  @Sse("catalog/stream")
  catalog(): Observable<MessageEvent> {
    return this.bridge.catalogStream(this.context);
  }
}

/**
 * @description Root SSE alias for clients that do not use the `/sse` prefix
 * @class RootSseController
 * @category Server
 */
@Controller()
export class RootSseController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly bridge: SseBridgeService
  ) {}

  /**
   * @description Stream live harness frames
   * @param {string} [sessionId] - optional session filter.
   * @return {Observable<MessageEvent>} the frame stream.
   * @method
   * @memberOf RootSseController
   */
  @Sse("events/stream")
  stream(
    @Query("sessionId") sessionId?: string
  ): Observable<MessageEvent> {
    return this.bridge.stream(sessionId, this.context);
  }
}
