import { describe, expect, it } from "vitest";
import { sessionTranscript } from "./harness-session-transcript";
import type { HarnessSessionEvent } from "./workspace-api";

function event(seq: number, type: string, payload: Record<string, unknown>): HarnessSessionEvent {
  return { id: `s:${seq}`, sessionId: "s", seq, type, payload, ts: seq } as HarnessSessionEvent;
}

describe("session transcript interrupted answer", () => {
  it("shows a stored interrupted answer with its state after a reload", () => {
    const { messages } = sessionTranscript([
      event(1, "turn/start", { turnId: "t1", inputId: "u1" }),
      event(2, "user/message", { id: "u1", role: "user", content: "go on" }),
      event(3, "assistant/message", {
        interrupted: true,
        message: {
          id: "a1",
          role: "assistant",
          content: [
            { type: "reasoning", text: "thinking" },
            { type: "text", text: "half an answer" },
          ],
        },
      }),
      event(4, "step/end", { turnId: "t1", step: 0, cancelled: true }),
      event(5, "turn/end", { turnId: "t1", status: "cancelled" }),
    ]);
    const assistant = (messages as unknown as Array<Record<string, any>>).find((message) => message["role"] === "assistant");
    expect(assistant?.["metadata"]["interrupted"]).toBe(true);
    expect(assistant?.["parts"]).toEqual([
      { type: "reasoning", text: "thinking", state: "done" },
      { type: "text", text: "half an answer", state: "done" },
    ]);
  });

  it("does not mark a normal answer as interrupted", () => {
    const { messages } = sessionTranscript([
      event(1, "turn/start", { turnId: "t1", inputId: "u1" }),
      event(2, "user/message", { id: "u1", role: "user", content: "hi" }),
      event(3, "assistant/message", {
        message: { id: "a1", role: "assistant", content: [{ type: "text", text: "hello" }] },
      }),
      event(4, "turn/end", { turnId: "t1", status: "done" }),
    ]);
    const assistant = (messages as unknown as Array<Record<string, any>>).find((message) => message["role"] === "assistant");
    expect(assistant?.["metadata"]["interrupted"]).toBeUndefined();
  });

  it("marks a message that was stopped before its turn began, and no other", () => {
    const { messages } = sessionTranscript([
      event(1, "user/message", { id: "u1", role: "user", content: "never ran", stopped: true }),
      event(2, "turn/start", { turnId: "t1", inputId: "u2" }),
      event(3, "user/message", { id: "u2", role: "user", content: "hi" }),
    ]);
    const marks = (messages as unknown as Array<Record<string, any>>).map((message) => message["metadata"]["cancelled"]);
    expect(marks).toEqual([true, undefined]);
  });
});
