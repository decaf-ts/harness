import "reflect-metadata";
import { Agent } from "../../../../src/backend/core/agent/Agent";
import { HarnessError } from "../../../../src/shared/errors";
import { describe, it, expect } from "vitest";

describe("Agent inbox and lifecycle", () => {
  it("requires a session id", () => {
    expect(() => new Agent({ sessionId: "" })).toThrow(HarnessError);
  });

  it("derives a default id from the session id", () => {
    const agent = new Agent({ sessionId: "session-1" });
    expect(agent.id).toBe("agent-session-1");
    expect(agent.sessionId).toBe("session-1");
    expect(agent.status).toBe("idle");
    expect(agent.pending).toBe(0);
  });

  it("keeps an explicit id and model selection", () => {
    const agent = new Agent({
      id: "custom-agent",
      sessionId: "session-2",
      model: { provider: "mock", model: "mock-1" },
    });
    expect(agent.id).toBe("custom-agent");
    expect(agent.model).toEqual({ provider: "mock", model: "mock-1" });
  });

  it("enqueues string input as a user message", () => {
    const agent = new Agent({ sessionId: "session-3" });
    const entry = agent.enqueue("hello");
    expect(entry.message).toMatchObject({ role: "user", content: "hello" });
    expect(entry.message.id).toMatch(/^user-/);
    expect(entry.id).toBe(entry.message.id);
    expect(typeof entry.receivedAt).toBe("number");
    expect(agent.pending).toBe(1);
  });

  it("enqueues object input using an explicit message or id", () => {
    const agent = new Agent({ sessionId: "session-4" });
    const withMessage = agent.enqueue({
      content: "ignored body",
      message: { id: "msg-1", role: "user", content: "from message" },
    });
    const withId = agent.enqueue({ id: "msg-2", content: "from id" });
    const generated = agent.enqueue({ content: "generated" });

    expect(withMessage.id).toBe("msg-1");
    expect(withMessage.message.content).toBe("from message");
    expect(withId.id).toBe("msg-2");
    expect(withId.message.content).toBe("from id");
    expect(generated.message.id).toMatch(/^user-/);
    expect(agent.pending).toBe(3);
  });

  it("rejects non-string content", () => {
    const agent = new Agent({ sessionId: "session-5" });
    expect(() => agent.enqueue({ content: 42 } as never)).toThrow(HarnessError);
  });

  it("dequeues in FIFO order and reports pending depth", () => {
    const agent = new Agent({ sessionId: "session-6" });
    agent.enqueue("first");
    agent.enqueue("second");

    expect(agent.dequeue()?.message.content).toBe("first");
    expect(agent.pending).toBe(1);
    expect(agent.dequeue()?.message.content).toBe("second");
    expect(agent.pending).toBe(0);
    expect(agent.dequeue()).toBeUndefined();
  });

  it("tracks status and clears errors outside the error state", () => {
    const agent = new Agent({ sessionId: "session-7" });

    agent.setStatus("error", "boom");
    expect(agent.status).toBe("error");
    expect(agent.lastError).toBe("boom");

    agent.setStatus("error");
    expect(agent.lastError).toBe("agent failed");

    agent.setStatus("running");
    expect(agent.status).toBe("running");
    expect(agent.lastError).toBeUndefined();

    agent.setStatus("stopped");
    expect(agent.status).toBe("stopped");
    expect(agent.lastError).toBeUndefined();
  });
});
