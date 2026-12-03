import "reflect-metadata";
import { Controller, Query, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { Observable } from "rxjs";
import { SseBridgeService } from "../events/sse.js";

/**
 * @description SSE surface mounted under `/sse`
 * @summary When `HARNESS__AUTH__TOKEN` is configured, event streams require a
 * matching `Authorization: Bearer` token and a `sessionId` query parameter. The
 * merged/unfiltered stream remains loopback-trusted only, so it is usable
 * without a session id only on a loopback bind.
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
   * @summary `sessionId` is required when the stream is authenticated; omitting
   * it requests the merged stream, which the guard only allows on a loopback bind.
   * @param {string} [sessionId] - session filter; required on authenticated streams.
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
 * @summary Shares the `/sse` auth behavior: authenticated streams require a
 * bearer token and a `sessionId`; the merged stream is loopback-trusted only.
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
   * @summary `sessionId` is required when the stream is authenticated; omitting
   * it requests the merged stream, which the guard only allows on a loopback bind.
   * @param {string} [sessionId] - session filter; required on authenticated streams.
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
