import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../../src/shared/errors";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { BasicCompactionService } from "../../../../src/backend/core/session/BasicCompactionService";
import {
  COMPACTION_EVENT_TYPE,
  registerCompactionEventType,
} from "../../../../src/backend/core/session/compaction";
import {
  CompactTool,
  COMPACT_TOOL_NAME,
} from "../../../../src/backend/core/tools/builtin/compact.tool";
import {
  COMPACT_REQUEST_EVENT_TYPE,
  asCompactRequestEventPayload,
  isCompactRequestEvent,
  registerCompactRequestEventType,
} from "../../../../src/backend/core/tools/builtin/compact";
import {
  defaultToolRegistryConfig,
  ToolRegistry,
} from "../../../../src/backend/core/tools/ToolRegistry";
import { toolCall } from "./support";
import { describe, it, expect, afterEach } from "vitest";

const cleanups: Array<() => void> = [];
const aliases: string[] = [];

async function openSession(
  options: { model?: string } = {}
): Promise<{ bus: EventBus; sessions: SessionLogService; sessionId: string }> {
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  const alias = `harness-compact-${randomUUID()}`;
  aliases.push(alias);
  await sessions.initialize({ adapter: "ram", alias });
  const sessionId = (await sessions.createSession(options)).sessionId;
  return { bus, sessions, sessionId };
}

async function seedMessages(
  sessions: SessionLogService,
  sessionId: string,
  count: number
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    const text = `message ${index} ${"word ".repeat(30)}`.trim();
    if (index % 2 === 0) {
      await sessions.append(sessionId, "user/message", {
        id: `user-${index}`,
        role: "user",
        content: text,
      });
    } else {
      await sessions.append(sessionId, "assistant/message", {
        message: { id: `assistant-${index}`, role: "assistant", content: text },
        usage: { inputTokens: 5, outputTokens: 3 },
        stepId: `step-${index}`,
      });
    }
  }
}

function buildCompaction(
  bus: EventBus,
  sessions: SessionLogService
): BasicCompactionService {
  const meter = new TokenMeterService();
  cleanups.push(meter.initialize({ bus, sessions }));
  const compaction = new BasicCompactionService();
  cleanups.push(
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 1, keepRecentMessages: 1, summaryMaxChars: 400 }
    )
  );
  return compaction;
}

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

describe("compact request event", () => {
  it("registers the event type and validates request payloads", () => {
    const dispose = registerCompactRequestEventType();
    try {
      expect(isCompactRequestEvent({ type: COMPACT_REQUEST_EVENT_TYPE })).toBe(
        true
      );
      expect(isCompactRequestEvent({ type: "other" })).toBe(false);
      expect(
        asCompactRequestEventPayload({
          sessionId: "s1",
          reason: "manual",
          force: true,
          requestedAt: 42,
        })
      ).toEqual({
        sessionId: "s1",
        reason: "manual",
        force: true,
        requestedAt: 42,
      });
      expect(asCompactRequestEventPayload({ sessionId: "s1" })).toBeUndefined();
      expect(asCompactRequestEventPayload(null)).toBeUndefined();
    } finally {
      dispose();
    }
  });
});

describe("CompactTool", () => {
  it("records a durable request and folds older history", async () => {
    const { bus, sessions, sessionId } = await openSession({
      model: "mock-model",
    });
    cleanups.push(registerCompactRequestEventType());
    cleanups.push(registerCompactionEventType());
    await seedMessages(sessions, sessionId, 4);
    const compaction = buildCompaction(bus, sessions);

    const tool = new CompactTool(compaction, sessions);
    const context = {
      sessionId,
      workspaceRoot: process.cwd(),
      workingDirectory: process.cwd(),
    };
    const output = await tool.execute({ force: true }, context);

    expect(tool.name).toBe(COMPACT_TOOL_NAME);
    expect(output.content).toContain("Compacted");
    expect(output.meta?.compacted).toBe(true);
    expect(output.meta?.reason).toBe("manual");
    expect(output.meta?.coveredMessageCount).toBeGreaterThan(0);

    const history = await sessions.history(sessionId);
    const requests = history.filter(
      (event) => event.type === COMPACT_REQUEST_EVENT_TYPE
    );
    const compactions = history.filter(
      (event) => event.type === COMPACTION_EVENT_TYPE
    );
    expect(requests).toHaveLength(1);
    expect(compactions).toHaveLength(1);
    expect(requests[0].seq).toBeLessThan(compactions[0].seq);

    const payload = asCompactRequestEventPayload(requests[0].payload);
    expect(payload).toMatchObject({
      sessionId,
      reason: "manual",
      force: true,
    });
    expect(payload?.requestedAt).toBeGreaterThan(0);

    const projection = await compaction.project(sessionId);
    expect(projection.records).toHaveLength(1);
    expect(projection.entries[0].summary).toBe(true);
    expect(projection.messages[0].role).toBe("system");
  });

  it("records the request even when there is no compactable history", async () => {
    const { bus, sessions, sessionId } = await openSession({
      model: "mock-model",
    });
    cleanups.push(registerCompactRequestEventType());
    cleanups.push(registerCompactionEventType());
    const compaction = buildCompaction(bus, sessions);

    const tool = new CompactTool(compaction, sessions);
    const output = await tool.execute(
      {},
      {
        sessionId,
        workspaceRoot: process.cwd(),
        workingDirectory: process.cwd(),
      }
    );

    expect(output.meta?.compacted).toBe(false);
    expect(output.content).toContain("recorded");
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === COMPACT_REQUEST_EVENT_TYPE)
    ).toHaveLength(1);
    expect(
      history.filter((event) => event.type === COMPACTION_EVENT_TYPE)
    ).toHaveLength(0);
  });

  it("requires a session id", async () => {
    const { bus, sessions } = await openSession({ model: "mock-model" });
    const compaction = buildCompaction(bus, sessions);
    const tool = new CompactTool(compaction, sessions);

    await expect(
      tool.execute(
        {},
        { sessionId: "", workspaceRoot: process.cwd(), workingDirectory: process.cwd() }
      )
    ).rejects.toBeInstanceOf(HarnessError);
  });
});

describe("compact command through the tool registry", () => {
  it("triggers compaction and persists both the request and the summary", async () => {
    const { bus, sessions, sessionId } = await openSession({
      model: "mock-model",
    });
    cleanups.push(registerCompactRequestEventType());
    cleanups.push(registerCompactionEventType());
    await seedMessages(sessions, sessionId, 4);
    const compaction = buildCompaction(bus, sessions);

    const registry = new ToolRegistry();
    registry.configure({ ...defaultToolRegistryConfig(), maxConcurrent: 1 });
    cleanups.push(registry.register(new CompactTool(compaction, sessions)));

    const [result] = await registry.execute(sessionId, [
      toolCall("call-compact", COMPACT_TOOL_NAME, { force: true }),
    ]);

    expect(result.isError).toBe(false);
    expect(result.meta?.compacted).toBe(true);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === COMPACT_REQUEST_EVENT_TYPE)
    ).toHaveLength(1);
    expect(
      history.filter((event) => event.type === COMPACTION_EVENT_TYPE)
    ).toHaveLength(1);
    expect(
      (await compaction.project(sessionId)).records
    ).toHaveLength(1);
  });
});
