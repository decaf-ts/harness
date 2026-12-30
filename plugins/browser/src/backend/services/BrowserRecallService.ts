/**
 * @module harness-browser/backend/services/BrowserRecallService
 * @description Archived page observations of a session.
 */
import "reflect-metadata";
import { type MaybeContextualArg, Service, service } from "@decaf-ts/core";
import { BrowserError } from "../../shared/errors.js";
import type { IBrowserSessionEvent } from "../memory/evidence.js";
import { recallEvidence } from "../memory/recall.js";
import { withContext } from "../context.js";

/** Part of the harness session log the plugin reads. */
export interface IBrowserSessionHistory {
  /**
   * Fails with a 404 error when the session does not exist.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  getSession(sessionId: string, ...args: MaybeContextualArg<any>): Promise<unknown>;
  history(sessionId: string, ...args: MaybeContextualArg<any>): Promise<readonly IBrowserSessionEvent[]>;
}

/**
 * @description Reads the durable tool results of a session back for the agent.
 * @summary Registered as `harness-browser-recall`. It never opens a page nor the network.
 * @class BrowserRecallService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-recall")
export class BrowserRecallService extends Service {
  private sessions: IBrowserSessionHistory | undefined;

  constructor() {
    super();
  }

  /**
   * @description Set the session log to read.
   * @param {IBrowserSessionHistory} sessions - harness session log.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  configure(sessions: IBrowserSessionHistory, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.configure).log.debug("Configured the browser recall");
    this.sessions = sessions;
  }

  /**
   * @description Answer one `browser_recall` call.
   * @param {string} sessionId - harness session id.
   * @param {object} input - tool arguments.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<object>} visits, records or an observation slice.
   * @throws {BrowserValidationError} when an argument is invalid.
   */
  async recall(
    sessionId: string,
    input: Record<string, unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, unknown>> {
    const { log } = (await this.logCtx(args, "recall", true)).for(this.recall);
    if (this.sessions === undefined) throw new BrowserError("The session log is not available");
    const events = await this.sessions.history(sessionId, ...args);
    log.debug("Reading archived browser observations", { sessionId, events: events.length });
    return recallEvidence(events, input);
  }
}
