import type { UIMessage } from "ai";
import { eventTurnId, projectSessionCommands } from "@decaf-ts/harness/shared";
import type {
  SessionCommandProjection,
  SessionEvent,
} from "@decaf-ts/harness/shared";
import type { HarnessSessionEvent } from "@decaf-ts/harness-core/ui/common";

type ChatMessages = UIMessage[];

/** A turn of the log that has not ended at the point being read. */
interface OpenTurn {
  start: HarnessSessionEvent;
  /** Id of the user message that opened it, empty when the log has none. */
  inputId: string;
}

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

/** Agent that wrote an assistant message, when the durable event names one (`source.kind` is `agent`). */
function transcriptAuthorOf(
  payload: Record<string, any>
): { id: string; name: string; taskId?: string } | undefined {
  const source = payload?.["source"];
  if (!source || typeof source !== "object" || Array.isArray(source)) return undefined;
  const record = source as Record<string, unknown>;
  if (record["kind"] !== "agent") return undefined;
  const id = record["agentProfileId"];
  const name = record["name"];
  if (typeof id !== "string" || !id.length || typeof name !== "string" || !name.length) return undefined;
  const taskId = record["taskId"];
  return { id, name, ...(typeof taskId === "string" && taskId.length ? { taskId } : {}) };
}

/** Recorded non-human producer of a user message, shown as a turn-trigger notice. */
function transcriptTriggerOf(
  payload: Record<string, any>
): { kind: string } | undefined {
  const source = payload?.["source"];
  if (!source || typeof source !== "object" || Array.isArray(source)) return undefined;
  const kind = (source as Record<string, unknown>)["kind"];
  if (typeof kind !== "string" || kind.length === 0 || kind === "user") return undefined;
  return { kind };
}

/** One attachment chip rebuilt from a durable publication of the log. */
interface TranscriptAttachment {
  id: string;
  attachmentId: string;
  name: string;
  mime: string;
  size: number;
}

function transcriptAttachmentOf(value: unknown): TranscriptAttachment | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id =
    typeof record["id"] === "string" && record["id"].length > 0
      ? record["id"]
      : undefined;
  if (!id) return null;
  const name =
    typeof record["filename"] === "string" && record["filename"].length > 0
      ? record["filename"]
      : typeof record["name"] === "string" && record["name"].length > 0
        ? record["name"]
        : "attachment";
  const mime =
    typeof record["contentType"] === "string" &&
    record["contentType"].length > 0
      ? record["contentType"]
      : typeof record["mime"] === "string" && record["mime"].length > 0
        ? record["mime"]
        : "application/octet-stream";
  const size =
    typeof record["size"] === "number" && Number.isFinite(record["size"])
      ? record["size"]
      : 0;
  return { id, attachmentId: id, name, mime, size };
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
 * `failed` appends a `data-error` assistant row; a `turn/start` that replaces a
 * turn that never ends appends the same row with the interrupted message key. A turn that ends
 * after a later one began, or that is `live`, is not replaced: the two overlap. Both rows name the user
 * message that opened their turn in `metadata.inputId`, empty when the log has none.
 * `pending` is `true` while a turn has no `turn/end`. User rows keep the
 * durable message `payload.id` so a turn's `inputId` matches the reopened message, and `metadata.cancelled`
 * when the message was stopped before its turn began. Durable `image` and `file`
 * attachment blocks — or the attachment projections old payloads kept — become
 * `metadata.attachments`, so a reopened message shows the same attachments.
 * A user message with a non-user durable `source.kind` (goal round, schedule)
 * keeps its role and content and carries `metadata.trigger` so the chat draws
 * it as a turn-trigger notice instead of a user bubble.
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @param {HarnessSessionEvent} [live] - the `turn/start` of the turn known to run.
 * @return {{messages: ChatMessages, pending: boolean}} the transcript.
 * @function sessionTranscript
 * @category Client
 */
