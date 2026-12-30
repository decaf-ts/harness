import type { MaybeContextualArg } from "@decaf-ts/core";
import { SESSION_EVENT_CHANNEL } from "../../core/events/EventBus";
import { LLM_STREAM_CHANNEL } from "../../core/llm/LlmService";
import type { SessionLogService } from "../../core/session/SessionLogService";
import { withoutProviderReplay } from "../../../shared/session/models";
import { SESSION_UPDATES } from "../../../shared/session/info";
import type { SseBridgeService } from "../events/sse";

/**
 * @description The services the conversation source reads
 * @summary The session log proves the conversation exists; the SSE bridge yields the live
 * frames of the agents and of the durable log.
 * @interface SessionSourceDependencies
 * @category Server
 */
export interface SessionSourceDependencies {
  /** Proves the conversation exists before a page listens. */
  sessions: Pick<SessionLogService, "getSession"> &
    Partial<Pick<SessionLogService, "onSessionDeleted">>;
  /** The live frames the bridge merges; only the durable events and the text pieces are kept. */
  bridge: Pick<SseBridgeService, "frames">;
}

/**
 * @description One conversation as a source of updates
 * @summary An item is a conversation id. `check` refuses an unknown conversation; `open`
 * follows the bridge frames and sends `{ channel, data }` only for the durable `session/event`
 * and for `llm/stream` of that conversation. The other channels repeat what the log says and
 * frames without a conversation are not sent. The durable event carries the same data the
 * history route gives: provider replay stays out. When the conversation is deleted for good,
 * `changed` is called with no piece so the page reads again, gets `404` and stops, as one it
 * may not see. It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class SessionSource
 * @category Server
 */
export class SessionSource {
  readonly name = SESSION_UPDATES;
  private readonly args: MaybeContextualArg<any>;

  /**
   * @param {SessionSourceDependencies} deps - the session log and the SSE bridge.
   * @param {...MaybeContextualArg} args - decaf context given to the session log.
   */
  constructor(
    private readonly deps: SessionSourceDependencies,
    ...args: MaybeContextualArg<any>
  ) {
    this.args = args;
  }

  /**
   * @param {string} id - the conversation id.
   * @returns {Promise<void>} resolves for a known conversation.
   * @throws {HarnessError} `SessionNotFoundError` (404) for an unknown conversation.
   */
  async check(id: string): Promise<void> {
    await this.deps.sessions.getSession(id, ...this.args);
  }

  /**
   * @param {string} id - the conversation id.
   * @param {function(unknown=): Promise<void>} changed - called with `{ channel, data }` for each
   * durable `session/event` and each `llm/stream` piece of the conversation.
   * @returns {Promise<function(): void>} ends the subscription to the bridge frames.
   */
  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    const subscription = this.deps.bridge.frames(this.args).subscribe({
      next: (frame) => {
        if (
          frame.channel !== SESSION_EVENT_CHANNEL &&
          frame.channel !== LLM_STREAM_CHANNEL
        ) {
          return;
        }
        if (!frame.sessionId || frame.sessionId !== id) return;
        void changed({
          channel: frame.channel,
          data: withoutProviderReplay(frame.data),
        });
      },
      error: () => undefined,
    });
    const stopDeleted = this.deps.sessions.onSessionDeleted?.((deleted) => {
      if (deleted === id) void changed();
    });
    return () => {
      subscription.unsubscribe();
      stopDeleted?.();
    };
  }
}
