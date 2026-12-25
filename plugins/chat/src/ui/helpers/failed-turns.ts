/**
 * @module harness-chat/ui/helpers/failed-turns
 * @description One failure row per failed turn of the transcript.
 */
import type { SessionTurnProjection } from "@decaf-ts/harness/shared";
import type { AgentChatMessageView } from "@decaf-ts/harness-chat/shared";
import type { ChatTelemetryTurn } from "../components/telemetry/telemetry.component";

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

/** The user message a row answers; a row that names none answers the one before it. */
function openerOf(messages: AgentChatMessageView[], row: AgentChatMessageView): AgentChatMessageView | undefined {
  const users = (list: AgentChatMessageView[]) => list.filter((message) => message.role === "user");
  if (row.inputId === undefined) return users(messages.slice(0, messages.indexOf(row))).at(-1);
  return users(messages).find((message) => message.id === row.inputId || message.durableId === row.inputId);
}

/** The user message of the turn in flight: the last one sent, or the one the reply being written answers. */
function runningOpener(messages: AgentChatMessageView[]): AgentChatMessageView | undefined {
  const last = messages.filter((message) => message.role !== "command").at(-1);
  return last && last.role !== "user" ? openerOf(messages, last) : last;
}

/**
 * @description Give every failed turn its one failure row
 * @summary A turn belongs to the message its `inputId` names, never to the nearest one: a schedule writes user
 * messages in the middle of a turn. A failed turn of the session log with no error row gets one before the next
 * user message, unless the user stopped it. The row is named after its opener, so it stays the same element,
 * announced once, when the transcript catches up with the log.
 * @param {AgentChatMessageView[]} messages Rows of {@link splitFailedReplies}.
 * @param {readonly SessionTurnProjection[]} turns Turns of the session log.
 * @param {boolean} running Whether a turn runs; its own failure row is then on its way.
 * @return {AgentChatMessageView[]} the rows to draw; a failure row has the id of its opener in `inputId`, empty
 * when the transcript has no such message.
 */
export function withFailedTurns(
  messages: AgentChatMessageView[],
  turns: readonly SessionTurnProjection[],
  running: boolean
): AgentChatMessageView[] {
  const failed = new Map(
    turns.filter((turn) => turn.status === "failed" && turn.inputId).map((turn) => [turn.inputId, turn])
  );
  const openers = new Map(
    messages.filter((message) => message.role === "error").map((row) => [row, openerOf(messages, row)])
  );
  const told = new Set(openers.values());
  const waiting = running ? runningOpener(messages) : undefined;
  const drawn = new Set<string>();
  const rows: AgentChatMessageView[] = [];
  let missing: AgentChatMessageView | undefined;
  const flush = (): void => {
    if (missing) rows.push(missing);
    missing = undefined;
  };
  for (const message of messages) {
    if (message.role === "error") {
      const opener = openers.get(message);
      const id = opener ? `${opener.id}:failed` : message.id;
      if (!drawn.has(id)) rows.push({ ...message, id, inputId: opener?.id ?? "" });
      // Rows that name the same turn tell one failure; without a name they can be two.
      else if (message.inputId === undefined) rows.push({ ...message, inputId: opener?.id ?? "" });
      drawn.add(id);
      continue;
    }
    if (message.role === "user") flush();
    rows.push(message);
    const turn = message.role === "user" ? failed.get(message.durableId ?? message.id) : undefined;
    if (!turn || told.has(message) || message === waiting || message.cancelled) continue;
    missing = {
      id: `${message.id}:failed`,
      inputId: message.id,
      role: "error",
      content: turn.error?.message ?? "",
      attachments: [],
      knowledgeSourceIds: [],
      createdAt: "",
    };
  }
  flush();
  return rows;
}

/** Whether the last failure row tells this same error, also with commands or scheduled messages after it. */
export function tellsError(rows: AgentChatMessageView[], error: string | null): boolean {
  const last = rows.filter((row) => row.role !== "command" && row.role !== "user").at(-1);
  return last?.role === "error" && last.content === error;
}

/**
 * Shows a turn the user stopped as stopped: its end may never be read here, and the log then says it failed.
 * A message stopped while it waited has no turn, and gets one that only says so.
 */
export function stopCancelled(
  turns: Map<string, ChatTelemetryTurn>,
  messages: AgentChatMessageView[]
): Map<string, ChatTelemetryTurn> {
  for (const { id, cancelled, createdAt } of messages) {
    if (!cancelled) continue;
    const turn = turns.get(id) ?? { startedAt: Date.parse(createdAt) || 0, entries: [] };
    if (turns.get(id)?.status !== "completed") turns.set(id, { ...turn, status: "stopped" });
  }
  return turns;
}
