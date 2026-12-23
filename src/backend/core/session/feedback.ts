import { HarnessError } from "../../../shared/errors";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_RECORD_EVENT,
  isFeedbackCategory,
} from "../../../shared/commands/types";
import type { FeedbackRecord } from "../../../shared/commands/types";
import { scrubSensitivePatterns } from "../llm/redaction";

/**
 * @description Session log surface needed to record feedback
 * @interface FeedbackSessionLog
 * @category Session
 */
export interface FeedbackSessionLog {
  append(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: any[]
  ): Promise<{ seq: number } | unknown>;
}

/**
 * @description Trim and redact a feedback remark before it is persisted
 * @summary Uses the core secret scrubber and keeps the `[REDACTED]` marker
 * used by the command dispatcher so every command-plane surface redacts
 * identically.
 * @param {string} text - raw remark.
 * @return {string} the trimmed, redacted remark.
 * @function redactFeedbackText
 * @category Session
 */
function redactFeedbackText(text: string): string {
  return scrubSensitivePatterns(text).replaceAll("[redacted]", "[REDACTED]");
}

/**
 * @description Record one feedback remark as a durable `feedback/record` event
 * @summary Trims and redacts the description, rejects an unknown category with
 * 400, omits an empty description, and returns the appended event's sequence.
 * The event is log-only and never reaches the model request.
 * @param {FeedbackSessionLog} sessions - session log to append to.
 * @param {string} sessionId - the session the remark describes.
 * @param {FeedbackRecord} entry - category, remark and recording surface.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<number>} the appended event's sequence.
 * @throws {HarnessError} `ValidationError` 400 when the category is unknown.
 * @function recordFeedback
 * @category Session
 */
export async function recordFeedback(
  sessions: FeedbackSessionLog,
  sessionId: string,
  entry: FeedbackRecord,
  ...args: any[]
): Promise<number> {
  if (typeof sessionId !== "string" || !sessionId.trim().length) {
    throw new HarnessError(
      "A feedback record requires a session id",
      "ValidationError",
      400
    );
  }
  const category = entry?.category;
  if (category !== undefined && !isFeedbackCategory(category)) {
    throw new HarnessError(
      `Unknown feedback category "${String(category)}" (expected one of: ${FEEDBACK_CATEGORIES.join(", ")})`,
      "ValidationError",
      400
    );
  }
  if (entry?.source !== "command" && entry?.source !== "dialog") {
    throw new HarnessError(
      "A feedback record requires source command or dialog",
      "ValidationError",
      400
    );
  }
  const description =
    typeof entry.description === "string"
      ? redactFeedbackText(entry.description.trim())
      : "";
  const event = await sessions.append(
    sessionId,
    FEEDBACK_RECORD_EVENT,
    {
      source: entry.source,
      ...(category !== undefined ? { category } : {}),
      ...(description.length > 0 ? { description } : {}),
    },
    ...args
  );
  const seq = (event as { seq?: unknown } | undefined)?.seq;
  return typeof seq === "number" ? seq : 0;
}
