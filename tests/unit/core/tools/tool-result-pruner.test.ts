import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { BasicCompactionService } from "../../../../src/backend/core/session/BasicCompactionService";
import {
  COMPACTION_EVENT_TYPE,
  registerCompactionEventType,
} from "../../../../src/backend/core/session/compaction";
import { deriveMessageFromEvent, type SessionEvent } from "../../../../src/shared/session/models";
import {
  defaultToolRegistryConfig,
  ToolRegistry,
} from "../../../../src/backend/core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  createToolResultPrunerListener,
} from "../../../../src/backend/core/tools/pipeline";
import {
  PRUNE_MARKER,
  ToolResultPruner,
  codePointLength,
  resolveToolResultPruneConfig,
} from "../../../../src/backend/core/tools/ToolResultPruner";
import { ProbeTool, toolCall } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const BIG = "x".repeat(200);

function prunerWith(config: {
  thresholdChars?: number;
  headChars?: number;
  tailChars?: number;
} = {}): ToolResultPruner {
  const pruner = new ToolResultPruner();
  pruner.initialize(
    {},
    { thresholdChars: 50, headChars: 4, tailChars: 3, ...config }
  );
  return pruner;
}

describe("tool-result pruner configuration", () => {
  it("resolves detached defaults and partial overrides", () => {
    const raw = { thresholdChars: 100, headChars: 20, tailChars: 10 };
    const resolved = resolveToolResultPruneConfig(raw);
    raw.headChars = 1;
    expect(resolved).toEqual({
      enabled: true,
      trigger: "compaction",
      thresholdChars: 100,
      headChars: 20,
      tailChars: 10,
    });
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(PRUNE_MARKER).toBe("\n\n[... tool result middle pruned ...]\n\n");
  });

  it("rejects stale keys, invalid scalars, and an over-threshold emitted budget", () => {
    const cases: Array<[unknown, RegExp]> = [
      [{ thresholdChars: 0 }, /thresholdChars .* positive integer/],
      [{ headChars: -1 }, /headChars .* non-negative integer/],
      [{ tailChars: 1.5 }, /tailChars .* non-negative integer/],
      [
        { thresholdChars: 50, headChars: 20, tailChars: 20 },
        /headChars \+ marker \+ tailChars/,
      ],
      [{ threshold: 10 }, /unknown key "threshold"/],
      [{ trigger: "pressure" }, /trigger .*compaction.*always/],
    ];
    for (const [config, pattern] of cases) {
      expect(() =>
        resolveToolResultPruneConfig(config as Record<string, any>)
      ).toThrow(pattern);
    }
  });
});

