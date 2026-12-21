import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/core/events/EventBus";
import { SessionLogService } from "../../../../src/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/core/llm/MockLlmService";

describe("Agent turn activity events", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let tools: ToolRegistry;
  let adapterAlias: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-turn-activity-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    prompts = new SystemPromptService();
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
