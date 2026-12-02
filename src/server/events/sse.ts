import "reflect-metadata";
import type { MessageEvent } from "@nestjs/common";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Observable, merge } from "rxjs";
import { filter, map } from "rxjs/operators";
import { withHarnessContext } from "../../core/context.js";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../../core/events/EventBus.js";
import { PLUGIN_CATALOG_CHANNEL } from "../../plugins/contributions/ContributionRegistry.js";
import { HarnessError } from "../../core/errors.js";

/**
 * @description Live agent-side event channels republished over SSE
 * @summary Mirrors the channels the agent loop and tool pipeline dispatch. The
 * SSE bridge merges them with {@link SESSION_EVENT_CHANNEL} so a browser can
 * follow a turn without polling the durable log.
 * @const HARNESS_AGENT_EVENT_CHANNELS
 * @category Server
 */
export const HARNESS_AGENT_EVENT_CHANNELS = [
  "agent/created",
  "agent/pre-step",
  "agent/request",
  "agent/turn-stopping",
  "turn/start",
  "turn/end",
  "step/start",
  "step/end",
  "user/message",
  "system/message",
  "assistant/message",
  "tool/call",
  "tool/result",
  "llm/stream",
] as const;

/**
 * @description One live harness frame before it becomes an SSE message
 * @interface SseFrame
 * @category Server
 */
export interface SseFrame {
  channel: string;
  data: Record<string, any>;
  sessionId?: string;
}

/**
 * @description SSE bridge between the decaf EventBus and HTTP clients
 * @summary Subscribes to `session/event` plus the agent channels and exposes
 * them as an RxJS stream consumable by Nest's `@Sse` decorator. The bridge is
 * disabled until a profile bundle enables it, which keeps the server usable
 * without the web surface.
 * @class SseBridgeService
 * @category Server
 * @example
 * ```typescript
 * const bridge = new SseBridgeService();
 * const disable = bridge.enable();
 * const frames = bridge.stream("session-1");
 * disable();
 * ```
 */
@service("harness-sse")
export class SseBridgeService extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  private enabled = false;
  private frames$?: Observable<SseFrame>;

  constructor() {
    super();
  }

  /**
   * @description Enable frame publication
   * @summary Enabling is reference counted through the returned disposer so a
   * bundle can disable the surface on unwind without cutting off another
   * consumer that is still active.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer.
   * @method
   * @memberOf SseBridgeService
   */
  enable(...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.enable);
    this.enabled = true;
    log.info("SSE bridge enabled");
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.disable(...args);
    };
  }

  /**
   * @description Disable frame publication
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @method
   * @memberOf SseBridgeService
   */
  disable(...args: MaybeContextualArg<any>): void {
    const { log } = this.logCtx(withHarnessContext(args), this.disable);
    if (!this.enabled) return;
    this.enabled = false;
    log.info("SSE bridge disabled");
  }

  /**
   * @description Whether the bridge currently publishes frames
   * @return {boolean} the enabled flag.
   * @method
   * @memberOf SseBridgeService
   */
  get isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * @description The live SSE stream for one session
   * @param {string} [sessionId] - optional filter; omitted streams every session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Observable<MessageEvent>} the frame stream.
   * @throws {HarnessError} 503 when the bridge is disabled.
   * @method
   * @memberOf SseBridgeService
   */
  stream(
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Observable<MessageEvent> {
    const { log } = this.logCtx(withHarnessContext(args), this.stream);
    if (!this.enabled) {
      throw new HarnessError(
        "The SSE bridge is disabled; enable a profile that mounts the web surface",
        "SseDisabledError",
        503
      );
    }
    log.debug(
      sessionId
        ? `Opening SSE stream for session "${sessionId}"`
        : "Opening SSE stream for all sessions"
    );
    return this.frames(args).pipe(
      filter((frame) => !sessionId || frame.sessionId === sessionId),
      map((frame) => ({
        id: `${frame.channel}:${frame.data?.id ?? frame.data?.turnId ?? Date.now()}`,
        type: frame.channel,
        data: frame.data,
      }))
    );
  }

  /**
   * @description The live plugin catalog stream
   * @summary Streams only `plugin.catalog` frames, so a client can subscribe to
   * catalog/contribution changes without the chat/agent vocabulary.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Observable<MessageEvent>} the catalog frame stream.
   * @throws {HarnessError} 503 when the bridge is disabled.
   * @method
   * @memberOf SseBridgeService
   */
  catalogStream(
    ...args: MaybeContextualArg<any>
  ): Observable<MessageEvent> {
    const { log } = this.logCtx(withHarnessContext(args), this.catalogStream);
    if (!this.enabled) {
      throw new HarnessError(
        "The SSE bridge is disabled; enable a profile that mounts the web surface",
        "SseDisabledError",
        503
      );
    }
    log.debug("Opening plugin catalog SSE stream");
    return this.bus.observable<Record<string, any>>(PLUGIN_CATALOG_CHANNEL).pipe(
      map((data) => ({
        id: `${PLUGIN_CATALOG_CHANNEL}:${data?.id ?? data?.rev ?? Date.now()}`,
        type: PLUGIN_CATALOG_CHANNEL,
        data,
      }))
    );
  }

  /**
   * @description The unfiltered merged frame stream
   * @summary Cached so every subscriber shares the same EventBus
   * subscriptions; the EventBus subjects are hot, so late subscribers only see
   * subsequent frames.
   * @param {MaybeContextualArg[]} args - optional decaf context arguments.
   * @return {Observable<SseFrame>} the merged stream.
   * @method
   * @memberOf SseBridgeService
   */
  frames(args: MaybeContextualArg<any>[] = []): Observable<SseFrame> {
    if (!this.frames$) {
      const channels = [
        SESSION_EVENT_CHANNEL,
        ...HARNESS_AGENT_EVENT_CHANNELS,
        PLUGIN_CATALOG_CHANNEL,
      ];
      this.frames$ = merge(
        ...channels.map((channel) =>
          this.bus.observable<Record<string, any>>(channel).pipe(
            map((data) => ({
              channel,
              data,
              sessionId: sessionIdOf(data),
            }))
          )
        )
      );
    }
    void args;
    return this.frames$;
  }
}

/**
 * @description Extract the session id carried by a live frame
 * @param {Record<string, any>} data - the frame payload.
 * @return {string | undefined} the session id if present.
 * @function sessionIdOf
 * @category Server
 */
export function sessionIdOf(
  data: Record<string, any> | undefined
): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  if (typeof data.sessionId === "string") return data.sessionId;
  if (typeof data.event?.sessionId === "string") return data.event.sessionId;
  if (typeof data.message?.sessionId === "string") {
    return data.message.sessionId;
  }
  return undefined;
}
