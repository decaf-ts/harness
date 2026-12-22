import "reflect-metadata";
import { Controller, Query, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext, Service } from "@decaf-ts/for-nest";
import { merge, Observable } from "rxjs";
import { filter, map } from "rxjs/operators";
import { SseBridgeService } from "../events/sse";
import { HarnessJobService } from "../../core/tools/builtin/job.service";
import { EventBus } from "../../core/events/EventBus";
import {
  jobEventOwner,
  toJobSseFrame,
} from "../../core/events/job-events";
import {
  INTERACTION_LIVE_CHANNEL,
  toInteractionSseFrame,
  type InteractionLiveFrame,
} from "../../core/events/interaction-events";

function interactionStream(
  bus: EventBus,
  sessionId?: string
): Observable<MessageEvent> {
  return bus.observable<InteractionLiveFrame>(INTERACTION_LIVE_CHANNEL).pipe(
    filter((frame) => !sessionId || frame.sessionId === sessionId),
    map((frame) => toInteractionSseFrame(frame))
  );
}

function approvalStream(bus: EventBus): Observable<MessageEvent> {
  return merge(
    bus.observable<Record<string, any>>("approval/requested"),
    bus.observable<Record<string, any>>("approval/resolved")
  ).pipe(
    map((data) => ({
      id: `${(data as any)?.id ?? Date.now()}`,
      type: (data as any)?.decision ? "approval/resolved" : "approval/requested",
      data,
    }))
  );
}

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
    private readonly bridge: SseBridgeService,
    @Service("harness-event-bus")
    private readonly bus: EventBus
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

  /**
   * @description Stream human-input interaction events
   * @param {string} [sessionId] - optional session filter.
   * @return {Observable<MessageEvent>} the interaction event stream.
   * @method
   * @memberOf SseController
   */
  @Sse("interactions/stream")
  interactions(
    @Query("sessionId") sessionId?: string
  ): Observable<MessageEvent> {
    return interactionStream(this.bus, sessionId);
  }

  /**
   * @description Stream tool approval requested/resolved events
   * @return {Observable<MessageEvent>} the approval event stream.
   * @method
   * @memberOf SseController
   */
  @Sse("approvals/stream")
  approvals(): Observable<MessageEvent> {
    return approvalStream(this.bus);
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
    private readonly bridge: SseBridgeService,
    @Service("harness-event-bus")
    private readonly bus: EventBus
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

  /**
   * @description Stream plugin catalog changes
   * @return {Observable<MessageEvent>} the `plugin.catalog` frame stream.
   * @method
   * @memberOf RootSseController
   */
  @Sse("catalog/stream")
  catalog(): Observable<MessageEvent> {
    return this.bridge.catalogStream(this.context);
  }

  /**
   * @description Stream human-input interaction events
   * @param {string} [sessionId] - optional session filter.
   * @return {Observable<MessageEvent>} the interaction event stream.
   * @method
   * @memberOf RootSseController
   */
  @Sse("interactions/stream")
  interactions(
    @Query("sessionId") sessionId?: string
  ): Observable<MessageEvent> {
    return interactionStream(this.bus, sessionId);
  }

  /**
   * @description Stream tool approval requested/resolved events
   * @return {Observable<MessageEvent>} the approval event stream.
   * @method
   * @memberOf RootSseController
   */
  @Sse("approvals/stream")
  approvals(): Observable<MessageEvent> {
    return approvalStream(this.bus);
  }
}

/**
 * @description SSE stream for background job lifecycle events
 * @class JobSseController
 * @category Server
 */
@Controller("sse")
export class JobSseController {
  constructor(
    @Service("harness-jobs") protected readonly jobs: HarnessJobService
  ) {}

  /**
   * @description Stream job events, optionally filtered to one session owner
   * @param {string} [sessionId] - optional session id filter.
   * @return {Observable<MessageEvent>} the job event stream.
   * @method
   * @memberOf JobSseController
   */
  @Sse("jobs/stream")
  stream(@Query("sessionId") sessionId?: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      let dispose: (() => void) | undefined;
      let closed = false;
      this.jobs
        .subscribe({ owners: "all" }, (event) => {
          const owner = jobEventOwner(event);
          if (
            sessionId !== undefined &&
            owner !== undefined &&
            owner !== sessionId
          ) {
            return;
          }
          const frame = toJobSseFrame(event);
          subscriber.next({ type: frame.type, data: frame.data });
        })
        .then((disposeFn) => {
          if (closed) disposeFn();
          else dispose = disposeFn;
        })
        .catch((error: unknown) => subscriber.error(error));
      return () => {
        closed = true;
        dispose?.();
      };
    });
  }
}