export function sessionTranscript(
  events: HarnessSessionEvent[],
  live?: HarnessSessionEvent
): {
  messages: ChatMessages;
  pending: boolean;
} {
  const messages: Array<Record<string, any>> = [];
  const tools = new Map<string, { part: Record<string, any>; turn?: OpenTurn }>();
  const commandRows = new Map<number, SessionCommandProjection>();
  for (const row of projectSessionCommands(
    events as unknown as SessionEvent[]
  )) {
    commandRows.set(row.seq, row);
  }
  /** Turns that began and did not end yet, oldest first. */
  const open: OpenTurn[] = [];
  const endless = new Set(openTurns(events).filter((start) => start.seq !== live?.seq));
  /** A call without a result when its turn is over never ran to its end. */
  const failOpenTools = (over?: OpenTurn): void => {
    for (const { part, turn } of tools.values()) {
      if (turn !== over || part["state"] !== "input-available") continue;
      Object.assign(part, { state: "output-error", errorText: "" });
    }
  };
  const pushError = (id: string, message: string, ts: number, inputId: string): void => {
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
      const cut = open.findIndex((turn) => endless.has(turn.start));
      if (cut >= 0) {
        const [turn] = open.splice(cut, 1);
        failOpenTools(turn);
        pushError(
          `${event.id}:interrupted`,
          "harness.workspace.chat.error.interrupted",
          event.ts,
          turn!.inputId
        );
      }
      open.push({
        start: event,
        inputId: typeof payload["inputId"] === "string" ? payload["inputId"] : "",
      });
      continue;
    }
    if (event.type === "turn/end") {
      const at = closedBy(event, open.map((turn) => turn.start));
      const [turn] = at < 0 ? [] : open.splice(at, 1);
      failOpenTools(turn);
      const status = payload["status"];
      if (status === "error" || status === "failed") {
        pushError(
          `${event.id}:error`,
          transcriptErrorMessage(payload),
          event.ts,
          turn?.inputId ?? ""
        );
      }
      continue;
    }
    if (event.type === "tool/result") {
      const callId = payload["call"]?.id ?? payload["result"]?.callId;
      const part = tools.get(callId)?.part;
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
    const attachments: TranscriptAttachment[] = [];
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
        const named = eventTurnId(event);
        tools.set(block["id"], {
          part,
          turn: open.find(({ start }) => named !== undefined && eventTurnId(start) === named) ?? open.at(-1),
        });
        parts.push(part);
      } else if (block["type"] === "image" || block["type"] === "file") {
        const attachment = transcriptAttachmentOf(block["attachment"]);
        if (attachment) attachments.push(attachment);
      }
    }
    if (role === "user" && attachments.length === 0 && Array.isArray(payload["attachments"])) {
      for (const entry of payload["attachments"]) {
        const attachment = transcriptAttachmentOf(entry);
        if (attachment) attachments.push(attachment);
      }
    }
    if (parts.length || attachments.length) {
      const messageId =
        role === "user" && typeof payload["id"] === "string" && payload["id"].length > 0
          ? payload["id"]
          : event.id;
      const trigger = role === "user" ? transcriptTriggerOf(payload) : undefined;
      const author = role === "assistant" ? transcriptAuthorOf(payload) : undefined;
      // Logs from before `inputId`: the first user message of the turn opened it.
      const present = open.at(-1);
      if (role === "user" && present) present.inputId ||= messageId;
      messages.push({
        id: messageId,
        role,
        parts,
        metadata: {
          createdAt: new Date(event.ts).toISOString(),
          ...(role === "assistant" && payload["interrupted"] === true
            ? { interrupted: true }
            : {}),
          ...(author ? { author } : {}),
          // A message stopped while it waited has no turn in the log that says so.
          ...(role === "user" && payload["stopped"] === true ? { cancelled: true } : {}),
          ...(trigger ? { trigger } : {}),
          ...(attachments.length ? { attachments } : {}),
        },
      });
    }
  }

  return { messages: messages as unknown as ChatMessages, pending: open.length > 0 };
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

/** Position of the open turn that an end closes: the one it names, or the latest one when either has no id. */
function closedBy(end: HarnessSessionEvent, open: readonly HarnessSessionEvent[]): number {
  const id = eventTurnId(end);
  for (let index = open.length - 1; index >= 0; index--) {
    const started = eventTurnId(open[index]!);
    if (id === undefined || started === undefined || started === id) return index;
  }
  return -1;
}

/**
 * @description Starts of the turns that a log leaves open
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @return {HarnessSessionEvent[]} every `turn/start` without an end, oldest first.
 * @function openTurns
 * @category Client
 */
export function openTurns(events: readonly HarnessSessionEvent[]): HarnessSessionEvent[] {
  const open: HarnessSessionEvent[] = [];
  for (const event of events) {
    if (event.type === "turn/start") open.push(event);
    else if (event.type === "session/end-seed") open.length = 0;
    else if (TURN_CLOSERS.has(event.type)) {
      const at = closedBy(event, open);
      if (at >= 0) open.splice(at, 1);
    }
  }
  return open;
}

/**
 * @description Find the start of the turn that a session log leaves open
 * @summary Each end closes the turn it names, so a long turn stays open behind a short one that began later
 * and ended. With more than one open, the latest: the others were cut, or are found once it ends.
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @return {HarnessSessionEvent | undefined} the last `turn/start` without an end, or `undefined` when all ended.
 * @function openTurnStart
 * @category Client
 */
export function openTurnStart(events: HarnessSessionEvent[]): HarnessSessionEvent | undefined {
  return openTurns(events).at(-1);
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
    if (event.type === "turn/end" && open && closedBy(event, [open]) === 0) open = undefined;
    ended.push(event);
    if (event.type === "turn/start") open = event;
  }
  if (!running) end(interrupted);
  return ended;
}
