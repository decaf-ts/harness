import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import type { SessionConnectorsAnswer } from "../../../shared/session/info";
import type { Session } from "../../../shared/session/models";
import { withHarnessContext } from "../context";
import type { SessionLogService } from "../session/SessionLogService";

/**
 * @description The parts the base bundle hands to {@link SessionInfoService}
 * @summary Each part is optional: a missing part answers an empty result instead of failing a route.
 * @interface SessionInfoParts
 * @category Core
 */
export interface SessionInfoParts {
  /** Answers the connectors of the setting. */
  connectors?: () => SessionConnectorsAnswer;
  /** The session log used to prove the conversation exists. */
  sessions?: SessionLogService;
}

/**
 * @description Answers what the session info box asks about one conversation
 * @summary Registered as `harness-session-info`. The base bundle hands it the live parts inside an
 * effect; every route first proves the conversation exists and throws `SessionNotFoundError` (404)
 * otherwise.
 * @class SessionInfoService
 * @extends Service
 * @category Core
 */
@service("harness-session-info")
export class SessionInfoService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private parts: SessionInfoParts = {};

  constructor() {
    super();
  }

  /**
   * @description Attach the live parts of the session info
   * @param {SessionInfoParts} parts - connectors and the session log.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} detaches the parts.
   */
  initialize(parts: SessionInfoParts = {}, ...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.parts = { ...parts };
    log.debug("Session info parts attached");
    return () => {
      this.parts = {};
    };
  }

  /**
   * @description Read the connector states of the configured servers
   * @param {string} sessionId - the conversation id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionConnectorsAnswer>} the connectors of the setting, in its order.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation.
   */
  async connectors(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionConnectorsAnswer> {
    const { log } = (await this.logCtx(args, "connectors", true)).for(
      this.connectors
    );
    await this.requireSession(sessionId, ...args);
    log.debug(`Reading connectors of session "${sessionId}"`);
    return this.parts.connectors?.() ?? { connectors: [] };
  }

  private async requireSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Session> {
    const sessions = this.parts.sessions ?? this.injectedSessions;
    if (!sessions) {
      throw new HarnessError(
        "Session storage is unavailable",
        "SessionInfoUnavailableError",
        503
      );
    }
    return await sessions.getSession(sessionId, ...args);
  }
}
