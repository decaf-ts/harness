import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { TerminalError } from "../../shared/errors";
import type {
  TerminalApprovalAuthorization,
  TerminalInteractionSnapshot,
  TerminalInteractionSubmission,
} from "../../shared/interactions";
import {
  TerminalInteractionService,
  toTerminalInteractionSnapshot,
} from "./TerminalInteractionService";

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
      .then((row) => toTerminalInteractionSnapshot(row));
  }

  /**
   * @description Settle a pending interaction with an answer
   * @summary Approval-kind submissions require a server-verified human
   * authorization so the surface fails closed even when called directly.
   * @param {string} id - the interaction id.
   * @param {TerminalInteractionSubmission} submission - the answer body.
   * @param {TerminalApprovalAuthorization} [authorization] - the verified human identity for approval decisions.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the settled snapshot.
   * @throws {TerminalError} with status 401 when an approval lacks authorization.
   */
  async submit(
    id: string,
    submission: TerminalInteractionSubmission,
    authorization?: TerminalApprovalAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    const row = await this.interactions.read(id, ...args);
    if (row.kind === "approval" && !authorization) {
      throw new TerminalError(
        `Approval interaction "${id}" requires a verified human credential`,
        "TerminalApprovalUnauthorizedError",
        401
      );
    }
    return this.interactions.submit(id, submission, authorization, ...args);
  }

  /**
   * @description Cancel a pending interaction
   * @summary Approval-kind cancellations require a server-verified human
   * authorization so the surface cannot withdraw an approval anonymously.
   * @param {string} id - the interaction id.
   * @param {string} [reason] - the cancellation reason.
   * @param {TerminalApprovalAuthorization} [authorization] - the verified human identity for approval cancellations.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the cancelled snapshot.
   * @throws {TerminalError} with status 401 when an approval lacks authorization.
   */
  async cancel(
    id: string,
    reason?: string,
    authorization?: TerminalApprovalAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    const row = await this.interactions.read(id, ...args);
    if (row.kind === "approval" && !authorization) {
      throw new TerminalError(
        `Approval interaction "${id}" requires a verified human credential`,
        "TerminalApprovalUnauthorizedError",
        401
      );
    }
    return this.interactions.cancel(id, reason, authorization, ...args);
  }
}
