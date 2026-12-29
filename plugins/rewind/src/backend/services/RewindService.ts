import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  RewindForkResult,
  RewindSession,
  RewindRequest,
  RewindResult,
  RewindSessionEvent,
  RewindSessionLog,
  RewindWorkspaceRegistry,
} from "../../shared/contracts";
import {
  RewindInFlightError,
  RewindValidationError,
  asRewindError,
} from "../../shared/errors";

/**
 * @description Derive the idempotency key for a rewind child
 * @summary The same source and retracted message always map to the same child
 * id, so a retried rewind reuses the existing child instead of copying again.
 * @param {string} sourceSessionId - the session being rewound.
 * @param {string} retractedUserMessageId - the `user/message` id being retracted.
 * @return {string} a deterministic `rewind-<hash>` child session id.
 * @function childSessionIdFor
 * @category Plugins
 */
function childSessionIdFor(
  sourceSessionId: string,
  retractedUserMessageId: string
): string {
  const digest = createHash("sha256")
    .update(`${sourceSessionId}\u0000${retractedUserMessageId}`, "utf8")
    .digest("hex")
    .slice(0, 32);
  return `rewind-${digest}`;
}

/**
 * @description Rewind facts already recorded on a source session
 * @interface RecordedRewind
 * @category Plugins
 */
interface RecordedRewind {
  newSessionId: string;
  boundarySeq: number;
  inheritedEventCount: number;
}

/**
 * @description Find a previously recorded rewind for the retracted message
 * @summary Scans the source history newest-first for a `session/rewind` event
 * with a matching `retractedUserMessageId`; finding one makes the rewind a
 * replay instead of a second fork.
 * @param {ReadonlyArray<RewindSessionEvent>} events - the source history.
 * @param {string} retractedUserMessageId - the retracted message id.
 * @return {RecordedRewind | undefined} the recorded child, if any.
 * @function recordedRewind
 * @category Plugins
 */
function recordedRewind(
  events: ReadonlyArray<RewindSessionEvent>,
  retractedUserMessageId: string
): RecordedRewind | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.type !== "session/rewind") continue;
    const payload = event.payload as Record<string, any> | undefined;
    if (payload?.retractedUserMessageId !== retractedUserMessageId) continue;
    if (typeof payload?.newSessionId === "string" && payload.newSessionId.length) {
      return {
        newSessionId: payload.newSessionId,
        boundarySeq:
          typeof payload.boundarySeq === "number" ? payload.boundarySeq : -1,
        inheritedEventCount:
          typeof payload.inheritedEventCount === "number"
            ? payload.inheritedEventCount
            : 0,
      };
    }
  }
  return undefined;
}

/**
 * @description Session rewind/retract backend service
 * @summary Forks the completed-turn prefix before a retracted user message
 * into a new child session, archives the source, and records a durable
 * `session/rewind` event on the source. The fork itself is the core
 * `SessionLogService.forkBeforeMessage` primitive; this service owns
 * idempotency, source archiving, and the recorded event.
 *
 * A rewind is idempotent per `(sessionId, retractedUserMessageId)`: an
 * already-recorded rewind replays the same child, and a concurrent request for
 * the same message joins the in-flight promise while a different message on
 * the same session raises {@link RewindInFlightError}.
 * @class RewindService
 * @category Plugins
 * @example
 * ```typescript
 * const service = Service.get<RewindService>("harness-rewind");
 * const result = await service.rewind(sessionId, {
 *   retractedUserMessageId: messageId,
 * });
 * console.log(result.newSessionId, result.sourceArchived);
 * ```
 */
@service("harness-rewind")
export class RewindService extends Service {
  @service("harness-sessions")
  protected sessions!: RewindSessionLog;

  private readonly inFlight = new Map<
    string,
    { retractedUserMessageId: string; promise: Promise<RewindResult> }
  >();

  constructor() {
    super();
  }

