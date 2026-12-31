import type { SessionEvent } from "../../../shared/session/models";
import { scanAgentCalls } from "../../../shared/agents/call-name";

/** Most lines a room feed gives at once. */
const ROOM_FEED_MAX_LINES = 40;

/** Most characters of line text a room feed gives at once. */
const ROOM_FEED_MAX_CHARS = 32_000;

/**
 * @description One line of a room: what the person or an agent said
 * @summary `author` is `Person` for the person, or the name of the agent that answered.
 * @interface RoomLine
 * @category Tasks
 */
export interface RoomLine {
  /** Sequence of the event in the room log. */
  seq: number;
  /** Who said it: `Person` or the name of the agent. */
  author: string;
  /** The text said, with attachments named. */
  text: string;
}

/**
 * @description Lines of the room: messages of the person and answers of the agents, with who said each
 * @summary A notice (`source.kind` present and not `agent`) is no line; neither is any other event.
 * An answer cut by a stop stays a line. Attachment blocks are named in the line text.
 * @param {readonly SessionEvent[]} events - the room log, oldest first.
 * @param {ReadonlyMap<string, string>} names - display name by agent profile id.
 * @returns {RoomLine[]} the lines of the room, in log order.
 * @function roomLines
 * @category Tasks
 */
export function roomLines(
  events: readonly SessionEvent[],
  names: ReadonlyMap<string, string>
): RoomLine[] {
  const lines: RoomLine[] = [];
  for (const event of events) {
    const payload = (event.payload ?? {}) as Record<string, any>;
    const seq = typeof event.seq === "number" ? event.seq : 0;
    const source =
      payload.source && typeof payload.source === "object"
        ? (payload.source as Record<string, unknown>)
        : undefined;
    const kind = source?.kind;
    const message =
      payload.message && typeof payload.message === "object"
        ? (payload.message as Record<string, unknown>)
        : payload;
    if (event.type === "user/message") {
      if (kind !== undefined && kind !== "user") continue;
      lines.push({ seq, author: "Person", text: roomMessageText(message.content) });
      continue;
    }
    if (event.type === "assistant/message") {
      if (kind !== undefined && kind !== "agent") continue;
      const agentId =
        typeof source?.agentProfileId === "string"
          ? source.agentProfileId
          : typeof payload.agentId === "string"
            ? payload.agentId
            : undefined;
      const author =
        (agentId ? names.get(agentId) : undefined) ??
        (typeof source?.name === "string" && source.name.length > 0
          ? source.name
          : undefined) ??
        (typeof payload.agentId === "string" ? payload.agentId : "Agent");
      lines.push({ seq, author, text: roomMessageText(message.content) });
    }
  }
  return lines;
}

/**
 * @description What this agent has not read: after `since`, or the last 40 lines; at most 32,000 characters, the newest kept
 * @summary Only whole lines are kept: the newest lines that fit the limits, the oldest left out.
 * @param {readonly RoomLine[]} lines - every line of the room, oldest first.
 * @param {number | undefined} since - the last sequence the agent read, or `undefined` on its first turn.
 * @returns {{ lines: RoomLine[]; last: number }} the lines to give the agent and the newest sequence included.
 * @function roomFeed
 * @category Tasks
 */
export function roomFeed(
  lines: readonly RoomLine[],
  since: number | undefined
): { lines: RoomLine[]; last: number } {
  const after =
    since === undefined
      ? [...lines]
      : lines.filter((line) => line.seq > since);
  const window = after.slice(-ROOM_FEED_MAX_LINES);
  const kept: RoomLine[] = [];
  let chars = 0;
  for (let index = window.length - 1; index >= 0; index -= 1) {
    const line = window[index];
    if (chars + line.text.length > ROOM_FEED_MAX_CHARS) break;
    chars += line.text.length;
    kept.push(line);
  }
  kept.reverse();
  const last = kept.length
    ? kept[kept.length - 1].seq
    : since === undefined
      ? (lines.length ? lines[lines.length - 1].seq : 0)
      : since;
  return { lines: kept, last };
}

/**
 * @description Agents of the room that a text calls, in order, without its author
 * @summary A call is `@agent:<call name>` written in the text, matched against the call names of the
 * room's members; each agent comes back once, in the order of the text, and the author is never called.
 * @param {string} text - the text to scan.
 * @param {string} author - agent profile id of who wrote the text.
 * @param {ReadonlyMap<string, string>} members - call name by agent profile id of the room.
 * @returns {string[]} the agent profile ids called, in the order of the text.
 * @function roomCalls
 * @category Tasks
 */
export function roomCalls(
  text: string,
  author: string,
  members: ReadonlyMap<string, string>
): string[] {
  const called: string[] = [];
  if (!text || typeof text !== "string") return called;
  const byCallName = new Map<string, string>();
  for (const [agentId, callName] of members) {
    if (!agentId || agentId === author || !callName) continue;
    if (!byCallName.has(callName)) byCallName.set(callName, agentId);
  }
  for (const call of scanAgentCalls(text)) {
    const agentId = byCallName.get(call.callName);
    if (!agentId || called.includes(agentId)) continue;
    called.push(agentId);
  }
  return called;
}

/**
 * @description Text of a message content: its text blocks and the names of its attachments
 * @param {unknown} content - a string or the blocks of a message.
 * @returns {string} the text, blocks joined by a line.
 * @function roomMessageText
 * @category Tasks
 */
export function roomMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const entry = block as Record<string, unknown>;
    if (
      typeof entry.text === "string" &&
      (entry.type === undefined || entry.type === "text")
    ) {
      parts.push(entry.text);
      continue;
    }
    if (entry.type === "file" || entry.type === "image") {
      const reference =
        entry.attachment && typeof entry.attachment === "object"
          ? (entry.attachment as Record<string, unknown>)
          : undefined;
      const filename =
        typeof reference?.filename === "string" && reference.filename.length
          ? reference.filename
          : "attachment";
      const id =
        typeof reference?.id === "string" && reference.id.length
          ? ` (${reference.id})`
          : "";
      parts.push(`[attachment: ${filename}${id}]`);
    }
  }
  return parts.join("\n");
}
