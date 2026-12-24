import type { UIMessage } from "ai";
import { projectSessionCommands } from "@decaf-ts/harness/shared";
import type {
  SessionCommandProjection,
  SessionEvent,
} from "@decaf-ts/harness/shared";
import type { HarnessSessionEvent } from "./workspace-api";

type ChatMessages = UIMessage[];

/** Build the durable transcript message of one projected slash-command row. */
function commandTranscriptMessage(
  row: SessionCommandProjection
): Record<string, any> {
  const linked = row.linkedEvent
    ? {
        type: row.linkedEvent.type,
        payload: (row.linkedEvent.payload ?? {}) as Record<string, any>,
      }
    : undefined;
  return {
    id: `command:${row.commandId}`,
    role: "assistant",
    parts: [
      {
        type: "data-command",
        data: {
          commandId: row.commandId,
          name: row.name,
          ...(row.rawInput !== undefined ? { rawInput: row.rawInput } : {}),
          status: row.status,
          ...(row.text !== undefined ? { text: row.text } : {}),
          ...(linked ? { linked } : {}),
        },
      },
    ],
    metadata: { createdAt: new Date(row.ts).toISOString() },
  };
}

/** Extracts the failure message carried by a failed `turn/end` event payload. */
function transcriptErrorMessage(payload: Record<string, any>): string {
  const error = payload["error"];
  if (typeof error === "string" && error.length > 0) return error;
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>)["message"];
    if (typeof message === "string" && message.length > 0) return message;
  }
  const message = payload["message"];
  if (typeof message === "string" && message.length > 0) return message;
  return "harness.workspace.turn.error_unknown";
}

/**
 * @description Project a durable session log into chat transcript messages
 * @summary Keeps user and assistant messages in log order and attaches each tool
 * result to the call that requested it. A `turn/end` with status `error` or
 * `failed` appends a `data-error` assistant row; a `turn/start` that replaces an
 * unfinished turn appends the same row with the interrupted message key. Both rows name the user
 * message that opened their turn in `metadata.inputId`, empty when the log has none.
 * `pending` is `true` while the last turn has no `turn/end`. User rows keep the
 * durable message `payload.id` so a turn's `inputId` matches the reopened message.
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @return {{messages: ChatMessages, pending: boolean}} the transcript.
 * @function sessionTranscript
 * @category Client
 */
