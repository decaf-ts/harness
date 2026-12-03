import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  TerminalInteractionSnapshot,
  TerminalInteractionSubmission,
} from "../../shared/interactions.js";
import { TerminalInteractionService } from "./TerminalInteractionService.js";

function withTerminalContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

/**
 * @description Read and decision surface for the web terminal client
 * @summary Thin facade over {@link TerminalInteractionService} that the
 * `/terminal/interactions` controller exposes. It returns serialized snapshots
 * and never mutates interaction state directly; question answers and approval
 * decisions go through {@link submit}, while {@link cancel} withdraws a pending
 * request. Registered as `harness-terminal-surface`.
 * @class TerminalSurfaceService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { TerminalSurfaceService } from "@decaf-ts/harness-terminal";
 *
 * const surface = Service.get<TerminalSurfaceService>("harness-terminal-surface");
 * const pending = surface.pending("session-1");
 * const snapshot = await surface.snapshot(pending[0].id);
 * console.log(snapshot.status);
 * ```
 */
@service("harness-terminal-surface")
export class TerminalSurfaceService extends Service {
  /** Interaction service backing every surface operation. */
  @service("harness-terminal-interactions")
  protected interactions!: TerminalInteractionService;

  constructor() {
    super();
  }

  /**
   * @description List pending interactions, oldest first
   * @param {string} [sessionId] - restrict to one durable session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Array<TerminalInteractionSnapshot>} pending snapshots.
   */
  pending(
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): TerminalInteractionSnapshot[] {
    const { log } = this.logCtx(withTerminalContext(args), this.pending);
    const interactions = this.interactions.pendingFor(sessionId, ...args);
    log.debug(
      `Terminal surface reports ${interactions.length} pending interaction(s)`
    );
    return interactions;
  }

  /**
   * @description Read one interaction snapshot
   * @param {string} id - the interaction id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the current snapshot.
   */
  snapshot(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    return this.interactions
      .read(id, ...args)
      .then((row) => ({
        id: row.id,
        sessionId: row.sessionId,
        kind: row.kind,
        status: row.status,
        payload: row.payload ?? {},
        ...(row.answer ? { answer: row.answer } : {}),
        ...(row.reason ? { reason: row.reason } : {}),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        ...(row.expiresAt ? { expiresAt: row.expiresAt } : {}),
      }));
  }

  /**
   * @description Settle a pending interaction with an answer
   * @param {string} id - the interaction id.
   * @param {TerminalInteractionSubmission} submission - the answer body.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the settled snapshot.
   */
  submit(
    id: string,
    submission: TerminalInteractionSubmission,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    return this.interactions.submit(id, submission, ...args);
  }

  /**
   * @description Cancel a pending interaction
   * @param {string} id - the interaction id.
   * @param {string} [reason] - the cancellation reason.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the cancelled snapshot.
   */
  cancel(
    id: string,
    reason?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    return this.interactions.cancel(id, reason, ...args);
  }
}