  /**
   * @description Rewind a session before a retracted user message
   * @summary Validates the request, joins or rejects a concurrent rewind, then
   * delegates to {@link runRewind}. The returned child is the completed-turn
   * prefix; the source stays readable and is archived.
   * @param {string} sessionId - the session to rewind.
   * @param {RewindRequest} request - `{ retractedUserMessageId }`.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<RewindResult>} the child id, archive outcome, and fork facts.
   * @throws {RewindValidationError} `400` for a missing session id or message id.
   * @throws {RewindInFlightError} `409` when a different rewind is running.
   * @method
   * @memberOf RewindService
   */
  async rewind(
    sessionId: string,
    request: RewindRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<RewindResult> {
    const { log } = (await this.logCtx(args, "rewind", true)).for(this.rewind);
    if (!sessionId) {
      throw new RewindValidationError("A session id is required to rewind");
    }
    const retractedUserMessageId = request?.retractedUserMessageId;
    if (
      typeof retractedUserMessageId !== "string" ||
      retractedUserMessageId.trim().length === 0
    ) {
      throw new RewindValidationError(
        "A rewind requires the retracted user message id"
      );
    }

    const pending = this.inFlight.get(sessionId);
    if (pending) {
      if (pending.retractedUserMessageId === retractedUserMessageId) {
        log.debug(
          `Joining the in-flight rewind for session "${sessionId}"`
        );
        return pending.promise;
      }
      throw new RewindInFlightError(
        `Session "${sessionId}" is already being rewound`
      );
    }
    const task = this.runRewind(
      sessionId,
      retractedUserMessageId,
      log,
      ...args
    ).finally(() => {
      if (this.inFlight.get(sessionId)?.promise === task) {
        this.inFlight.delete(sessionId);
      }
    });
    this.inFlight.set(sessionId, { retractedUserMessageId, promise: task });
    return task;
  }

  /**
   * @description Perform the fork, attach, archive, and record for one rewind
   * @summary Rejects subagent/side sessions, replays an already-recorded
   * rewind, otherwise calls `forkBeforeMessage`, archives the source, and
   * appends `session/rewind`. A failure to record the event is logged and does
   * not fail the rewind, because the child already exists.
   * @param {string} sessionId - the source session.
   * @param {string} retractedUserMessageId - the retracted `user/message` id.
   * @param {object} log - the scoped logger.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<RewindResult>} the rewind result.
   * @method
   * @memberOf RewindService
   */
  private async runRewind(
    sessionId: string,
    retractedUserMessageId: string,
    log: {
      debug: (message: string, meta?: unknown) => void;
      warn: (message: string, error?: unknown) => void;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<RewindResult> {
    const source = await this.sessions.getSession(sessionId, ...args);
    if (source.origin === "subagent" || source.origin === "side") {
      throw new RewindValidationError(
        `A ${source.origin} session cannot be rewound`
      );
    }

    const events = await this.sessions.history(sessionId, ...args);
    const recorded = recordedRewind(events, retractedUserMessageId);
    if (recorded) {
      // attaching is idempotent, so a replay repairs a child left unattached
      await this.attachChild(source, recorded.newSessionId, log, ...args);
      const sourceArchived = await this.archiveSource(
        sessionId,
        log,
        ...args
      );
      log.debug(
        `Rewind of session "${sessionId}" already produced child "${recorded.newSessionId}"`
      );
      return {
        newSessionId: recorded.newSessionId,
        sourceArchived,
        reused: true,
        boundarySeq: recorded.boundarySeq,
        inheritedEventCount: recorded.inheritedEventCount,
      };
    }

    const forked: RewindForkResult = await this.sessions.forkBeforeMessage(
      {
        sourceSessionId: sessionId,
        retractedUserMessageId,
        childSessionId: childSessionIdFor(
          sessionId,
          retractedUserMessageId
        ),
        origin: "rewind",
      },
      ...args
    );

    try {
      const flow = Service.get<
        Service & {
          moveRequester?: (
            from: string,
            to: string,
            ...flowArgs: MaybeContextualArg<any>[]
          ) => Promise<void>;
        }
      >("harness-task-flow");
      if (typeof flow?.moveRequester === "function") {
        await flow.moveRequester(sessionId, forked.childSessionId, ...args);
      }
    } catch {
      // A rewind never fails because the task flow is not wired.
    }

    await this.attachChild(source, forked.childSessionId, log, ...args);
    const sourceArchived = await this.archiveSource(sessionId, log, ...args);

    try {
      await this.sessions.append(
        sessionId,
        "session/rewind",
        {
          newSessionId: forked.childSessionId,
          retractedUserMessageId,
          boundarySeq: forked.boundarySeq,
          inheritedEventCount: forked.inheritedEventCount,
          origin: "rewind",
          archived: sourceArchived,
        },
        ...args
      );
    } catch (error) {
      log.warn(
        `Failed to record the rewind event on session "${sessionId}"`,
        asRewindError(
          error,
          "Failed to record the rewind event",
          "RewindRecordError"
        )
      );
    }

    return {
      newSessionId: forked.childSessionId,
      sourceArchived,
      reused: forked.reused,
      boundarySeq: forked.boundarySeq,
      inheritedEventCount: forked.inheritedEventCount,
    };
  }

  /**
   * @description Attach the rewind child to the workspace of its source
   * @summary Without this the workspace does not list the child, so its
   * "archive all" and activity miss it. Best effort: a failure is logged and
   * does not fail the rewind.
   * @param {RewindSession} source - the source session.
   * @param {string} childId - the rewind child.
   * @param {object} log - the scoped logger.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<void>} resolves once attached or skipped.
   * @method
   * @memberOf RewindService
   */
  private async attachChild(
    source: RewindSession,
    childId: string,
    log: { warn: (message: string, error?: unknown) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const registry = this.workspaceRegistry();
    if (!registry || !source.workspaceId) return;
    try {
      await registry.attachSession(source.workspaceId, childId, ...args);
    } catch (error) {
      log.warn(
        `Failed to attach session "${childId}" to workspace "${source.workspaceId}"`,
        asRewindError(
          error,
          "Failed to attach the session",
          "RewindAttachError"
        )
      );
    }
  }

  /**
   * @description Archive the source in the log and, when present, the workspace registry
   * @summary Both archives are best-effort and independent; each failure is
   * logged with {@link asRewindError} and the other is still attempted.
   * @param {string} sessionId - the source session.
   * @param {object} log - the scoped logger.
   * @param {...MaybeContextualArg} args - request-scoped decaf context.
   * @return {Promise<boolean>} true when at least one archive succeeded.
   * @method
   * @memberOf RewindService
   */
  private async archiveSource(
    sessionId: string,
    log: { warn: (message: string, error?: unknown) => void },
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    let archived = false;
    try {
      await this.sessions.updateSessionStatus(
        sessionId,
        "archived",
        ...args
      );
      archived = true;
    } catch (error) {
      log.warn(
        `Failed to mark session "${sessionId}" archived`,
        asRewindError(
          error,
          "Failed to mark the session archived",
          "RewindArchiveError"
        )
      );
    }

    const registry = this.workspaceRegistry();
    if (registry) {
      try {
        await registry.archiveSession(sessionId, ...args);
        archived = true;
      } catch (error) {
        log.warn(
          `Failed to archive session "${sessionId}" in the workspace registry`,
          asRewindError(
            error,
            "Failed to archive the session",
            "RewindArchiveError"
          )
        );
      }
    }
    return archived;
  }

  /**
   * @description Resolve the optional workspace registry service
   * @return {RewindWorkspaceRegistry | undefined} the registry, or undefined
   * when the host does not provide it.
   * @method
   * @memberOf RewindService
   */
  private workspaceRegistry(): RewindWorkspaceRegistry | undefined {
    try {
      const registry = Service.get("harness-workspace-registry") as unknown as
        | RewindWorkspaceRegistry
        | undefined;
      return registry ?? undefined;
    } catch {
      return undefined;
    }
  }
}
