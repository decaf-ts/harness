import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { TerminalError } from "../../shared/errors.js";
import { TerminalSurfaceService } from "../services/TerminalSurfaceService.js";
import type {
  TerminalInteractionSnapshot,
  TerminalInteractionSubmission,
} from "../../shared/interactions.js";

function surface(): TerminalSurfaceService {
  return Service.get<TerminalSurfaceService>("harness-terminal-surface");
}

/**
 * @description REST surface for pending terminal interactions
 * @summary Mounted at `/terminal` when the plugin's `surface.enabled` setting is
 * true. The routes let the web terminal client list and read interactions,
 * submit answers or approval decisions, and cancel pending requests. Every
 * handler delegates to {@link TerminalSurfaceService} with the request context.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class TerminalController
 * @category Plugins
 * @example
 * ```typescript
 * const response = await fetch(
 *   "http://127.0.0.1:3080/terminal/interactions?sessionId=session-1",
 * );
 * const pending = await response.json();
 * console.log(pending.length);
 * ```
 */
@Controller("terminal")
export class TerminalController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List pending interactions for a session
   * @param {string} [sessionId] - restrict to one durable session.
   * @returns {Array<TerminalInteractionSnapshot>} pending snapshots, oldest first.
   */
  @Get("interactions")
  pending(
    @Query("sessionId") sessionId?: string
  ): TerminalInteractionSnapshot[] {
    return surface().pending(sessionId, this.context);
  }

  /**
   * @description Read one interaction snapshot
   * @param {string} id - the interaction id.
   * @returns {Promise<TerminalInteractionSnapshot>} the current snapshot.
   */
  @Get("interactions/:id")
  snapshot(@Param("id") id: string): Promise<TerminalInteractionSnapshot> {
    return surface().snapshot(id, this.context);
  }

  /**
   * @description Answer a question or record an approval decision
   * @summary Rejects a body without an `answer` object before delegating;
   * validation of the answer shape for the interaction kind happens in
   * {@link TerminalSurfaceService.submit}.
   * @param {string} id - the interaction id.
   * @param {TerminalInteractionSubmission} body - the answer body.
   * @returns {Promise<TerminalInteractionSnapshot>} the settled snapshot.
   * @throws {TerminalError} when the body has no answer object.
   */
  @Post("interactions/:id/answer")
  answer(
    @Param("id") id: string,
    @Body() body: TerminalInteractionSubmission
  ): Promise<TerminalInteractionSnapshot> {
    if (!body || typeof body !== "object" || !body.answer || typeof body.answer !== "object") {
      throw new TerminalError(
        "An answer submission requires an answer object",
        "TerminalValidationError",
        400
      );
    }
    return surface().submit(id, body, this.context);
  }

  /**
   * @description Cancel a pending interaction
   * @param {string} id - the interaction id.
   * @param {object} [body] - optional body carrying an optional `reason` for the cancellation.
   * @returns {Promise<TerminalInteractionSnapshot>} the cancelled snapshot.
   */
  @Post("interactions/:id/cancel")
  cancel(
    @Param("id") id: string,
    @Body() body: { reason?: string } = {}
  ): Promise<TerminalInteractionSnapshot> {
    return surface().cancel(id, body?.reason, this.context);
  }
}