export function sessionTranscript(events: HarnessSessionEvent[]): {
  messages: ChatMessages;
  pending: boolean;
} {
  const messages: Array<Record<string, any>> = [];
  const tools = new Map<string, Record<string, any>>();
  const commandRows = new Map<number, SessionCommandProjection>();
  for (const row of projectSessionCommands(
    events as unknown as SessionEvent[]
  )) {
    commandRows.set(row.seq, row);
  }
  let pending = false;
  /** A call without a result when its turn is over never ran to its end. */
  const failOpenTools = (): void => {
    for (const part of tools.values()) {
      if (part["state"] === "input-available") Object.assign(part, { state: "output-error", errorText: "" });
    }
  };
  /** Id of the user message that opened the present turn. */
  let inputId = "";
  const pushError = (id: string, message: string, ts: number): void => {
    messages.push({
      id,
      role: "assistant",
      parts: [{ type: "data-error", data: { message } }],
      metadata: { createdAt: new Date(ts).toISOString(), inputId },
    });
  };

  for (const event of events) {
    const payload = event.payload ?? {};
    if (event.type === "command/run") {
      const row = commandRows.get(event.seq);
      if (row) messages.push(commandTranscriptMessage(row));
      continue;
    }
    if (event.type === "turn/start") {
      failOpenTools();
      if (pending) {
        pushError(
          `${event.id}:interrupted`,
          "harness.workspace.chat.error.interrupted",
          event.ts
        );
      }
      pending = true;
      inputId = typeof payload["inputId"] === "string" ? payload["inputId"] : "";
      continue;
    }
    if (event.type === "turn/end") {
      pending = false;
      failOpenTools();
      const status = payload["status"];
      if (status === "error" || status === "failed") {
        pushError(
          `${event.id}:error`,
          transcriptErrorMessage(payload),
          event.ts
        );
      }
      continue;
    }
    if (event.type === "tool/result") {
      const callId = payload["call"]?.id ?? payload["result"]?.callId;
      const part = tools.get(callId);
      if (!part) continue;
      const { content, isError } = payload["result"] ?? {};
      part["state"] = isError ? "output-error" : "output-available";
      part[isError ? "errorText" : "output"] = content;
    }
    if (event.type !== "user/message" && event.type !== "assistant/message") {
      continue;
    }

    const role = event.type === "user/message" ? "user" : "assistant";
    const content = (role === "user" ? payload : payload["message"])?.content;
    const blocks: Array<Record<string, any>> = Array.isArray(content)
      ? content
      : [{ type: "text", text: content }];
    const parts: Array<Record<string, any>> = [];
    for (const block of blocks) {
      if (
        (block["type"] === "text" || block["type"] === "reasoning") &&
        block["text"]
      ) {
        parts.push({
          type: block["type"],
          text: String(block["text"]),
          state: "done",
        });
      } else if (block["type"] === "tool-call") {
        const part: Record<string, any> = {
          type: `tool-${block["name"]}`,
          toolCallId: block["id"],
          toolName: block["name"],
          state: "input-available",
          input: block["arguments"],
        };
        tools.set(block["id"], part);
        parts.push(part);
      }
    }
    if (parts.length) {
      const messageId =
        role === "user" && typeof payload["id"] === "string" && payload["id"].length > 0
          ? payload["id"]
          : event.id;
      // Logs from before `inputId`: the first user message of the turn opened it.
      if (role === "user" && pending) inputId ||= messageId;
      messages.push({
        id: messageId,
        role,
        parts,
        metadata: { createdAt: new Date(event.ts).toISOString() },
      });
    }
  }

  return { messages: messages as unknown as ChatMessages, pending };
}

/**
 * @description Find the user message that follows a message in the session log
 * @summary Durable events only, so turns that the current screen does not show count too.
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @param {string} messageId - durable id of a message: its event id, or the `payload.id` of a user message.
 * @return {string | undefined} the durable id of the next user message, or `undefined` when the log
 * does not hold `messageId` or nothing follows it.
 * @function nextUserMessageId
 * @category Client
 */
export function nextUserMessageId(
  events: HarnessSessionEvent[],
  messageId: string
): string | undefined {
  const index = events.findIndex(
    (event) =>
      event.id === messageId ||
      (event.type === "user/message" && event.payload?.["id"] === messageId)
  );
  if (index < 0) return undefined;
  const next = events.slice(index + 1).find((event) => event.type === "user/message");
  return next ? next.payload?.["id"] || next.id : undefined;
}

/**
 * @description Append durable GenUI action turns to an existing live transcript
 * @summary Preserves the current messages (and their live block components) so part ids
 * and per-block action provenance stay stable across the action turn end, and appends only
 * messages projected from the last `genui/action` event onward whose ids are not already in
 * the current transcript. Slicing from the last action keeps earlier normal turns out of the
 * projection so their live and durable ids cannot duplicate them.
 * @param {HarnessSessionEvent[]} events - durable session events in ascending `seq`.
 * @param {ChatMessages} current - messages currently rendered in the SDK chat.
 * @return {ChatMessages} the current list plus any new action-turn messages (same reference when none).
 * @function mergeActionTranscript
 * @category Client
 */
