import "reflect-metadata";
import type { MessageEvent } from "@nestjs/common";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { EMPTY, Observable, defer, merge } from "rxjs";
import { catchError, filter, map, mergeMap } from "rxjs/operators";
import { withHarnessContext } from "../../core/context";
import {
  EventBus,
  SESSION_CHANGE_CHANNEL,
  SESSION_EVENT_CHANNEL,
} from "../../core/events/EventBus";
import {
  SESSION_LIVE_CHANNEL,
  type SessionLiveChange,
} from "../../core/session/liveState";
import {
  WORKSPACE_REGISTRY_CHANNEL,
  WorkspaceRegistry,
} from "../../core/workspace/WorkspaceRegistry";
import { GOAL_ACTIVATION_EVENT } from "../../core/goal/types";
import { PLUGIN_CATALOG_CHANNEL } from "../../plugins/contributions/ContributionRegistry";
import type { HarnessNotice } from "../../../shared/notices";
import { noticeOf, sessionLiveNotice } from "./notices";
import { BUDGET_ALERT_CHANNEL } from "../services/BudgetService";
import { HarnessError } from "../../../shared/errors";
import type { SessionLogService } from "../../core/session/SessionLogService";
import {
  HARNESS_AGENT_EVENT_CHANNELS,
  HARNESS_WORKFLOW_EVENT_CHANNELS,
  liveFrame,
  sessionEventFrame,
  toMessageEvent,
  type HarnessSseFrame,
} from "./frames";

export {
  HARNESS_AGENT_EVENT_CHANNELS,
  HARNESS_WORKFLOW_EVENT_CHANNELS,
  sessionIdOf,
} from "./frames";
export type { HarnessSseFrame, SseFrame } from "./frames";

/**
 * @description SSE bridge between the decaf EventBus and HTTP clients
 * @summary Subscribes to `session/event`, the agent channels, and the live
 * `workflow/run` channel (plus the plugin catalog) and exposes them as an RxJS
 * stream consumable by Nest's `@Sse` decorator. Merging `workflow/run` lets a
 * browser follow a workflow run's lifecycle events without polling the durable
 * log. The bridge is disabled until a profile bundle enables it, which keeps the
 * server usable without the web surface.
 *
 * The bridge also owns the reconnect contract: {@link sessionStream} replays a
 * session's durable events after a cursor (a `Last-Event-ID` or `?after=`)
 * before following live traffic, so a dropped client resumes without
 * duplication or loss. Durable `${sessionId}:${seq}` frames are deduplicated
 * against replayed history; non-durable agent frames are live-only.
 * @class SseBridgeService
 * @category Server
 * @example
 * ```typescript
 * const bridge = new SseBridgeService();
 * const disable = bridge.enable();
 * const frames = bridge.stream("session-1");
 * const resumed = bridge.sessionStream("session-1", 12);
 * disable();
 * ```
 */
