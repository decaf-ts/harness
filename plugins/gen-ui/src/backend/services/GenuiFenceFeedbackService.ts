import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type { GenuiSessionApi, GenuiSessionLog } from "../../shared/contracts.js";
import {
  assistantText,
  fenceCorrectionText,
  fenceFailures,
  GENUI_FEEDBACK_SOURCE,
  MAX_CORRECTIONS_PER_SEQUENCE,
} from "../fences/feedback.js";
import { GenuiError } from "../../shared/errors.js";

function withGenuiContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

const log = Logging.for("HarnessGenuiFenceFeedback");

/**
 * @description Durable event recorded before a fence-repair turn is enqueued
 * @const GENUI_FENCE_REPAIR_EVENT
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_FENCE_REPAIR_EVENT = "genui/fence-repair";

/**
 * @description Payload of the harness `agent/turn-stopping` boundary
 * @interface GenuiTurnStoppingPayload
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface GenuiTurnStoppingPayload {
  /** Turn that just reached the boundary. */
  turnId?: string;
  /** Agent that ran the turn. */
  agentId?: string;
  /** Durable session. */
  sessionId?: string;
  /** Steps executed. */
  steps?: number;
  /** Final provider finish reason. */
  finishReason?: string;
  /** Whether the turn was aborted. */
  cancelled?: boolean;
}

interface SequenceState {
  turnId: string;
  corrections: number;
}

/**
 * @description Steers one correction into a turn with unrenderable fences
 * @summary Registered as `harness-genui-fence-feedback`. The harness
 * `agent/turn-stopping` boundary is emit-only, so the decaf port enqueues the
 * correction as the next serialized turn on the same session instead of
 * re-entering the current one. Every bound survives: at most
 * {@link MAX_CORRECTIONS_PER_SEQUENCE} consecutive corrections, one per fence
 * body per repair sequence, never for a cancelled turn, and every correction is
 * recorded as a durable `genui/fence-repair` event attributed to the plugin
 * before the turn is enqueued.
 * @class GenuiFenceFeedbackService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-genui
 */
@service("harness-genui-fence-feedback")
export class GenuiFenceFeedbackService extends Service {
  private enabled = true;
  private readonly sequences = new Map<string, SequenceState>();
  private readonly corrected = new Map<string, Set<string>>();

  constructor() {
    super();
  }

  /**
   * @description Enable or disable the repair loop
   * @param {boolean} enabled - whether failing fences trigger a correction.
   * @return {void}
   */
  configure(enabled: boolean, ...args: MaybeContextualArg<any>): void {
    const { log: ctxLog } = this.logCtx(
      withGenuiContext(args),
      this.configure
    );
    this.enabled = enabled;
    ctxLog.debug(`GenUI fence feedback ${enabled ? "enabled" : "disabled"}`);
  }

  /**
   * @description Inspect a turn that just stopped and enqueue a correction
   * @summary Reads only the durable assistant messages written by the turn, so
   * reasoning drafts never trigger a correction. A failure-free turn ends the
   * repair sequence and clears the fingerprint ledger for the session.
   * @param {GenuiTurnStoppingPayload} payload - the turn boundary payload.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when a correction was enqueued.
   */
  async handleTurnStopping(
    payload: GenuiTurnStoppingPayload,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log: ctxLog } = (await this.logCtx(args, "handleTurnStopping", true)).for(
      this.handleTurnStopping
    );
    if (!this.enabled) return false;
    if (payload?.cancelled === true) return false;
    const sessionId = payload?.sessionId;
    const turnId = payload?.turnId;
    if (
      typeof sessionId !== "string" ||
      sessionId.length === 0 ||
      typeof turnId !== "string" ||
      turnId.length === 0
    ) {
      return false;
    }
    const sessions = Service.get<any>("harness-sessions") as GenuiSessionLog;
    const api = Service.get<any>("harness-session-api") as GenuiSessionApi;
    if (!sessions || !api) {
      throw new GenuiError(
        "The harness session services are unavailable",
        "GenuiFeedbackError"
      );
    }

    let history: Array<Record<string, any>>;
    try {
      history = await sessions.history(sessionId, ...args);
    } catch (error: unknown) {
      ctxLog.warn(
        `Could not read session "${sessionId}" for fence feedback`,
        error
      );
      return false;
    }
    const replies = history
      .filter((event) => event?.type === "assistant/message")
      .map((event) => assistantText(event?.payload?.message ?? event?.payload))
      .filter((text) => text.length > 0);
    const reply = replies[replies.length - 1];
    if (reply === undefined) return false;

    const ledger = this.corrected.get(sessionId) ?? new Set<string>();
    const failures = fenceFailures(reply).filter(
      (failure) => !ledger.has(failure.fingerprint)
    );
    if (failures.length === 0) {
      this.sequences.delete(sessionId);
      this.corrected.delete(sessionId);
      return false;
    }

    const state = this.sequences.get(sessionId);
    if (state && state.turnId === turnId) return false;
    const used = state?.corrections ?? 0;
    if (used >= MAX_CORRECTIONS_PER_SEQUENCE) {
      ctxLog.warn(
        `Fence feedback budget exhausted for session "${sessionId}"; leaving the reply as a code block`
      );
      return false;
    }

    const text = fenceCorrectionText(failures);
    const fingerprints = failures.map((failure) => failure.fingerprint);
    await sessions.append(
      sessionId,
      GENUI_FENCE_REPAIR_EVENT,
      {
        turnId,
        fingerprints,
        source: GENUI_FEEDBACK_SOURCE,
        summary: "genui fence repair requested",
      },
      ...args
    );
    await api.sendMessage(sessionId, text, ...args);
    for (const fingerprint of fingerprints) ledger.add(fingerprint);
    this.corrected.set(sessionId, ledger);
    this.sequences.set(sessionId, {
      turnId,
      corrections: used + 1,
    });
    ctxLog.info(`Requested a genui fence correction`, {
      sessionId,
      turnId,
      fences: failures.length,
      attempt: used + 1,
    });
    return true;
  }
}

void log;
