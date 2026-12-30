import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Sse,
  UseGuards,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { map, type Observable } from "rxjs";
import { AgenticRunService } from "../../core/agentic/AgenticRunService";
import type { AgenticRunRequest } from "../../core/agentic/types";
import { RemoteMethodGuard } from "../auth/remote-method.guard";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { personCheck } from "../auth/approval-access";

function runs(): AgenticRunService {
  return Service.get<AgenticRunService>("harness-agentic-runs");
}

/**
 * @description REST and SSE surface for Studio agentic (team) runs.
 * @summary Mounted at `/agents/runs` behind {@link RemoteMethodGuard}, it starts
 * a run, reads its view, cancels it, and streams the run's transcript. The
 * service is resolved by id from the Decaf `Service` registry so the controller
 * adds no state of its own.
 * @class AgenticRunController
 * @category Server
 * @memberOf module:harness/server/controllers
 */
@Controller("agents/runs")
@UseGuards(RemoteMethodGuard)
export class AgenticRunController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Start an agentic run from a root agent.
   * @param {AgenticRunRequest} body - root agent, prompt, and optional caps.
   * @param {ApprovalAccessHeaders} [headers] - human credential for an agent with a wide mode.
   * @returns {Promise<AgenticRunView>} the running (or awaited) run view.
   * @throws {HarnessError} `401` when the mode of the agent asks for a credential that was not sent.
   */
  @Post()
  start(
    @Body() body: AgenticRunRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    return runs().start(
      { ...body, approve: personCheck(headers) },
      this.context
    );
  }

  /**
   * @description Read the current view of an agentic run.
   * @param {string} runId - the run id returned by `start`.
   * @returns {Promise<AgenticRunView>} the run view.
   */
  @Get(":runId")
  get(@Param("runId") runId: string) {
    return runs().get(runId, this.context);
  }

  /**
   * @description Cancel a running agentic run.
   * @param {string} runId - the run id to cancel.
   * @param {Object} [body] - optional cancellation reason (`{ reason?: string }`).
   * @returns {Promise<{runId: string, cancelled: boolean}>} whether a run was
   * actively cancelled.
   */
  @Post(":runId/cancel")
  cancel(
    @Param("runId") runId: string,
    @Body() body: { reason?: string } = {}
  ) {
    return runs().cancel(runId, body?.reason, this.context);
  }

  /**
   * @description Stream a run's events over server-sent events.
   * @summary Each SSE message's `data` is an {@link AgenticRunEventFrame}; the
   * SSE `id` is `\`${sessionId}:${seq}\`` when the event carries a sequence, so
   * clients can resume. The stream completes on the terminal `agentic/run-end`.
   * @param {string} runId - the run id to stream.
   * @returns {Observable<MessageEvent>} the SSE message stream.
   */
  @Sse(":runId/stream")
  stream(@Param("runId") runId: string): Observable<MessageEvent> {
    return runs()
      .stream(runId, this.context)
      .pipe(
        map((frame) => ({
          data: frame,
          id:
            frame.seq !== undefined
              ? `${frame.sessionId}:${frame.seq}`
              : undefined,
        }))
      );
  }
}
