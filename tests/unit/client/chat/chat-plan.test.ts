// SAA-4125 — pure projection of the chat plan from the durable event log.
//
// `planStepsFromEvents` is framework-free: it resolves the latest
// `todo_write`/`todo_read` result from the durable session log and maps its
// stored todo list to prioritized plan steps. The three persisted result shapes
// are covered here so the fixture and the real log both resolve.
import type { HarnessSessionEvent } from "../../../../src/client/app/services/harness-api.client";
import { planStepsFromEvents } from "../../../../src/client/app/pages/chat/chat-plan";

const TS = 1_760_000_000_000;

function event(
  seq: number,
  type: string,
  payload: Record<string, any>,
): HarnessSessionEvent {
  return {
    id: `chat-fixture:${seq}`,
    sessionId: "chat-fixture",
    seq,
    type,
    payload,
    ts: TS + seq,
  };
}

const TODOS = [
  { content: "Inspect the workspace", status: "completed" },
  { content: "Apply the patch", status: "in_progress" },
  { content: "Run the checks", status: "pending" },
];

const EXPECTED = [
  { id: "plan-0", label: "Inspect the workspace", status: "completed" },
  { id: "plan-1", label: "Apply the patch", status: "in_progress" },
  { id: "plan-2", label: "Run the checks", status: "pending" },
];

describe("planStepsFromEvents", () => {
  it("returns an empty plan when the log has no todo events", () => {
    const events = [
      event(1, "user/message", { content: "hello" }),
      event(2, "assistant/message", {
        message: { content: [{ type: "text", text: "hi" }] },
      }),
      event(3, "turn/end", {}),
    ];

    expect(planStepsFromEvents(events)).toEqual([]);
  });

  it("reads the durable result meta.todos form", () => {
    const events = [
      event(1, "tool/result", {
        call: { id: "call-plan", name: "todo_write" },
        result: { meta: { todos: TODOS } },
      }),
    ];

    expect(planStepsFromEvents(events)).toEqual(EXPECTED);
  });

  it("parses a JSON-encoded result content form", () => {
    const events = [
      event(1, "tool/result", {
        call: { id: "call-plan", name: "todo_write" },
        result: { content: JSON.stringify({ todos: TODOS }) },
      }),
    ];

    expect(planStepsFromEvents(events)).toEqual(EXPECTED);
  });

  it("parses a JSON-encoded tool message content form", () => {
    const events = [
      event(1, "tool/result", {
        call: { id: "call-plan", name: "todo_write" },
        message: { content: JSON.stringify({ todos: TODOS }) },
      }),
    ];

    expect(planStepsFromEvents(events)).toEqual(EXPECTED);
  });

  it("uses the latest todo event in the log", () => {
    const events = [
      event(1, "tool/result", {
        call: { id: "call-plan", name: "todo_write" },
        result: { meta: { todos: TODOS } },
      }),
      event(2, "tool/result", {
        call: { id: "call-plan-2", name: "todo_write" },
        result: {
          meta: {
            todos: [{ content: "Only one step left", status: "completed" }],
          },
        },
      }),
    ];

    expect(planStepsFromEvents(events)).toEqual([
      { id: "plan-0", label: "Only one step left", status: "completed" },
    ]);
  });

  it("ignores non-todo tool results and normalizes unknown statuses", () => {
    const events = [
      event(1, "tool/result", {
        call: { id: "call-other", name: "apply_patch" },
        result: { meta: { todos: TODOS } },
      }),
      event(2, "tool/result", {
        call: { id: "call-plan", name: "todo_read" },
        result: {
          meta: {
            todos: [
              { content: "Unknown state", status: "archived" },
              { content: "", status: "pending" },
            ],
          },
        },
      }),
    ];

    expect(planStepsFromEvents(events)).toEqual([
      { id: "plan-0", label: "Unknown state", status: "pending" },
    ]);
  });

  it("ignores todo events without a resolvable todo list", () => {
    const events = [
      event(1, "tool/call", {
        call: { id: "call-plan", name: "todo_write", args: { todos: TODOS } },
      }),
      event(2, "tool/result", {
        call: { id: "call-plan", name: "todo_write" },
        result: { content: "not json" },
      }),
    ];

    expect(planStepsFromEvents(events)).toEqual([]);
  });
});
