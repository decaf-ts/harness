import type { MaybeContextualArg } from "@decaf-ts/core";
import { asHarnessError, HarnessError } from "../../../../shared/errors";
import type { CompactionService } from "../../session/CompactionService";
import { SessionLogService } from "../../session/SessionLogService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  COMPACT_REQUEST_EVENT_TYPE,
  COMPACT_TOOL_NAME,
  type CompactRequestEventPayload,
} from "./compact";

export { COMPACT_TOOL_NAME } from "./compact";

const COMPACT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    force: {
      type: "boolean",
      description:
        "Compact even when the summary would not reduce the projected token count.",
    },
  },
};

export class CompactTool extends Tool {
  readonly name = COMPACT_TOOL_NAME;

  readonly description =
    "Compact older conversation history into a durable summary. Records the request before the attempt and returns how many messages/tokens were folded.";

  readonly parameters = COMPACT_PARAMETERS;

  constructor(
    private readonly compaction: CompactionService,
    private readonly sessions: SessionLogService
  ) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const sessionId = context?.sessionId;
    if (typeof sessionId !== "string" || sessionId.length === 0) {
      throw new HarnessError(
        "A session id is required to compact history",
        "CompactRequestError"
      );
    }
    const force = args?.force === true;
    const payload: CompactRequestEventPayload = {
      sessionId,
      reason: "manual",
      force,
      requestedAt: Date.now(),
    };

    let request;
    try {
      request = await this.sessions.append(
        sessionId,
        COMPACT_REQUEST_EVENT_TYPE,
        payload as unknown as Record<string, any>,
        ...ctxArgs
      );
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to record the compact request for session "${sessionId}"`,
        "CompactRequestError"
      );
    }

    let result;
    try {
      result = await this.compaction.compact(
        sessionId,
        { reason: "manual", force },
        ...ctxArgs
      );
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to compact session "${sessionId}"`,
        "CompactExecutionError"
      );
    }

    const meta: Record<string, any> = {
      requestEventId: request.id,
      requestSeq: request.seq,
      compacted: result.compacted,
      reason: result.reason,
      strategy: result.strategy,
      tokensBefore: result.tokensBefore,
      tokensAfter: result.tokensAfter,
      coveredMessageCount: result.coveredMessageCount ?? 0,
      retainedMessageCount: result.retainedMessageCount ?? 0,
      sessionId,
    };
    if (result.event) {
      meta.compactionEventId = result.event.id;
      meta.compactionSeq = result.event.seq;
    }

    if (!result.compacted) {
      return {
        content:
          "The compact request was recorded, but there is no compactable history to fold yet.",
        meta,
      };
    }

    return {
      content: `Compacted ${meta.coveredMessageCount} message(s) (~${result.tokensBefore} -> ${result.tokensAfter} tokens, ${result.strategy}).`,
      meta,
    };
  }
}
