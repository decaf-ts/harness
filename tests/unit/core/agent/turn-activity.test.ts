import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { TurnTrackingService } from "../../../../src/backend/core/session/turnTracking";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { SessionEvent } from "../../../../src/shared/session/models";
import { projectSessionTurns } from "../../../../src/shared/session/projections/turns";
import { mergeActionTranscript, sessionTranscript } from "../../../../plugins/workspaces/src/ui/helpers/harness-session-transcript";
import { durableEventFromFrame, mergeTurnEvent, turnTelemetryByMessage } from "../../../../plugins/core/src/ui/workspace/workspace-turn-state";
import type { WorkspaceLiveFrame } from "../../../../plugins/core/src/ui/workspace/workspace-turn-state";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

describe("Agent turn activity events", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let adapterAlias: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-turn-activity-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });
  });

  afterEach(() => {
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  it("appends and emits a failed turn/end when the provider throws", async () => {
    const loop = new AgentLoopService();
    const session = await sessions.createSession({ model: "mock-model" });
    const emitted: Array<Record<string, any>> = [];
    const subscription = bus
      .observable<Record<string, any>>("turn/end")
      .subscribe((frame) => emitted.push(frame));
    const failingLlm = {
      modelName: "mock-model",
      stream: async (): Promise<never> => {
        throw new Error("provider unavailable");
      },
    };
    try {
      await expect(
        loop.runTurn(session.sessionId, "hello", {
          llm: failingLlm as never,
          model: "mock-model",
        })
      ).rejects.toThrow("provider unavailable");
    } finally {
      subscription.unsubscribe();
    }

    const events = await sessions.history(session.sessionId);
    const ends = events.filter((entry) => entry.type === "turn/end");
    expect(ends).toHaveLength(1);
    const durable = ends[0];
    expect(durable.payload).toMatchObject({
      status: "failed",
      finishReason: "error",
      error: { name: "Error", message: "provider unavailable" },
    });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({
      sessionId: session.sessionId,
      status: "failed",
      finishReason: "error",
      error: { name: "Error", message: "provider unavailable" },
      ts: durable.ts,
    });
  });

  it("does not leave the session running when a handler of its events throws", async () => {
    const tracking = new TurnTrackingService();
    const detach = tracking.attach(bus);
    const session = await sessions.createSession({ model: "mock-model" });
    const seen: string[] = [];
    // Registered after the tracker, so the tracker sees the start; the end never reaches the log.
    bus.register("session/event", "emit", (event: SessionEvent) => {
      seen.push(event.type);
      if (event.type === "turn/start") throw new Error("broken handler");
    });
    try {
      await expect(
        new AgentLoopService().runTurn(session.sessionId, "hello", {
          llm: { modelName: "mock-model", stream: vi.fn() } as never,
          model: "mock-model",
        })
      ).rejects.toThrow("broken handler");
      expect(seen).toEqual(["turn/start"]);
      expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);
    } finally {
      detach();
    }
  });

  it("emits agent frames carrying the appended event timestamp", async () => {
    const loop = new AgentLoopService();
    const mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [
        {
          text: "final answer",
          finishReason: "stop",
          usage: { inputTokens: 12, outputTokens: 4 },
        },
      ],
    });
    const session = await sessions.createSession({ model: "mock-model" });
    const channels = [
      "turn/start",
      "step/start",
      "user/message",
      "system/message",
      "assistant/message",
      "step/end",
      "turn/end",
    ];
    const frames = new Map<string, Array<Record<string, any>>>();
    const subscriptions = channels.map((channel) => {
      frames.set(channel, []);
      return bus
        .observable<Record<string, any>>(channel)
        .subscribe((frame) => frames.get(channel)!.push(frame));
    });
    try {
      await loop.runTurn(session.sessionId, "hello agent", {
        llm: mock,
        model: "mock-model",
      });
    } finally {
      for (const subscription of subscriptions) subscription.unsubscribe();
    }

    const events = await sessions.history(session.sessionId);
    for (const channel of channels) {
      const durable = events
        .filter((entry) => entry.type === channel)
        .map((entry) => entry.ts);
      const live = (frames.get(channel) ?? []).map((frame) => frame.ts);
      expect(live.length).toBeGreaterThan(0);
      expect(live).toEqual(durable);
    }
    const systemEvent = events.find((entry) => entry.type === "system/message");
    const sections = (systemEvent?.payload as Record<string, any>)?.sections;
    expect(Array.isArray(sections)).toBe(true);
    expect(
      (sections as Array<{ name: string; text: string }>).some(
        (section) =>
          section.name === "harness:identity" &&
          typeof section.text === "string" &&
          section.text.length > 0
      )
    ).toBe(true);
  });
});

