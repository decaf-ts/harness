import { describe, expect, it } from "vitest";
import { sessionTranscript } from "./harness-session-transcript";
import type { HarnessSessionEvent } from "@decaf-ts/harness-core/ui/common";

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

  it("the author of an answer, live and read again, is the same", () => {
    const author = { id: "agent-1", name: "Browser QA", taskId: "task-1" };
    const { messages } = sessionTranscript([
      event(1, "turn/start", { turnId: "t1", inputId: "u1" }),
      event(2, "user/message", { id: "u1", role: "user", content: "@Browser QA check the page" }),
      event(3, "assistant/message", {
        message: { id: "room-1-answer", role: "assistant", content: [{ type: "text", text: "Looks good" }] },
        source: { kind: "agent", agentProfileId: "agent-1", name: "Browser QA", taskId: "task-1" },
      }),
      event(4, "turn/end", { turnId: "t1", status: "done" }),
      event(5, "turn/start", { turnId: "t2", inputId: "u2" }),
      event(6, "user/message", { id: "u2", role: "user", content: "plain question" }),
      event(7, "assistant/message", {
        message: { id: "a2", role: "assistant", content: [{ type: "text", text: "Plain answer" }] },
      }),
      event(8, "turn/end", { turnId: "t2", status: "done" }),
    ]);
    const assistants = (messages as unknown as Array<Record<string, any>>).filter(
      (message) => message["role"] === "assistant"
    );
    expect(assistants[0]["metadata"]["author"]).toEqual(author);
    expect(assistants[1]["metadata"]["author"]).toBeUndefined();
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

  it("rebuilds the attachments of a user message from its durable reference blocks", () => {
    const { messages } = sessionTranscript([
      event(1, "user/message", {
        id: "u1",
        role: "user",
        content: [
          { type: "text", text: "look at these" },
          {
            type: "image",
            attachment: { id: "att-img", filename: "pixel.png", contentType: "image/png", size: 70, sha256: "abc" },
          },
          {
            type: "file",
            attachment: { id: "att-note", filename: "note.txt", contentType: "text/plain", size: 23, sha256: "def" },
          },
        ],
      }),
    ]);
    const user = (messages as unknown as Array<Record<string, any>>)[0];
    expect(user?.["metadata"]["attachments"]).toEqual([
      { id: "att-img", attachmentId: "att-img", name: "pixel.png", mime: "image/png", size: 70 },
      { id: "att-note", attachmentId: "att-note", name: "note.txt", mime: "text/plain", size: 23 },
    ]);
    expect(user?.["parts"]).toEqual([{ type: "text", text: "look at these", state: "done" }]);
  });

  it("keeps an attachment-only user message on screen after a reload", () => {
    const { messages } = sessionTranscript([
      event(1, "user/message", {
        id: "u1",
        role: "user",
        content: [
          {
            type: "image",
            attachment: { id: "att-img", filename: "pixel.png", contentType: "image/png", size: 70, sha256: "abc" },
          },
        ],
      }),
    ]);
    const user = (messages as unknown as Array<Record<string, any>>)[0];
    expect(user?.["id"]).toBe("u1");
    expect(user?.["metadata"]["attachments"]).toEqual([
      { id: "att-img", attachmentId: "att-img", name: "pixel.png", mime: "image/png", size: 70 },
    ]);
  });

  it("shows the attachment projections old message payloads kept", () => {
    const { messages } = sessionTranscript([
      event(1, "user/message", {
        id: "u1",
        role: "user",
        content: "old message",
        attachments: [{ id: "att-old", filename: "old.txt", contentType: "text/plain", size: 3, sha256: "x" }],
      }),
    ]);
    const user = (messages as unknown as Array<Record<string, any>>)[0];
    expect(user?.["metadata"]["attachments"]).toEqual([
      { id: "att-old", attachmentId: "att-old", name: "old.txt", mime: "text/plain", size: 3 },
    ]);
  });

  it("marks goal and schedule messages as turn triggers and keeps their model content", () => {
    const goal = event(1, "user/message", {
      id: "goal-round-goal-1-1",
      role: "user",
      content: "<goal_round>\nObjective: ship it\n</goal_round>",
      source: { kind: "goal", goalId: "goal-1", revision: 1, round: 1 },
    });
    const schedule = event(2, "user/message", {
      id: "schedule-message-s-1-100",
      role: "user",
      content: "<scheduled_task>\nTitle: \"Daily\"\n</scheduled_task>",
      source: { kind: "schedule", scheduleId: "s-1", occurrenceAt: 100 },
    });
    const human = event(3, "user/message", {
      id: "u-1",
      role: "user",
      content: "human input",
      source: { kind: "user" },
    });
    const plain = event(4, "user/message", { id: "u-2", role: "user", content: "plain input" });
    const { messages } = sessionTranscript([goal, schedule, human, plain]);
    const rows = messages as unknown as Array<Record<string, any>>;
    expect(rows[0]?.["role"]).toBe("user");
    expect(rows[0]?.["metadata"]["trigger"]).toEqual({ kind: "goal" });
    expect(rows[0]?.["parts"]).toEqual([
      { type: "text", text: "<goal_round>\nObjective: ship it\n</goal_round>", state: "done" },
    ]);
    expect(rows[1]?.["metadata"]["trigger"]).toEqual({ kind: "schedule" });
    expect(rows[2]?.["metadata"]["trigger"]).toBeUndefined();
    expect(rows[3]?.["metadata"]["trigger"]).toBeUndefined();
    expect((sessionTranscript([goal]).messages as unknown as Array<Record<string, any>>)[0]?.["metadata"]["trigger"])
      .toEqual({ kind: "goal" });
  });
});