describe("deterministic head/middle/tail pruning", () => {
  it("keeps the golden head and tail around the marker and drops the middle", () => {
    const pruner = prunerWith({
      thresholdChars: 65,
      headChars: 10,
      tailChars: 12,
    });
    const head = "HEADHEAD10";
    const tail = "TAILTAILTAIL";
    const middle = "M".repeat(200);
    const text = `${head}${middle}${tail}`;

    const pruned = pruner.pruneText(text);

    expect(pruned).toBe(`${head}${PRUNE_MARKER}${tail}`);
    expect(pruned).toContain(PRUNE_MARKER);
    expect(pruned).not.toContain("M".repeat(5));
    expect(codePointLength(pruned!)).toBeLessThanOrEqual(65);
    expect(codePointLength(pruned!)).toBeLessThan(codePointLength(text));
  });

  it("measures text code points, never splitting surrogate pairs", () => {
    expect(codePointLength("a😀b")).toBe(3);
    const pruner = prunerWith({ thresholdChars: 50, headChars: 4, tailChars: 3 });
    const pruned = pruner.pruneText("😀".repeat(60));
    expect(pruned).toBe(`${"😀".repeat(4)}${PRUNE_MARKER}${"😀".repeat(3)}`);
    expect(pruned).not.toContain("\uFFFD");
  });

  it("supports zero-sized head and tail while still shrinking", () => {
    const pruner = prunerWith({
      thresholdChars: codePointLength(PRUNE_MARKER),
      headChars: 0,
      tailChars: 0,
    });
    expect(pruner.pruneText("x".repeat(100))).toBe(PRUNE_MARKER);
  });

  it("leaves content within budget untouched", () => {
    const pruner = prunerWith();
    expect(pruner.pruneText("short")).toBeNull();
    expect(pruner.pruneContent("short")).toBeNull();
  });

  it("preserves non-text blocks and their order when pruning rich content", () => {
    const pruner = prunerWith({ thresholdChars: 50, headChars: 4, tailChars: 3 });
    const reasoning = { type: "reasoning", text: "private" };
    const result = pruner.pruneContent([
      { type: "text", text: "A".repeat(40) },
      reasoning,
      { type: "text", text: "B".repeat(30) },
      { type: "tool-call", name: "nested", arguments: "{}" },
      { type: "text", text: "C".repeat(30) },
    ]) as Array<Record<string, any>>;

    expect(result).toEqual([
      { type: "text", text: `AAAA${PRUNE_MARKER}` },
      reasoning,
      { type: "tool-call", name: "nested", arguments: "{}" },
      { type: "text", text: "CCC" },
    ]);
    expect(pruner.measureContent(result)).toBeLessThanOrEqual(50);
  });
});

describe("original retention and replay-safe identity", () => {
  it("retains the original on the same result and keeps every other field", () => {
    const pruner = prunerWith();
    const original = {
      callId: "call-1",
      name: "bash",
      content: BIG,
      isError: false,
      meta: { diff: ["a", "b"] },
      durationMs: 42,
    };

    const pruned = pruner.pruneResult(original)!;

    expect(pruned.callId).toBe(original.callId);
    expect(pruned.name).toBe(original.name);
    expect(pruned.isError).toBe(false);
    expect(pruned.durationMs).toBe(42);
    expect(pruned.meta?.diff).toEqual(["a", "b"]);
    expect(pruned.content).not.toBe(original.content);
    expect(pruned.meta?.pruned).toMatchObject({
      pruner: "harness-tool-result-pruner",
      version: 1,
      trigger: "compaction",
      originalContent: BIG,
      originalChars: 200,
      prunedChars: codePointLength(pruned.content),
    });
    expect(pruner.recoverOriginal(pruned)).toBe(BIG);
    expect(original.content).toBe(BIG);
  });

  it("is idempotent and does not re-prune an already pruned result", () => {
    const pruner = prunerWith();
    const once = pruner.pruneResult({
      callId: "call-1",
      name: "bash",
      content: BIG,
      isError: false,
      durationMs: 1,
    })!;
    expect(pruner.pruneResult(once)).toBeNull();
    expect(pruner.pruneResult({ ...once, content: "short" })).toBeNull();
  });
});