@service("harness-sse")
export class SseBridgeService extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  @service("harness-sessions")
  protected sessions!: SessionLogService;

  @service("harness-workspace-registry")
  protected workspaces!: WorkspaceRegistry;

  private enabled = false;
  private frames$?: Observable<HarnessSseFrame>;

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
    this.assertEnabled();
    log.debug(
      sessionId
        ? `Opening SSE stream for session "${sessionId}"`
        : "Opening SSE stream for all sessions"
    );
    return this.frames(args).pipe(
      filter((frame) => !sessionId || frame.sessionId === sessionId),
      map((frame) => toMessageEvent(frame))
    );
  }

  /**
   * @description A reconnect-capable session stream
   * @summary Subscribes to live frames first, replays durable events with a
   * sequence greater than `cursor`, then flushes frames buffered during the
   * replay. Durable `session/event` frames are emitted exactly once per
   * sequence, so a client that returns with `Last-Event-ID` (or `?after=`)
   * resumes from its cursor without duplication or loss. An absent cursor
   * starts from the beginning, which makes the first open a complete cold read
   * followed by live traffic.
   * @param {string} sessionId - the session to follow.
   * @param {number} [cursor] - exclusive lower bound; omitted/`-1` replays all.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Observable<MessageEvent>} the resumed frame stream.
   * @throws {HarnessError} 503 when the bridge is disabled.
   * @method
   * @memberOf SseBridgeService
   */
  sessionStream(
    sessionId: string,
    cursor?: number,
    ...args: MaybeContextualArg<any>
  ): Observable<MessageEvent> {
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.sessionStream
    );
    this.assertEnabled();
    if (!sessionId) {
      throw new HarnessError(
        "A session id is required to open a session stream",
        "ValidationError",
        400
      );
    }
    const after =
      typeof cursor === "number" && Number.isFinite(cursor) ? cursor : -1;
    log.debug(
      after < 0
        ? `Opening cold session stream for "${sessionId}"`
        : `Resuming session stream for "${sessionId}" after seq ${after}`
    );

    return new Observable<MessageEvent>((subscriber) => {
      const seen = new Set<number>();
      const buffered: HarnessSseFrame[] = [];
      let replaying = true;
      let failed = false;

      const send = (frame: HarnessSseFrame): void => {
        if (subscriber.closed) return;
        if (frame.kind === "session") {
          if (frame.seq <= after || seen.has(frame.seq)) return;
          seen.add(frame.seq);
        }
        subscriber.next(toMessageEvent(frame));
      };

      const live = this.frames(args).subscribe({
        next: (frame) => {
          if (frame.kind === "catalog") return;
          if (frame.sessionId && frame.sessionId !== sessionId) return;
          if (replaying) {
            buffered.push(frame);
            return;
          }
          send(frame);
        },
        error: (error) => {
          failed = true;
          subscriber.error(error);
        },
      });

      void this.sessions
        .history(sessionId, ...args)
        .then((events) => {
          if (failed || subscriber.closed) return;
          for (const event of events) {
            if (event.seq <= after) continue;
            send(sessionEventFrame(event));
          }
        })
        .catch((error) => {
          failed = true;
          subscriber.error(error);
        })
        .finally(() => {
          replaying = false;
          if (failed || subscriber.closed) {
            buffered.length = 0;
            return;
          }
          for (const frame of buffered) send(frame);
          buffered.length = 0;
        });

      return () => {
        live.unsubscribe();
      };
    });
  }

  /**
   * @description The live notices of the application
   * @summary Emits only short {@link HarnessNotice} frames (the plugin catalogue
   * changed, a session was created, removed, changed its title or goal, started or
   * stopped running or waiting for the person, a workspace was removed, a budget
   * limit reached its alert or its end) and never the
   * data behind them. What a session does is read again after each change, whole and
   * with its order, by the same reading `GET /workspaces` answers with. The updates
   * source for notices gives them to the pages that observe its item `all`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Observable<HarnessNotice>} the notices.
   * @throws {HarnessError} 503 when the bridge is disabled.
   * @method
   * @memberOf SseBridgeService
   */
  noticeStream(...args: MaybeContextualArg<any>): Observable<HarnessNotice> {
    const { log } = this.logCtx(withHarnessContext(args), this.noticeStream);
    this.assertEnabled();
    log.debug("Opening notice stream");
    const channels = [
      PLUGIN_CATALOG_CHANNEL,
      SESSION_CHANGE_CHANNEL,
      SESSION_EVENT_CHANNEL,
      GOAL_ACTIVATION_EVENT,
      WORKSPACE_REGISTRY_CHANNEL,
      BUDGET_ALERT_CHANNEL,
    ];
    const live = this.bus
      .observable<SessionLiveChange>(SESSION_LIVE_CHANNEL)
      .pipe(
        mergeMap(({ sessionId }) =>
          defer(() => this.workspaces.liveState(sessionId)).pipe(
            map(sessionLiveNotice),
            catchError((error: unknown) => {
              log.warn(
                `Could not read what session "${sessionId}" does`,
                error as Error
              );
              return EMPTY;
            })
          )
        )
      );
    return merge(
      live,
      ...channels.map((channel) =>
        this.bus.observable<unknown>(channel).pipe(
          map((data) => noticeOf(channel, data)),
          filter((notice): notice is HarnessNotice => notice !== undefined)
        )
      )
    );
  }

  /**
   * @description The unfiltered merged frame stream
   * @summary Merges the durable `session/event` channel, the live agent
   * channels, the live `workflow/run` channel, and the plugin catalog into one
   * typed stream. Cached so every subscriber shares the same EventBus
   * subscriptions; the EventBus subjects are hot, so late subscribers only see
   * subsequent frames.
   * @param {MaybeContextualArg[]} args - optional decaf context arguments.
   * @return {Observable<HarnessSseFrame>} the merged stream.
   * @method
   * @memberOf SseBridgeService
   */
  frames(args: MaybeContextualArg<any>[] = []): Observable<HarnessSseFrame> {
    if (!this.frames$) {
      const channels = [
        SESSION_EVENT_CHANNEL,
        ...HARNESS_AGENT_EVENT_CHANNELS,
        ...HARNESS_WORKFLOW_EVENT_CHANNELS,
        PLUGIN_CATALOG_CHANNEL,
      ];
      this.frames$ = merge(
        ...channels.map((channel) =>
          this.bus.observable<Record<string, any>>(channel).pipe(
            map((data) => liveFrame(channel, data))
          )
        )
      );
    }
    void args;
    return this.frames$;
  }

  private assertEnabled(): void {
    if (!this.enabled) {
      throw new HarnessError(
        "The SSE bridge is disabled; enable a profile that mounts the web surface",
        "SseDisabledError",
        503
      );
    }
  }
}
