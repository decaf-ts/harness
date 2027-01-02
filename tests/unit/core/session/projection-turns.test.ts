import "reflect-metadata";
import { SessionEvent } from "../../../../src/shared/session/models";
import {
  formatTurnDuration,
  projectSessionTurns,
} from "../../../../src/shared/session/projections/turns";
import { describe, it, expect } from "vitest";

const SESSION_ID = "turn-projection-session";

function event(
  seq: number,
  type: string,
  payload: Record<string, any>,
  ts: number
): SessionEvent {
  return new SessionEvent({
    id: `${SESSION_ID}:${seq}`,
    sessionId: SESSION_ID,
    seq,
    type,
    payload,
    ts,
  });
}

function options(): { sessionId: string } {
  return { sessionId: SESSION_ID };
}

describe("projectSessionTurns", () => {
  it("formats turn durations as 1s, 3s, 1m 5s and 1h 2m", () => {
    expect(formatTurnDuration(400)).toBe("1s");
    expect(formatTurnDuration(3400)).toBe("3s");
    expect(formatTurnDuration(65000)).toBe("1m 5s");
    expect(formatTurnDuration(3720000)).toBe("1h 2m");
  });

  it("projectSessionTurns maps done, cancelled, failed and unclosed turns to their status and duration", () => {
    const events = [
      event(0, "turn/start", { turnId: "turn-a", inputId: "u-a", model: { provider: "custom", model: "pdm" } }, 1000),
      event(1, "user/message", { id: "u-a", role: "user", content: "first" }, 1100),
      event(2, "turn/end", { turnId: "turn-a", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 10, outputTokens: 4 } }, 4500),
      event(3, "turn/start", { turnId: "turn-b", inputId: "u-b", model: { provider: "custom", model: "pdm" } }, 5000),
      event(4, "user/message", { id: "u-b", role: "user", content: "second" }, 5100),
      event(5, "turn/end", { turnId: "turn-b", status: "cancelled", steps: 1, finishReason: "aborted", usage: { inputTokens: 8, outputTokens: 1 } }, 6000),
      event(6, "turn/start", { turnId: "turn-c", inputId: "u-c", model: { provider: "custom", model: "pdm" } }, 7000),
      event(7, "user/message", { id: "u-c", role: "user", content: "third" }, 7100),
      event(8, "turn/end", { turnId: "turn-c", status: "failed", steps: 1, finishReason: "error", usage: { inputTokens: 5, outputTokens: 0 }, error: { name: "LlmServiceError", message: "Provider unavailable" } }, 8500),
      event(9, "turn/start", { turnId: "turn-d", inputId: "u-d", model: { provider: "custom", model: "pdm" } }, 9000),
      event(10, "user/message", { id: "u-d", role: "user", content: "fourth" }, 9100),
    ];
    const turns = projectSessionTurns(events, options());
    expect(turns.map((turn) => turn.status)).toEqual([
      "completed",
      "stopped",
      "failed",
      "live",
    ]);
    expect(turns[0].turnId).toBe("turn-a");
    expect(turns[0].inputId).toBe("u-a");
    expect(turns[0].startedAt).toBe(1000);
    expect(turns[0].endedAt).toBe(4500);
    expect(turns[0].durationMs).toBe(3500);
    expect(turns[0].steps).toBe(1);
    expect(turns[0].model).toBe("pdm");
    expect(turns[0].provider).toBe("custom");
    expect(turns[0].usage).toEqual({ inputTokens: 10, outputTokens: 4 });

    expect(turns[1].status).toBe("stopped");
    expect(turns[1].durationMs).toBe(1000);
    expect(turns[2].status).toBe("failed");
    expect(turns[2].error).toEqual({
      name: "LlmServiceError",
      message: "Provider unavailable",
    });
    expect(turns[2].durationMs).toBe(1500);
    expect(turns[3].status).toBe("live");
    expect(turns[3].endedAt).toBeUndefined();
    expect(turns[3].durationMs).toBeUndefined();
  });

  it("projectSessionTurns emits entries in log order with one context row per injected section", () => {
    const events = [
      event(0, "turn/start", { turnId: "turn-1", inputId: "u-1", model: { provider: "custom", model: "pdm" } }, 1000),
      event(1, "user/message", { id: "u-1", role: "user", content: "hello" }, 1100),
      event(2, "system/message", {
        message: { id: "system-turn-1", role: "system", content: "rendered system" },
        sections: [
          { name: "harness:context:instructions:00:agents-md", text: "Instructions from AGENTS.md\n\n# Rules\nReuse components." },
          { name: "harness:identity", text: "You are an AI agent." },
          { name: "harness:workspace", text: "Workspace root: /repo" },
          { name: "harness:context:time", text: "Session time context." },
        ],
      }, 1200),
      event(3, "context/latest-reminder", { line: "Date: 2026-12-21, Monday", source: "latest-reminder", message: "Reminder body." }, 1300),
      event(4, "skills/catalog-update", { digest: "abc", message: { id: "skill-catalog-1", role: "user", content: "catalog body" } }, 1400),
      event(5, "assistant/message", {
        message: { id: "a-1", role: "assistant", content: [{ type: "reasoning", text: "thinking hard" }, { type: "text", text: "answer" }] },
        usage: { inputTokens: 6, outputTokens: 2 },
        model: "pdm",
        provider: "custom",
      }, 1500),
      event(6, "tool/call", { call: { id: "c1", name: "grep", args: { query: "x" } }, arguments: { query: "x" } }, 1600),
      event(7, "tool/result", { call: { id: "c1", name: "grep" }, result: { callId: "c1", name: "grep", content: "match", isError: false } }, 1700),
      event(8, "turn/end", { turnId: "turn-1", status: "done", steps: 2, finishReason: "stop", usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 1 } }, 2500),
    ];
    const [turn] = projectSessionTurns(events, options());
    expect(turn.entries.map((entry) => entry.kind)).toEqual([
      "input",
      "context",
      "context",
      "context",
      "context",
      "context",
      "skills",
      "reasoning",
      "tool",
      "usage",
    ]);
    const contexts = turn.entries.filter((entry) => entry.kind === "context");
    expect(contexts.map((entry) => entry.title)).toEqual([
      "AGENTS.md",
      "runtime-context",
      "runtime-context",
      "time-context",
      "latest-reminder",
    ]);
    expect(contexts[0].text).toContain("# Rules");
    expect(turn.entries.find((entry) => entry.kind === "input")?.text).toBe("hello");
    expect(turn.entries.find((entry) => entry.kind === "skills")?.title).toBe("skill-catalog");
    expect(turn.entries.find((entry) => entry.kind === "reasoning")?.text).toBe("thinking hard");
    const tool = turn.entries.find((entry) => entry.kind === "tool");
    expect(tool?.title).toBe("grep");
    expect((tool?.data as Record<string, unknown>)?.result).toBe("match");
    expect((tool?.data as Record<string, unknown>)?.arguments).toEqual({ query: "x" });
    const usage = turn.entries.find((entry) => entry.kind === "usage");
    expect(usage?.data).toEqual({
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 2,
      cacheWriteTokens: 1,
      model: "pdm",
      provider: "custom",
    });
  });

  it("projectSessionTurns emits a request entry for a request/header event", () => {
    const header = {
      provider: "custom",
      model: "pdm",
      system: "final system prompt",
      tools: [
        {
          name: "echo",
          description: "Echo text",
          parameters: { type: "object" },
        },
      ],
    };
    const request = {
      model: "pdm",
      system: "final system prompt",
      messages: [{ id: "u-req", role: "user", content: "hello" }],
      toolNames: ["echo"],
    };
    const base = [
      event(0, "turn/start", { turnId: "turn-req", inputId: "u-req", model: { provider: "custom", model: "pdm" } }, 1000),
      event(1, "user/message", { id: "u-req", role: "user", content: "hello" }, 1100),
      event(2, "request/header", { header, request }, 1200),
      event(3, "assistant/message", {
        message: { id: "a-req", role: "assistant", content: [{ type: "text", text: "hi" }] },
        usage: { inputTokens: 1, outputTokens: 1 },
      }, 1300),
      event(4, "turn/end", { turnId: "turn-req", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } }, 1400),
    ];
    const [turn] = projectSessionTurns(base, options());
    expect(turn.entries.map((entry) => entry.kind)).toEqual([
      "input",
      "request",
      "usage",
    ]);
    const requestEntry = turn.entries.find((entry) => entry.kind === "request");
    expect(requestEntry?.title).toBe("Request");
    expect(requestEntry?.seq).toBe(2);
    expect(requestEntry?.data).toEqual({ header, request });
    expect(requestEntry?.text).toContain("custom");
    expect(requestEntry?.text).toContain("echo");

    const [withoutHeader] = projectSessionTurns(
      [base[0], base[1], base[4]],
      options()
    );
    expect(withoutHeader.entries.some((entry) => entry.kind === "request")).toBe(false);
  });

  it("projectSessionTurns falls back to a System prompt row when sections are absent", () => {
    const events = [
      event(0, "turn/start", { turnId: "turn-old", inputId: "u-old", model: { provider: "custom", model: "pdm" } }, 1000),
      event(1, "user/message", { id: "u-old", role: "user", content: "old prompt" }, 1100),
      event(2, "system/message", { message: { id: "system-turn-old", role: "system", content: "SYSTEM PROMPT BODY FOR OLD LOG" } }, 1200),
      event(3, "turn/end", { turnId: "turn-old", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 8, outputTokens: 3 } }, 2200),
    ];
    const [turn] = projectSessionTurns(events, options());
    const injected = turn.entries.filter((entry) =>
      ["system", "context", "skills"].includes(entry.kind)
    );
    expect(injected).toHaveLength(1);
    expect(injected[0].kind).toBe("system");
    expect(injected[0].title).toBe("System prompt");
    expect(injected[0].text).toBe("SYSTEM PROMPT BODY FOR OLD LOG");
  });

  it("projectSessionTurns marks a replaced unclosed turn failed and keeps the next turn healthy", () => {
    const events = [
      event(0, "turn/start", { turnId: "turn-a", inputId: "u-a", model: { provider: "custom", model: "pdm" } }, 1000),
      event(1, "user/message", { id: "u-a", role: "user", content: "first" }, 1100),
      event(2, "assistant/message", { message: { id: "a-a", role: "assistant", content: [{ type: "text", text: "first reply" }] }, usage: { inputTokens: 5, outputTokens: 2 }, model: "pdm" }, 1200),
      event(3, "turn/start", { turnId: "turn-b", inputId: "u-b", model: { provider: "custom", model: "pdm" } }, 5000),
      event(4, "user/message", { id: "u-b", role: "user", content: "second" }, 5100),
      event(5, "assistant/message", { message: { id: "a-b", role: "assistant", content: [{ type: "text", text: "second reply" }] }, usage: { inputTokens: 6, outputTokens: 2 }, model: "pdm" }, 5200),
      event(6, "turn/end", { turnId: "turn-b", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 6, outputTokens: 2 } }, 6200),
    ];
    const turns = projectSessionTurns(events, options());
    expect(turns).toHaveLength(2);
    expect(turns[0].status).toBe("failed");
    expect(turns[0].error).toBeUndefined();
    expect(turns[0].endedAt).toBe(5000);
    expect(turns[0].durationMs).toBe(4000);
    expect(turns[1].status).toBe("completed");
    expect(turns[1].error).toBeUndefined();
    expect(turns[1].durationMs).toBe(1200);
  });
});