describe("post-execute hook integration", () => {
  const aliases: string[] = [];
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let sessionId: string;
  const cleanups: Array<() => void> = [];

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    const alias = `harness-pruner-${randomUUID()}`;
    aliases.push(alias);
    await sessions.initialize({ adapter: "ram", alias });
    registry = new ToolRegistry();
    registry.configure({ ...defaultToolRegistryConfig(), maxConcurrent: 1 });
    sessionId = (await sessions.createSession({ title: "pruner" })).sessionId;
  });

  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
    bus.clear();
    while (aliases.length) {
      try {
        Adapter.unregister(aliases.pop()!);
      } catch {
        // adapter may already be released
      }
    }
  });

  function usePruner(
    dependencies: { trigger?: (sessionId: string) => boolean | Promise<boolean> },
    config: { thresholdChars: number; headChars: number; tailChars: number }
  ): ToolResultPruner {
    const pruner = new ToolResultPruner();
    const disposePruner = pruner.initialize(
      { bus, ...dependencies },
      config
    );
    const disposeHook = bus.register(
      TOOL_POST_EXECUTE_EVENT,
      "serial",
      createToolResultPrunerListener(pruner)
    );
    cleanups.push(disposeHook, disposePruner);
    return pruner;
  }

  async function registerCall(callId: string): Promise<void> {
    await sessions.append(sessionId, "tool/call", {
      call: toolCall(callId, "probe"),
      sessionId,
    });
  }

  it("prunes an over-budget result before it is persisted and keeps the original", async () => {
    usePruner({ trigger: () => true }, { thresholdChars: 50, headChars: 4, tailChars: 3 });
    cleanups.push(registry.register(new ProbeTool("probe", () => BIG)));
    await registerCall("call-big");

    const [result] = await registry.execute(sessionId, [
      toolCall("call-big", "probe"),
    ]);
    expect(result.content).toBe(`xxxx${PRUNE_MARKER}xxx`);
    expect(result.meta?.pruned?.originalContent).toBe(BIG);

    const history = await sessions.history(sessionId);
    const persisted = history.find((event) => event.type === "tool/result")!;
    expect((persisted.payload as any).result.content).toBe(
      `xxxx${PRUNE_MARKER}xxx`
    );
    expect((persisted.payload as any).result.meta.pruned.originalContent).toBe(
      BIG
    );
    expect((persisted.payload as any).message.content).toBe(
      `xxxx${PRUNE_MARKER}xxx`
    );
  });

  it("leaves a within-budget result unchanged", async () => {
    usePruner({ trigger: () => true }, { thresholdChars: 50, headChars: 4, tailChars: 3 });
    cleanups.push(registry.register(new ProbeTool("probe", () => "short")));
    await registerCall("call-small");

    const [result] = await registry.execute(sessionId, [
      toolCall("call-small", "probe"),
    ]);
    expect(result.content).toBe("short");
    expect(result.meta?.pruned).toBeUndefined();
  });

  it("replays the pruned session to identical projected messages", async () => {
    const pruner = usePruner(
      { trigger: () => true },
      { thresholdChars: 50, headChars: 4, tailChars: 3 }
    );
    cleanups.push(registry.register(new ProbeTool("probe", () => BIG)));
    await registerCall("call-replay");
    await registry.execute(sessionId, [toolCall("call-replay", "probe")]);

    const first = await sessions.deriveMessages(sessionId);
    const second = await sessions.deriveMessages(sessionId);
    expect(second).toEqual(first);

    const toolMessage = first.find((message) => message.role === "tool")!;
    expect(toolMessage.content).toBe(`xxxx${PRUNE_MARKER}xxx`);

    const history = await sessions.history(sessionId);
    const replayed = history
      .map((event) => deriveMessageFromEvent(event))
      .filter((message) => message !== null);
    expect(replayed).toEqual(first);

    const persisted = history.find((event) => event.type === "tool/result")!;
    expect(pruner.pruneResult((persisted.payload as any).result)).toBeNull();
  });
});

