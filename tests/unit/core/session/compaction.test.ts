import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import {
  BasicCompactionService,
} from "../../../../src/backend/core/session/BasicCompactionService";
import {
  COMPACTION_EVENT_TYPE,
  registerCompactionEventType,
} from "../../../../src/backend/core/session/compaction";
import {
  LlmServiceError,
  HarnessError,
} from "../../../../src/shared/errors";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import type { LlmStreamChunk } from "../../../../src/backend/core/llm/types";
import type { SessionEvent } from "../../../../src/shared/session/models";
import { sessionEventTypes } from "../../../../src/shared/session/models";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const SESSION_MODEL = "mock-model";

function track(aliases: string[], prefix: string): string {
  const alias = `${prefix}-${randomUUID()}`;
  aliases.push(alias);
  return alias;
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

async function seed(
  sessions: SessionLogService,
  sessionId: string,
  count: number
): Promise<SessionEvent[]> {
  const events: SessionEvent[] = [];
  for (let index = 0; index < count; index += 1) {
    events.push(await appendMessage(sessions, sessionId, index));
  }
  return events;
}

class FakeOverflowLlm {
  readonly calls: number[] = [];

  async stream(
    request: LlmRequest,
    onChunk: (chunk: LlmStreamChunk) => void | Promise<void>
  ): Promise<LlmResponse> {
    const count = request.messages?.length ?? 0;
    this.calls.push(count);
    if (count > 3) {
      throw new LlmServiceError(
        "LLM request failed with status 400: maximum context length exceeded: too many tokens"
      );
    }
    const text = `recovered with ${count} message(s)`;
    await onChunk({ type: "text-delta", text });
    await onChunk({ type: "finish", reason: "stop" });
    return {
      message: {
        id: `assistant-recovered-${this.calls.length}`,
        role: "assistant",
        content: [{ type: "text", text }],
      },
      usage: { inputTokens: 10, outputTokens: 2 },
      finishReason: "stop",
      logprobs: [],
    };
  }
}

describe("compaction contract (real RAM session log)", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let meter: TokenMeterService;
  let compaction: BasicCompactionService;
  let sessionId: string;
  const aliases: string[] = [];
  const roots: string[] = [];

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    const alias = track(aliases, "harness-compaction-ram");
    await sessions.initialize({ adapter: "ram", alias });
    meter = new TokenMeterService();
    meter.initialize({ bus, sessions });
    compaction = new BasicCompactionService();
    sessionId = (await sessions.createSession({ model: SESSION_MODEL }))
      .sessionId;
  });

  afterEach(async () => {
    compaction?.dispose();
    meter?.dispose();
    bus.clear();
    while (aliases.length) {
      try {
        Adapter.unregister(aliases.pop()!);
      } catch {
        // adapter may already be released
      }
    }
    while (roots.length) {
      await rm(roots.pop()!, { recursive: true, force: true });
    }
  });

  it("compacts once the configured token threshold is crossed", async () => {
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 90, keepRecentMessages: 2, summaryMaxChars: 100 }
    );
    await seed(sessions, sessionId, 6);

    const before = await compaction.evaluate(sessionId);
    expect(before.shouldCompact).toBe(true);
    expect(before.action).toBe("compact");
    expect(before.projectedTokens).toBeGreaterThan(before.thresholdTokens);
    expect(before.compactableMessageCount).toBe(4);

    const result = await compaction.compactIfNeeded(sessionId);
    expect(result.compacted).toBe(true);
    expect(result.reason).toBe("threshold");
    expect(result.coveredMessageCount).toBe(4);
    expect(result.retainedMessageCount).toBe(2);
    expect(result.tokensAfter).toBeLessThan(result.tokensBefore);
    expect(result.event?.type).toBe(COMPACTION_EVENT_TYPE);

    const after = await compaction.evaluate(sessionId);
    expect(after.shouldCompact).toBe(false);

    const projection = await compaction.project(sessionId);
    expect(projection.records).toHaveLength(1);
    expect(projection.messages).toHaveLength(3);
    expect(projection.entries[0].summary).toBe(true);
    expect(projection.entries[0].message.role).toBe("system");
    expect(projection.messages[1].id).toBe("user-4");
    expect(projection.messages[2].id).toBe("assistant-5");
  });

  it("keeps a session below the threshold untouched", async () => {
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 10_000, keepRecentMessages: 2 }
    );
    await seed(sessions, sessionId, 4);

    const decision = await compaction.evaluate(sessionId);
    expect(decision.shouldCompact).toBe(false);
    expect(decision.action).toBe("keep");

    const result = await compaction.compactIfNeeded(sessionId);
    expect(result.compacted).toBe(false);
    expect(result.reason).toBe("none");
    expect((await compaction.project(sessionId)).records).toHaveLength(0);
    expect(await sessions.history(sessionId)).toHaveLength(4);
  });

  it("retries exactly once after a provider overflow and recovers", async () => {
    compaction.initialize(
      { sessions, meter },
      { keepRecentMessages: 1, summaryMaxChars: 100 }
    );
    await seed(sessions, sessionId, 6);
    const fake = new FakeOverflowLlm();

    const outcome = await compaction.runWithOverflowRetry(
      sessionId,
      ({ messages }) => fake.stream({ model: SESSION_MODEL, messages }, () => undefined)
    );

    expect(outcome.attempts).toBe(2);
    expect(outcome.compacted).toBe(true);
    expect(outcome.value.finishReason).toBe("stop");
    expect(fake.calls).toEqual([6, 2]);
    expect(outcome.value.message.content).toEqual([
      { type: "text", text: "recovered with 2 message(s)" },
    ]);

    const history = await sessions.history(sessionId);
    const compactionEvents = history.filter(
      (event) => event.type === COMPACTION_EVENT_TYPE
    );
    expect(compactionEvents).toHaveLength(1);
    expect(compactionEvents[0].payload.reason).toBe("overflow");
  });

  it("does not retry a non-overflow provider failure", async () => {
    compaction.initialize(
      { sessions, meter },
      { keepRecentMessages: 1, summaryMaxChars: 100 }
    );
    await seed(sessions, sessionId, 6);
    let calls = 0;

    await expect(
      compaction.runWithOverflowRetry(sessionId, async () => {
        calls += 1;
        throw new LlmServiceError("connection reset by peer");
      })
    ).rejects.toThrow("connection reset by peer");
    expect(calls).toBe(1);
    expect(
      (await sessions.history(sessionId)).filter(
        (event) => event.type === COMPACTION_EVENT_TYPE
      )
    ).toHaveLength(0);
  });

  it("gives up after one retry when the provider still overflows", async () => {
    compaction.initialize(
      { sessions, meter },
      { keepRecentMessages: 1, summaryMaxChars: 100 }
    );
    await seed(sessions, sessionId, 6);
    let calls = 0;

    const failure = await compaction
      .runWithOverflowRetry(sessionId, async () => {
        calls += 1;
        throw new LlmServiceError("context window exceeded");
      })
      .then(
        () => {
          throw new Error("expected the overflow retry to fail");
        },
        (error: unknown) => error
      );

    expect(calls).toBe(2);
    expect(failure).toBeInstanceOf(HarnessError);
    expect((failure as HarnessError).message).toContain("CompactionOverflowError");
    expect((failure as HarnessError).code).toBe(413);
    expect(
      (await sessions.history(sessionId)).filter(
        (event) => event.type === COMPACTION_EVENT_TYPE
      )
    ).toHaveLength(1);
  });

  it("replays the compacted session to the same projected state", async () => {
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 90, keepRecentMessages: 2, summaryMaxChars: 100 }
    );
    await seed(sessions, sessionId, 6);
    await compaction.compactIfNeeded(sessionId);

    const history = await sessions.history(sessionId);
    const first = compaction.projectEvents(sessionId, history);
    const reordered = compaction.projectEvents(sessionId, [...history].reverse());
    const second = compaction.projectEvents(sessionId, history);

    expect(first).toEqual(second);
    expect(reordered.messages).toEqual(first.messages);
    expect(reordered.projectedTokens).toBe(first.projectedTokens);
    expect(first.messages).toHaveLength(3);
  });

  it("keeps image and file names in the compacted summary", async () => {
    const attached = (await sessions.createSession({ model: SESSION_MODEL })).sessionId;
    await sessions.append(attached, "user/message", {
      id: "user-attached",
      role: "user",
      content: [
        { type: "text", text: "look at these" },
        {
          type: "image",
          attachment: {
            id: "att-img",
            filename: "shot.png",
            contentType: "image/png",
            size: 70,
            sha256: "abcdef0123456789",
          },
        },
        {
          type: "file",
          attachment: {
            id: "att-file",
            filename: "notes.pdf",
            contentType: "application/pdf",
            size: 8,
            sha256: "abcdef0123456789",
          },
        },
      ],
    });
    await sessions.append(attached, "assistant/message", {
      message: {
        id: "assistant-attached",
        role: "assistant",
        content: [{ type: "text", text: "done" }],
      },
      usage: { inputTokens: 5, outputTokens: 3 },
      stepId: "step-attached",
    });
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 1, keepRecentMessages: 1, summaryMaxChars: 1000 }
    );
    const result = await compaction.compactIfNeeded(attached);
    expect(result.compacted).toBe(true);
    expect(result.summary).toContain("[image] shot.png");
    expect(result.summary).toContain("[file] notes.pdf");
  });
});