export function mergeActionTranscript(
  events: HarnessSessionEvent[],
  current: ChatMessages
): ChatMessages {
  let actionIndex = -1;
  for (let index = events.length - 1; index >= 0; index--) {
    if (events[index]?.type === "genui/action") {
      actionIndex = index;
      break;
    }
  }
  if (actionIndex < 0) return current;
  const { messages: durable } = sessionTranscript(events.slice(actionIndex));
  const existing = new Set(
    (current as unknown as Array<{ id?: unknown }>).map((message) =>
      String(message?.id ?? "")
    )
  );
  const appended = (durable as unknown as Array<{ id?: unknown }>).filter(
    (message) => !existing.has(String(message?.id ?? ""))
  );
  if (!appended.length) return current;
  return [
    ...(current as unknown as Array<Record<string, any>>),
    ...appended,
  ] as unknown as ChatMessages;
}

/**
 * @description Append finished slash-command rows to an existing live transcript
 * @summary Reads the durable history after a dispatch and appends the command
 * rows whose ids are not already rendered (same append rule as
 * {@link mergeActionTranscript}), so the new row appears without a reload and
 * keeps one identity with the reopened session.
 * @param {HarnessSessionEvent[]} events - durable session events in ascending `seq`.
 * @param {ChatMessages} current - messages currently rendered in the SDK chat.
 * @return {ChatMessages} the current list plus any new command rows (same reference when none).
 * @function mergeCommandTranscript
 * @category Client
 */
export function mergeCommandTranscript(
  events: HarnessSessionEvent[],
  current: ChatMessages
): ChatMessages {
  const durable = projectSessionCommands(
    events as unknown as SessionEvent[]
  ).map(commandTranscriptMessage);
  const existing = new Set(
    (current as unknown as Array<{ id?: unknown }>).map((message) =>
      String(message?.id ?? "")
    )
  );
  const appended = durable.filter(
    (message) => !existing.has(String(message['id'] ?? ""))
  );
  if (!appended.length) return current;
  return [
    ...(current as unknown as Array<Record<string, any>>),
    ...appended,
  ] as unknown as ChatMessages;
}

/** Event types after which a `turn/start` is no longer open; a fork ends its copied turns with `session/end-seed`. */
const TURN_CLOSERS = new Set(["turn/end", "turn/interrupted", "session/end-seed"]);

/**
 * @description Find the start of the turn that a session log leaves open
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @return {HarnessSessionEvent | undefined} the last `turn/start`, or `undefined` when it was closed.
 * @function openTurnStart
 * @category Client
 */
export function openTurnStart(events: HarnessSessionEvent[]): HarnessSessionEvent | undefined {
  const last = events.filter((event) => event.type === "turn/start" || TURN_CLOSERS.has(event.type)).pop();
  return last?.type === "turn/start" ? last : undefined;
}

/**
 * @description Give an end to the turns of a session log that have none and do not run
 * @summary A turn copied by a fork stopped there. A turn at the end of the log that the server does not run
 * was cut when the server stopped: it failed, as interrupted. The added ends have a sequence between two of the log.
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @param {boolean} running - whether the server runs the turn the log leaves open.
 * @return {HarnessSessionEvent[]} the events with every settled turn ended.
 * @function endSettledTurns
 * @category Client
 */
export function endSettledTurns(events: HarnessSessionEvent[], running: boolean): HarnessSessionEvent[] {
  const ended: HarnessSessionEvent[] = [];
  let open: HarnessSessionEvent | undefined;
  const end = (payload: Record<string, unknown>): void => {
    const last = ended[ended.length - 1];
    if (!open || !last) return;
    ended.push({
      id: `${open.id}:end`,
      sessionId: open.sessionId,
      seq: last.seq + 0.5,
      type: "turn/end",
      payload: { turnId: open.payload?.["turnId"], ...payload },
      ts: last.ts,
    });
    open = undefined;
  };
  const interrupted = { status: "failed", error: { message: "harness.workspace.chat.error.interrupted" } };
  for (const event of events) {
    if (event.type === "session/end-seed") end({ status: "cancelled" });
    if (event.type === "turn/interrupted") end(interrupted);
    if (event.type === "turn/end") open = undefined;
    ended.push(event);
    if (event.type === "turn/start") open = event;
  }
  if (!running) end(interrupted);
  return ended;
}