describe("Workspace turn activity live parity", () => {
  it("folds durable live session frames so injected-context rows match a reopened log", () => {
    const sessionId = "live-turn-session";
    const frames: WorkspaceLiveFrame[] = [
      { channel: "turn/start", data: { sessionId, turnId: "turn-1", ts: 900 } },
      { kind: "session", channel: "session/event", sessionId, data: { id: `${sessionId}:0`, sessionId, seq: 0, type: "turn/start", payload: { turnId: "turn-1", inputId: "user-1", model: { provider: "custom", model: "pdm" } }, ts: 1000 } },
      { channel: "session/event", data: { id: `${sessionId}:1`, sessionId, seq: 1, type: "user/message", payload: { id: "user-1", role: "user", content: "hello" }, ts: 1100 } },
      { channel: "session/event", data: { id: `${sessionId}:2`, sessionId, seq: 2, type: "system/message", payload: { message: { id: "system-turn-1", role: "system", content: "sys" }, sections: [{ name: "harness:identity", text: "identity" }, { name: "harness:context:instructions:00:agents-md", text: "Instructions from AGENTS.md\n\nRules" }] }, ts: 1200 } },
      { channel: "session/event", data: { id: `${sessionId}:3`, sessionId, seq: 3, type: "context/latest-reminder", payload: { line: "Date: 2026-12-21, Monday", source: "latest-reminder", message: "Reminder body." }, ts: 1300 } },
      { channel: "session/event", data: { id: `${sessionId}:4`, sessionId, seq: 4, type: "skills/catalog-update", payload: { message: { id: "skill-catalog-1", role: "user", content: "catalog body" } }, ts: 1400 } },
      { channel: "session/event", data: { id: `${sessionId}:5`, sessionId, seq: 5, type: "turn/end", payload: { turnId: "turn-1", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 2, outputTokens: 1 } }, ts: 2500 } },
      { channel: "llm/stream", data: { sessionId, ts: 1150, chunk: { type: "text-delta", text: "hi" } } },
    ];
    let events: ReturnType<typeof mergeTurnEvent> = [];
    for (const frame of frames) {
      const event = durableEventFromFrame(frame);
      if (event) events = mergeTurnEvent(events, event);
    }
    expect(events).toHaveLength(6);
    const duplicate = durableEventFromFrame(frames[2]);
    expect(duplicate).not.toBeNull();
    expect(mergeTurnEvent(events, duplicate!)).toBe(events);

    const turns = projectSessionTurns(events as unknown as SessionEvent[], { sessionId });
    expect(turns).toHaveLength(1);
    expect(turns[0].status).toBe("completed");
    const injected = turns[0].entries
      .filter((entry) => ["context", "skills", "system"].includes(entry.kind))
      .map((entry) => entry.title);
    expect(injected).toEqual([
      "runtime-context",
      "AGENTS.md",
      "latest-reminder",
      "skill-catalog",
    ]);
  });

  it("attaches each turn timer to its own user message by inputId after non-turn messages", () => {
    const sessionId = "layout-session";
    const event = (
      seq: number,
      type: string,
      payload: Record<string, any>,
      ts: number
    ): SessionEvent =>
      new SessionEvent({
        id: `${sessionId}:${seq}`,
        sessionId,
        seq,
        type,
        payload,
        ts,
      });
    const events = [
      event(0, "user/message", { id: "old-u1", role: "user", content: "Only one user message in this session." }, 900),
      event(1, "assistant/message", { message: { id: "old-a1", role: "assistant", content: [{ type: "text", text: "Only one reply in this session." }] } }, 950),
      event(2, "turn/start", { turnId: "turn-1", inputId: "user-turn-1", model: { provider: "custom", model: "pdm" } }, 1000),
      event(3, "user/message", { id: "user-turn-1", role: "user", content: "Grep prompt" }, 1100),
      event(4, "assistant/message", { message: { id: "a1", role: "assistant", content: [{ type: "text", text: "reply one" }] } }, 1500),
      event(5, "turn/end", { turnId: "turn-1", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } }, 2500),
      event(6, "turn/start", { turnId: "turn-2", inputId: "user-turn-2", model: { provider: "custom", model: "pdm" } }, 3000),
      event(7, "user/message", { id: "user-turn-2", role: "user", content: "Second prompt" }, 3100),
      event(8, "assistant/message", { message: { id: "a2", role: "assistant", content: [{ type: "text", text: "reply two" }] } }, 3500),
      event(9, "turn/end", { turnId: "turn-2", status: "done", steps: 1, finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } }, 4500),
    ];
    const { messages } = sessionTranscript(events);
    const raw = messages as unknown as Array<Record<string, any>>;
    const candidates = raw.map((message) => ({
      id: String(message["id"]),
      role: String(message["role"]),
      content: (message["parts"] ?? [])
        .filter((part: Record<string, any>) => part["type"] === "text" || part["kind"] === "text")
        .map((part: Record<string, any>) => String(part["text"] ?? ""))
        .join(" "),
      createdAt: message["metadata"]?.createdAt ?? null,
    }));
    const turns = projectSessionTurns(events, { sessionId });
    const reopened = turnTelemetryByMessage(candidates, turns);
    expect(candidates.find((message) => message.id === "old-u1")?.role).toBe("user");
    expect([...reopened.keys()]).toEqual(["user-turn-1", "user-turn-2"]);
    expect(reopened.has("old-u1")).toBe(false);

    const liveCandidates = [
      { id: "sdk-old", role: "user", content: "Only one user message in this session.", createdAt: new Date(900).toISOString() },
      { id: "sdk-1", role: "user", content: "Grep prompt", createdAt: new Date(1050).toISOString() },
      { id: "sdk-a1", role: "assistant", content: "reply one", createdAt: new Date(1500).toISOString() },
      { id: "sdk-2", role: "user", content: "Second prompt", createdAt: new Date(3050).toISOString() },
      { id: "sdk-a2", role: "assistant", content: "reply two", createdAt: new Date(3500).toISOString() },
    ];
    const live = turnTelemetryByMessage(liveCandidates, turns);
    expect([...live.keys()]).toEqual(["sdk-1", "sdk-2"]);
    expect(live.has("sdk-old")).toBe(false);
  });

  it("gives the line of a retried message to its own turn, not to the failed one with the same text", () => {
    const turn = (inputId: string, status: "failed" | "completed", startedAt: number) => ({
      turnId: `turn-${inputId}`,
      inputId,
      status,
      startedAt,
      usage: { inputTokens: 0, outputTokens: 0 },
      steps: 1,
      entries: [{ kind: "input" as const, seq: startedAt, title: "Input", text: "Same prompt" }],
    });
    const lines = turnTelemetryByMessage(
      [{ id: "sdk-2", durableId: "u2", role: "user", content: "Same prompt", createdAt: new Date(1000).toISOString() }],
      [turn("u1", "failed", 1000), turn("u2", "completed", 5000)]
    );
    expect(lines.get("sdk-2")?.status).toBe("completed");
  });

  it("preserves the clicked block identity and provenance across the GenUI action turn end", () => {
    const sessionId = "genui-action-session";
    const event = (
      seq: number,
      type: string,
      payload: Record<string, any>,
      ts: number
    ): SessionEvent =>
      new SessionEvent({
        id: `${sessionId}:${seq}`,
        sessionId,
        seq,
        type,
        payload,
        ts,
      });
    const fence = [
      "```decaf-ui",
      JSON.stringify({ items: [{ type: "button", label: "Pick B", action: "pick_b" }] }),
      "```",
    ].join("\n");
    const events = [
      event(0, "turn/start", { turnId: "turn-1" }, 1000),
      event(1, "user/message", { id: "user-1", role: "user", content: "show options" }, 1100),
      event(2, "assistant/message", { message: { id: "a-1", role: "assistant", content: [{ type: "text", text: fence }] } }, 1500),
      event(3, "turn/end", { turnId: "turn-1", status: "done" }, 2000),
      event(4, "genui/action", { sessionId, name: "pick_b", specId: "text:4:inline:1", blockId: "text:4" }, 2100),
      event(5, "turn/start", { turnId: "turn-2" }, 2200),
      event(6, "user/message", { id: "user-action-1", role: "user", content: "[genui-action] pick_b\n{\"label\":\"Pick B\"}" }, 2300),
      event(7, "assistant/message", { message: { id: "a-2", role: "assistant", content: [{ type: "text", text: "Picked B. Next?" }] } }, 2800),
      event(8, "turn/end", { turnId: "turn-2", status: "done" }, 3000),
    ];
    const liveAssistant = {
      id: "harness:run-1:assistant",
      role: "assistant",
      parts: [
        { type: "step-start" },
        { type: "reasoning", text: "deciding" },
        { type: "tool-skill", toolCallId: "call-1", toolName: "skill", state: "output-available" },
        { type: "text", text: "options:" },
        { type: "text", text: fence },
      ],
      metadata: { createdAt: new Date(1500).toISOString() },
    };
    const liveUser = {
      id: "sdk-user-1",
      role: "user",
      parts: [{ type: "text", text: "show options" }],
      metadata: { createdAt: new Date(1100).toISOString() },
    };
    const live = [liveUser, liveAssistant];
    const blockContext = { blockId: "text:4", specId: "text:4:inline:1" };
    const provenance = new WeakMap<object, { name: string; status: string; blockId: string; specId: string }>();
    provenance.set(liveAssistant, { name: "pick_b", status: "sent", ...blockContext });

    const merged = mergeActionTranscript(events, live as never) as unknown as Array<Record<string, any>>;

    expect(merged[0]).toBe(liveUser);
    expect(merged[1]).toBe(liveAssistant);
    expect(merged[1]["parts"]).toBe(liveAssistant.parts);
    const parts = merged[1]["parts"] as Array<Record<string, any>>;
    const fenceIndex = parts.findIndex(
      (part) => part["type"] === "text" && String(part["text"] ?? "").includes("decaf-ui")
    );
    expect(`text:${fenceIndex}`).toBe("text:4");
    expect(provenance.get(merged[1])).toEqual({
      name: "pick_b",
      status: "sent",
      blockId: "text:4",
      specId: "text:4:inline:1",
    });

    expect(merged.map((message) => message["id"])).toEqual([
      "sdk-user-1",
      "harness:run-1:assistant",
      "user-action-1",
      `${sessionId}:7`,
    ]);
    expect(merged[2]["role"]).toBe("user");
    expect(merged[3]["role"]).toBe("assistant");
    expect(JSON.stringify(merged[3]["parts"])).toContain("Picked B. Next?");
    expect(mergeActionTranscript(events, merged as never)).toBe(merged as never);
    const durableOnly = events.filter((entry) => entry.type !== "genui/action");
    expect(mergeActionTranscript(durableOnly, live as never)).toBe(live as never);
  });

  it("does not duplicate an intervening normal turn when a later GenUI action completes", () => {
    const sessionId = "s";
    const event = (
      seq: number,
      type: string,
      payload: Record<string, unknown>,
      ts: number
    ): SessionEvent =>
      new SessionEvent({
        id: `${sessionId}:${seq}`,
        sessionId,
        seq,
        type,
        payload,
        ts,
      });
    const actionUser = (name: string) => `[genui-action] ${name}\n{"label":"${name}"}`;
    const events = [
      event(0, "turn/start", { turnId: "turn-0" }, 1000),
      event(1, "user/message", { id: "user-1", role: "user", content: "show options" }, 1100),
      event(2, "assistant/message", { message: { id: "a-1", role: "assistant", content: [{ type: "text", text: "options" }] } }, 1500),
      event(3, "turn/end", { turnId: "turn-0", status: "done" }, 2000),
      event(4, "genui/action", { sessionId, name: "pick_b" }, 2100),
      event(5, "turn/start", { turnId: "turn-1" }, 2200),
      event(6, "user/message", { id: "user-action-1", role: "user", content: actionUser("pick_b") }, 2300),
      event(7, "assistant/message", { message: { id: "a-2", role: "assistant", content: [{ type: "text", text: "Picked B." }] } }, 2800),
      event(8, "turn/end", { turnId: "turn-1", status: "done" }, 3000),
      event(9, "turn/start", { turnId: "turn-mid" }, 3100),
      event(10, "user/message", { id: "user-3", role: "user", content: "Reply with exactly: MID" }, 3200),
      event(11, "assistant/message", { message: { id: "a-mid", role: "assistant", content: [{ type: "text", text: "MID" }] } }, 3500),
      event(12, "turn/end", { turnId: "turn-mid", status: "done" }, 4000),
      event(13, "genui/action", { sessionId, name: "pick_a" }, 4100),
      event(14, "turn/start", { turnId: "turn-2" }, 4200),
      event(15, "user/message", { id: "user-action-2", role: "user", content: actionUser("pick_a") }, 4300),
      event(16, "assistant/message", { message: { id: "a-3", role: "assistant", content: [{ type: "text", text: "Picked A." }] } }, 4800),
      event(17, "turn/end", { turnId: "turn-2", status: "done" }, 5000),
    ];
    const live = [
      { id: "sdk-user-1", role: "user", parts: [{ type: "text", text: "show options" }] },
      { id: "harness:run-1:assistant", role: "assistant", parts: [{ type: "text", text: "options" }] },
      { id: "user-action-1", role: "user", parts: [{ type: "text", text: actionUser("pick_b") }] },
      { id: "s:7", role: "assistant", parts: [{ type: "text", text: "Picked B." }] },
      { id: "sdk-user-2", role: "user", parts: [{ type: "text", text: "Reply with exactly: MID" }] },
      { id: "harness:run-2:assistant", role: "assistant", parts: [{ type: "text", text: "MID" }] },
    ];

    const merged = mergeActionTranscript(events, live as never) as unknown as Array<Record<string, any>>;

    expect(merged.map((message) => message["id"])).toEqual([
      "sdk-user-1",
      "harness:run-1:assistant",
      "user-action-1",
      "s:7",
      "sdk-user-2",
      "harness:run-2:assistant",
      "user-action-2",
      "s:16",
    ]);
    expect(merged).toHaveLength(live.length + 2);
    expect(JSON.stringify(merged)).not.toContain("user-3");
    expect(JSON.stringify(merged)).not.toContain("s:11");
    expect(JSON.stringify(merged).match(/"MID"/g)).toHaveLength(1);
    expect(JSON.stringify(merged.at(-1))).toContain("Picked A.");
  });
});