describe("compaction summary durability (filesystem adapter)", () => {
  const aliases: string[] = [];
  const roots: string[] = [];
  let root: string;
  let alias: string;
  let sessionId: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-compaction-fs-"));
    roots.push(root);
    alias = track(aliases, "harness-compaction-fs");

    const bus = new EventBus();
    bus.clear();
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias });
    const meter = new TokenMeterService();
    meter.initialize({ bus, sessions });
    const compaction = new BasicCompactionService();
    compaction.initialize(
      { sessions, meter },
      { thresholdTokens: 90, keepRecentMessages: 2, summaryMaxChars: 100 }
    );
    sessionId = (await sessions.createSession({ model: SESSION_MODEL }))
      .sessionId;
    await seed(sessions, sessionId, 6);
    const result = await compaction.compactIfNeeded(sessionId);
    expect(result.compacted).toBe(true);
    compaction.dispose();
    meter.dispose();
    bus.clear();
  });

  afterEach(async () => {
    while (aliases.length) {
      try {
        Adapter.unregister(aliases.pop()!);
      } catch {
        // adapter may already be released
      }
    }
    while (roots.length) {
      await rm(roots.pop()!, { recursive: true, force: true });
    }
  });

  it("reloads the durable summary into the projected transcript", async () => {
    Adapter.unregister(alias);

    const bus = new EventBus();
    bus.clear();
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias });
    const meter = new TokenMeterService();
    meter.initialize({ bus, sessions });
    const compaction = new BasicCompactionService();
    compaction.initialize({ sessions, meter }, {});

    const history = await sessions.history(sessionId);
    const compactionEvents = history.filter(
      (event) => event.type === COMPACTION_EVENT_TYPE
    );
    expect(compactionEvents).toHaveLength(1);

    const projection = await compaction.project(sessionId);
    expect(projection.records).toHaveLength(1);
    expect(projection.messages).toHaveLength(3);
    expect(projection.entries[0].summary).toBe(true);
    expect(projection.messages[1].id).toBe("user-4");
    expect(projection.messages[2].id).toBe("assistant-5");
    expect(projection.projectedTokens).toBeGreaterThan(0);

    compaction.dispose();
    meter.dispose();
    bus.clear();
  });
});

describe("compaction event model", () => {
  it("registers and unwinds the compaction event type", () => {
    const dispose = registerCompactionEventType();
    expect(sessionEventTypes.has(COMPACTION_EVENT_TYPE)).toBe(true);
    dispose();
    expect(sessionEventTypes.has(COMPACTION_EVENT_TYPE)).toBe(false);
  });
});
