import type { SessionEvent } from "../models";
import type { SessionCommandProjection } from "./interfaces";
import type { SessionCommandStatus } from "./types";

interface MutableSessionCommand {
  commandId: string;
  name: string;
  definitionId?: string;
  rawInput?: string;
  status: SessionCommandStatus;
  text?: string;
  linkedEvent?: SessionEvent;
  seq: number;
  ts: number;
}

/**
 * @description Fold `command/run` and `command/done` events into command rows
 * @summary One row per `commandId`, in `command/run` order. A `command/done`
 * settles its row's status and text; a successful result naming a
 * `sourceEventSeq` that exists in the log attaches that event as
 * `linkedEvent`. Events without a pairing `command/run` contribute no row.
 * @param {readonly SessionEvent[]} events - durable log or normalized live events.
 * @return {SessionCommandProjection[]} the projected command rows.
 * @function projectSessionCommands
 * @category Session
 */
export function projectSessionCommands(
  events: readonly SessionEvent[]
): SessionCommandProjection[] {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const bySeq = new Map<number, SessionEvent>();
  for (const event of ordered) bySeq.set(event.seq, event);
  const rows: MutableSessionCommand[] = [];
  const byId = new Map<string, MutableSessionCommand>();
  for (const event of ordered) {
    const payload = (event.payload ?? {}) as Record<string, any>;
    if (event.type === "command/run") {
      const commandId =
        typeof payload["commandId"] === "string" ? payload["commandId"] : "";
      if (!commandId) continue;
      const row: MutableSessionCommand = {
        commandId,
        name: typeof payload["name"] === "string" ? payload["name"] : "",
        status: "running",
        seq: event.seq,
        ts: Number.isFinite(event.ts) ? event.ts : 0,
      };
      if (typeof payload["definitionId"] === "string" && payload["definitionId"].length > 0) {
        row.definitionId = payload["definitionId"];
      }
      if (typeof payload["rawInput"] === "string") {
        row.rawInput = payload["rawInput"];
      }
      rows.push(row);
      byId.set(commandId, row);
      continue;
    }
    if (event.type === "command/done") {
      const commandId =
        typeof payload["commandId"] === "string" ? payload["commandId"] : "";
      const row = commandId ? byId.get(commandId) : undefined;
      if (!row) continue;
      const result = payload["result"] as
        | { kind?: unknown; text?: unknown; sourceEventSeq?: unknown }
        | undefined;
      row.status = result?.kind === "error" ? "error" : "success";
      if (typeof result?.text === "string") row.text = result.text;
      if (
        result?.kind === "success" &&
        typeof result.sourceEventSeq === "number" &&
        Number.isSafeInteger(result.sourceEventSeq)
      ) {
        const linked = bySeq.get(result.sourceEventSeq);
        if (linked) row.linkedEvent = linked;
      }
    }
  }
  return rows.map((row) => ({
    commandId: row.commandId,
    name: row.name,
    ...(row.definitionId !== undefined ? { definitionId: row.definitionId } : {}),
    ...(row.rawInput !== undefined ? { rawInput: row.rawInput } : {}),
    status: row.status,
    ...(row.text !== undefined ? { text: row.text } : {}),
    ...(row.linkedEvent !== undefined ? { linkedEvent: row.linkedEvent } : {}),
    seq: row.seq,
    ts: row.ts,
  }));
}
