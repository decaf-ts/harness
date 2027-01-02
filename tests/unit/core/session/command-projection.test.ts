import "reflect-metadata";
import {
  COMMAND_DONE_EVENT,
  COMMAND_RUN_EVENT,
} from "../../../../src/shared/commands/types";
import { projectSessionCommands } from "../../../../src/shared/session/projections/commands";
import type { SessionEvent } from "../../../../src/shared/session/models";
import { describe, it, expect } from "vitest";

function event(
  seq: number,
  type: string,
  payload: Record<string, any>
): SessionEvent {
  return {
    id: `session-1:${seq}`,
    sessionId: "session-1",
    seq,
    type,
    payload,
    ts: 1_000 + seq,
  } as SessionEvent;
}

describe("projectSessionCommands", () => {
  it("C20 the command projection folds one row and links sourceEventSeq", () => {
    const events = [
      event(0, "user/message", { id: "u1", role: "user", content: "hi" }),
      event(1, COMMAND_RUN_EVENT, {
        commandId: "cmd-1",
        name: "compact",
        definitionId: "harness.command.compact",
        rawInput: "",
      }),
      event(2, COMMAND_DONE_EVENT, {
        commandId: "cmd-1",
        result: {
          kind: "success",
          text: "Compacted 2 history items (~40 tokens).",
          sourceEventSeq: 3,
        },
      }),
      event(3, "session/compacted", { coveredMessageCount: 2 }),
      event(4, COMMAND_RUN_EVENT, {
        commandId: "cmd-2",
        name: "feedback",
      }),
      event(5, COMMAND_DONE_EVENT, {
        commandId: "cmd-2",
        result: { kind: "error", text: "Feedback text is required." },
      }),
      event(6, COMMAND_RUN_EVENT, { commandId: "cmd-3", name: "plan" }),
    ];

    const rows = projectSessionCommands(events);

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      commandId: "cmd-1",
      name: "compact",
      definitionId: "harness.command.compact",
      rawInput: "",
      status: "success",
      text: "Compacted 2 history items (~40 tokens).",
      seq: 1,
      ts: 1_001,
    });
    expect(rows[0].linkedEvent).toMatchObject({
      seq: 3,
      type: "session/compacted",
    });
    expect(rows[1]).toMatchObject({
      commandId: "cmd-2",
      name: "feedback",
      status: "error",
      text: "Feedback text is required.",
      seq: 4,
    });
    expect("rawInput" in rows[1]).toBe(false);
    expect(rows[1].linkedEvent).toBeUndefined();
    expect(rows[2]).toMatchObject({
      commandId: "cmd-3",
      name: "plan",
      status: "running",
      seq: 6,
    });
  });
});
