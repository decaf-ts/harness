/**
 * @module harness-chat/ui/helpers/failed-turns
 * @description One failure row per failed turn of the transcript.
 */
import type { SessionTurnProjection } from "@decaf-ts/harness/shared";
import type { AgentChatMessageView } from "@decaf-ts/harness-chat/shared";

/** Text the chat service gives to a turn that was cancelled: the turn line already says it stopped. */
const CANCELLED = "agent.chat.status.cancelled";

/**
 * @description Separate what a failed reply already said from its failure
 * @summary A live failure arrives inside the message of the reply. Its text and tools become an assistant
 * row, followed by the error row. A cancelled turn is no failure and keeps only the reply.
 * @param {AgentChatMessageView[]} messages Rows of the chat service.
 * @return {AgentChatMessageView[]} the transcript rows.
 */
export function splitFailedReplies(messages: AgentChatMessageView[]): AgentChatMessageView[] {
  return messages.flatMap((message) => {
    if (message.role !== "error") return [message];
    const { parts, ...failure } = message;
    const reply: AgentChatMessageView[] = parts?.length
      ? [
          {
            ...message,
            role: "assistant",
            content: parts.map((part) => (part.kind === "text" ? part.text : "")).join(""),
          },
        ]
      : [];
    if (message.content === CANCELLED) return reply;
    return [...reply, { ...failure, id: reply.length ? `${message.id}:error` : message.id }];
  });
}

/**
 * @description Give every failed turn its one failure row
 * @summary A failed turn of the session log with no error row before the next user message gets one at its
 * end. The first error row of a turn is named after the message that opened it, so the row stays the same
 * element, announced once, when the transcript catches up with the log.
 * @param {AgentChatMessageView[]} messages Rows of {@link splitFailedReplies}.
 * @param {readonly SessionTurnProjection[]} turns Turns of the session log.
 * @param {boolean} running Whether the last turn still runs; its own failure row is then on its way.
 * @return {AgentChatMessageView[]} the rows to draw.
 */
export function withFailedTurns(
  messages: AgentChatMessageView[],
  turns: readonly SessionTurnProjection[],
  running: boolean
): AgentChatMessageView[] {
  const failed = new Map(
    turns.filter((turn) => turn.status === "failed" && turn.inputId).map((turn) => [turn.inputId, turn])
  );
  const rows: AgentChatMessageView[] = [];
  let opener: AgentChatMessageView | undefined;
  let announced = false;
  const close = (last: boolean): void => {
    const turn = opener && failed.get(opener.durableId ?? opener.id);
    if (!opener || !turn || announced || (last && running)) return;
    rows.push({
      id: `${opener.id}:failed`,
      role: "error",
      content: turn.error?.message ?? "",
      attachments: [],
      knowledgeSourceIds: [],
      createdAt: "",
    });
  };
  for (const message of messages) {
    if (message.role === "user") {
      close(false);
      opener = message;
      announced = false;
    }
    if (message.role === "error" && opener && !announced) {
      announced = true;
      rows.push({ ...message, id: `${opener.id}:failed` });
    } else rows.push(message);
  }
  close(true);
  return rows;
}

/** The user message that opened the turn of a failure row. */
export function openerOf(rows: AgentChatMessageView[], failure: AgentChatMessageView): AgentChatMessageView | undefined {
  return rows.slice(0, rows.findIndex((row) => row.id === failure.id)).filter((row) => row.role === "user").at(-1);
}

/** Whether the failure row of the last turn already tells the error, also with command rows after it. */
export function tellsError(rows: AgentChatMessageView[], error: string | null): boolean {
  if (rows.at(-1)?.role === "error") return true;
  const last = rows.filter((row) => row.role !== "command").at(-1);
  return last?.role === "error" && last.content === error;
}
