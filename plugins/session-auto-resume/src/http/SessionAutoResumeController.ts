import "reflect-metadata";
import { Controller, Body, Get, Post, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import {
  SESSION_AUTO_RESUME_BUS_KEY,
  SESSION_AUTO_RESUME_EVENT_CHANNEL,
  SESSION_AUTO_RESUME_ROUTE,
  SESSION_AUTO_RESUME_SERVICE_KEY,
  type SessionAutoResumeView,
} from "../contracts";
import type { SessionAutoResumeService } from "../services/SessionAutoResumeService";
import type { EventBusLike } from "../services/SessionAutoResumeService";

function resumeService(): SessionAutoResumeService {
  return Service.get<SessionAutoResumeService>(
    SESSION_AUTO_RESUME_SERVICE_KEY
  );
}

function eventBus(): EventBusLike {
  return Service.get(SESSION_AUTO_RESUME_BUS_KEY) as unknown as EventBusLike;
}

/**
 * @description REST and SSE surface of the session auto-resume plugin
 * @summary Mounted at `/session-auto-resume` only while the plugin is enabled,
 * so disabling it removes every route without leaving a placeholder. `GET /`
 * returns the recovery view, `POST /decide` applies resume/dismiss/acknowledge
 * decisions, and `GET /stream` streams live view frames the recovery card can
 * follow.
 * @class SessionAutoResumeController
 * @category Plugins
 * @example
 * ```typescript
 * const view = await fetch("http://127.0.0.1:3080/session-auto-resume").then(
 *   (response) => response.json(),
 * );
 * ```
 */
@Controller(SESSION_AUTO_RESUME_ROUTE)
export class SessionAutoResumeController {
  static readonly description =
    "Serves the auto-resume recovery view, decision, and live SSE frame endpoints.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the current recovery view
   * @returns {SessionAutoResumeView} this run's candidates and earlier reports.
   */
  @Get()
  view(): SessionAutoResumeView {
    return resumeService().view();
  }

  /**
   * @description Apply one recovery decision
   * @param {unknown} body - `{ resume?, dismiss?, acknowledge? }`.
   * @returns {Promise<SessionAutoResumeView>} the view after the decision.
   * @throws {SessionAutoResumeValidationError} `400` when the body is malformed.
   */
  @Post("decide")
  decide(@Body() body: unknown): Promise<SessionAutoResumeView> {
    return resumeService().decide(body, this.context);
  }

  /**
   * @description Stream live recovery-view frames
   * @summary Emits one frame whenever the view changes, including progress and
   * completion of a restoration. The card can reconnect; each frame is a whole
   * view, so a missed frame is recoverable from the next one.
   * @returns {Observable<MessageEvent>} the live view stream.
   */
  @Sse("stream")
  stream(): Observable<MessageEvent> {
    return eventBus()
      .observable(SESSION_AUTO_RESUME_EVENT_CHANNEL)
      .pipe(
        map(
          (view: SessionAutoResumeView): MessageEvent => ({ data: view })
        )
      );
  }
}