describe("compaction triggers pruning", () => {
  const aliases: string[] = [];
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
    while (aliases.length) {
      try {
        Adapter.unregister(aliases.pop()!);
      } catch {
        // adapter may already be released
      }
    }
  });

  async function setup(): Promise<{
    bus: EventBus;
    sessions: SessionLogService;
    registry: ToolRegistry;
    sessionId: string;
  }> {
    const bus = new EventBus();
    bus.clear();
    const sessions = new SessionLogService();
    const alias = `harness-pruner-compaction-${randomUUID()}`;
    aliases.push(alias);
    await sessions.initialize({ adapter: "ram", alias });
    const registry = new ToolRegistry();
    registry.configure({ ...defaultToolRegistryConfig(), maxConcurrent: 1 });
    const sessionId = (await sessions.createSession({ model: "mock-model" }))
      .sessionId;
    return { bus, sessions, registry, sessionId };
  }

  async function appendMessage(
    sessions: SessionLogService,
    sessionId: string,
    index: number
  ): Promise<SessionEvent> {
    const text = `message ${index} ${"token ".repeat(8)}`.trim();
    if (index % 2 === 0) {
      return sessions.append(sessionId, "user/message", {
        id: `user-${index}`,
        role: "user",
        content: text,
      });
    }
    return sessions.append(sessionId, "assistant/message", {
      message: {
        id: `assistant-${index}`,
        role: "assistant",
        content: [{ type: "text", text }],
      },
      usage: { inputTokens: 5, outputTokens: 3 },
      stepId: `step-${index}`,
    });
  }

  it("uses the compaction decision as the trigger", async () => {
    const { bus, sessions, registry, sessionId } = await setup();
    const meter = new TokenMeterService();
    meter.initialize({ bus, sessions });
    const compaction = new BasicCompactionService();
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 90, keepRecentMessages: 2, summaryMaxChars: 100 }
    );
    const pruner = new ToolResultPruner();
    cleanups.push(
      pruner.initialize(
        {
          bus,
          trigger: async (id: string) =>
            (await compaction.evaluate(id)).shouldCompact,
        },
        { thresholdChars: 50, headChars: 4, tailChars: 3 }
      ),
      bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        createToolResultPrunerListener(pruner)
      )
    );
    cleanups.push(registry.register(new ProbeTool("probe", () => BIG)));

    await sessions.append(sessionId, "tool/call", {
      call: toolCall("call-before", "probe"),
      sessionId,
    });
    const [before] = await registry.execute(sessionId, [
      toolCall("call-before", "probe"),
    ]);
    expect(before.content).toBe(BIG);
    expect((await compaction.evaluate(sessionId)).shouldCompact).toBe(false);

    for (let index = 0; index < 6; index += 1) {
      await appendMessage(sessions, sessionId, index);
    }
    expect((await compaction.evaluate(sessionId)).shouldCompact).toBe(true);

    await sessions.append(sessionId, "tool/call", {
      call: toolCall("call-after", "probe"),
      sessionId,
    });
    const [after] = await registry.execute(sessionId, [
      toolCall("call-after", "probe"),
    ]);
    expect(after.content).toBe(`xxxx${PRUNE_MARKER}xxx`);
    expect(after.meta?.pruned?.originalContent).toBe(BIG);
    compaction.dispose();
    meter.dispose();
  });

  it("arms on a durable compaction event when no predicate is injected", async () => {
    const disposeType = registerCompactionEventType();
    cleanups.push(disposeType);
    const { bus, sessions, registry, sessionId } = await setup();
    const pruner = new ToolResultPruner();
    cleanups.push(
      pruner.initialize(
        { bus },
        { thresholdChars: 50, headChars: 4, tailChars: 3 }
      ),
      bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        createToolResultPrunerListener(pruner)
      )
    );
    cleanups.push(registry.register(new ProbeTool("probe", () => BIG)));

    await sessions.append(sessionId, "tool/call", {
      call: toolCall("call-cold", "probe"),
      sessionId,
    });
    const [cold] = await registry.execute(sessionId, [
      toolCall("call-cold", "probe"),
    ]);
    expect(cold.content).toBe(BIG);

    await sessions.append(sessionId, COMPACTION_EVENT_TYPE, {
      compactionId: `${sessionId}:compaction:0`,
      sessionId,
      reason: "manual",
      strategy: "basic",
      summary: "summary",
      summaryMessage: { id: "summary", role: "system", content: "summary" },
      coveredFromSeq: 0,
      coveredToSeq: 0,
    });

    await sessions.append(sessionId, "tool/call", {
      call: toolCall("call-hot", "probe"),
      sessionId,
    });
    const [hot] = await registry.execute(sessionId, [
      toolCall("call-hot", "probe"),
    ]);
    expect(hot.content).toBe(`xxxx${PRUNE_MARKER}xxx`);
    expect(hot.meta?.pruned?.originalContent).toBe(BIG);
  });
});
