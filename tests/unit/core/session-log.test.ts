import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import {
  SessionLogService,
} from "../../../src/backend/core/session/SessionLogService";
import type { SessionEvent } from "../../../src/shared/session/models";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../../../src/backend/core/events/EventBus";
import { HarnessError, SessionNotFoundError } from "../../../src/shared/errors";
import { captureRejection, nextTick } from "./helpers";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

describe("SessionLogService (RAM adapter)", () => {
  let bus: EventBus;
  let service: SessionLogService;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    service = new SessionLogService();
    await service.initialize({
      adapter: "ram",
      alias: `harness-sessions-test-${randomUUID()}`,
    });
  });

  afterEach(() => {
    bus.clear();
  });

  it("creates a session with defaults and reads it back", async () => {
    const created = await service.createSession({
      title: "First conversation",
      model: "deepseek-chat",
    });

    expect(typeof created.sessionId).toBe("string");
    expect(created.sessionId.length).toBeGreaterThan(0);
    expect(created.title).toBe("First conversation");
    expect(created.model).toBe("deepseek-chat");
    expect(created.status).toBe("active");

    const read = await service.getSession(created.sessionId);
    expect(read.sessionId).toBe(created.sessionId);
    expect(read.title).toBe("First conversation");
    expect(read.model).toBe("deepseek-chat");
  });

  it("honours an explicit session id", async () => {
    const sessionId = `session-${randomUUID()}`;
    const created = await service.createSession({ sessionId });

    expect(created.sessionId).toBe(sessionId);
    expect((await service.getSession(sessionId)).sessionId).toBe(sessionId);
  });

  it("appends events with ascending sequence ids starting at 0", async () => {
    const session = await service.createSession({ title: "log" });
    const sessionId = session.sessionId;
    const payload = { id: "user-1", role: "user", content: "hello" };

    const first = await service.append(sessionId, "user/message", payload);
    const second = await service.append(sessionId, "assistant/message", {
      message: { id: "assistant-1", role: "assistant", content: "hi" },
    });
    const third = await service.append(sessionId, "tool/result", {
      message: {
        id: "tool-1",
        role: "tool",
        content: "result",
        toolCallId: "call-1",
      },
    });

    expect(first.seq).toBe(0);
    expect(second.seq).toBe(1);
    expect(third.seq).toBe(2);
    expect(first.id).toBe(`${sessionId}:0`);
    expect(second.id).toBe(`${sessionId}:1`);
    expect(third.id).toBe(`${sessionId}:2`);
    expect(first.sessionId).toBe(sessionId);
    expect(first.type).toBe("user/message");
    expect(typeof first.ts).toBe("number");
    expect(first.payload).toEqual(payload);

    const history = await service.history(sessionId);
    expect(history.map((event) => event.seq)).toEqual([0, 1, 2]);
    expect(history.map((event) => event.type)).toEqual([
      "user/message",
      "assistant/message",
      "tool/result",
    ]);
    expect(history.map((event) => event.id)).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
  });

  it("returns an empty history for a session without events", async () => {
    const session = await service.createSession();
    await expect(service.history(session.sessionId)).resolves.toEqual([]);
    await expect(service.deriveMessages(session.sessionId)).resolves.toEqual([]);
  });

  it("deriveMessages mirrors the upstream projection", async () => {
    const session = await service.createSession({ title: "derive" });
    const sessionId = session.sessionId;

    await service.append(sessionId, "system/message", {
      message: { id: "system-1", role: "system", content: "system prompt" },
    });
    await service.append(sessionId, "developer/message", {
      message: { id: "developer-1", role: "developer", content: "dev note" },
    });
    await service.append(sessionId, "user/message", {
      id: "user-1",
      role: "user",
      content: "hello",
    });
    await service.append(sessionId, "assistant/message", {
      message: { id: "assistant-1", role: "assistant", content: "hi there" },
    });
    await service.append(sessionId, "assistant/message", {
      message: { id: "assistant-empty", role: "assistant", content: "   " },
    });
    await service.append(sessionId, "assistant/message", {
      message: { id: "assistant-empty-blocks", role: "assistant", content: [] },
    });
    await service.append(sessionId, "tool/result", {
      message: {
        id: "tool-1",
        role: "tool",
        content: "tool output",
        toolCallId: "call-1",
      },
    });
    await service.append(sessionId, "turn/start", { turn: 1 });

    const messages = await service.deriveMessages(sessionId);

    expect(messages.map((message) => message.id)).toEqual([
      "system-1",
      "developer-1",
      "user-1",
      "assistant-1",
      "tool-1",
    ]);
    expect(messages.map((message) => message.role)).toEqual([
      "system",
      "developer",
      "user",
      "assistant",
      "tool",
    ]);
    expect(messages[0].content).toBe("system prompt");
    expect(messages[1].content).toBe("dev note");
    expect(messages[2].content).toBe("hello");
    expect(messages[3].content).toBe("hi there");
    expect(messages[4]).toMatchObject({
      content: "tool output",
      toolCallId: "call-1",
    });
    expect(messages.map((message) => message.id)).not.toContain(
      "assistant-empty"
    );
    expect(messages.map((message) => message.id)).not.toContain(
      "assistant-empty-blocks"
    );
  });

  it("keeps seq monotonic across sequential appends", async () => {
    const session = await service.createSession();
    const sessionId = session.sessionId;

    for (let index = 0; index < 4; index += 1) {
      const event = await service.append(sessionId, "user/message", {
        id: `message-${index}`,
        role: "user",
        content: `message ${index}`,
      });
      expect(event.seq).toBe(index);
    }

    const history = await service.history(sessionId);
    expect(history.map((event) => event.seq)).toEqual([0, 1, 2, 3]);
  });

  it("keeps sequences independent across interleaved sessions", async () => {
    const first = await service.createSession({ title: "first" });
    const second = await service.createSession({ title: "second" });
    const firstId = first.sessionId;
    const secondId = second.sessionId;

    const firstA = await service.append(firstId, "user/message", {
      id: "first-0",
      role: "user",
      content: "first 0",
    });
    const secondA = await service.append(secondId, "user/message", {
      id: "second-0",
      role: "user",
      content: "second 0",
    });
    const secondB = await service.append(secondId, "user/message", {
      id: "second-1",
      role: "user",
      content: "second 1",
    });
    const secondC = await service.append(secondId, "user/message", {
      id: "second-2",
      role: "user",
      content: "second 2",
    });
    const firstB = await service.append(firstId, "user/message", {
      id: "first-1",
      role: "user",
      content: "first 1",
    });

    expect(firstA.seq).toBe(0);
    expect(secondA.seq).toBe(0);
    expect(secondB.seq).toBe(1);
    expect(secondC.seq).toBe(2);
    expect(firstB.seq).toBe(1);

    expect((await service.history(firstId)).map((event) => event.seq)).toEqual([
      0, 1,
    ]);
    expect((await service.history(secondId)).map((event) => event.seq)).toEqual([
      0, 1, 2,
    ]);
  });

  it("assigns unique contiguous sequences across concurrent appends", async () => {
    const session = await service.createSession();
    const sessionId = session.sessionId;
    const total = 12;

    const events = await Promise.all(
      Array.from({ length: total }, (_, index) =>
        service.append(sessionId, "user/message", {
          id: `concurrent-${index}`,
          role: "user",
          content: `concurrent message ${index}`,
        })
      )
    );

    const seqs = events.map((event) => event.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: total }, (_, index) => index));
    expect(new Set(seqs).size).toBe(total);

    const history = await service.history(sessionId);
    expect(history.map((event) => event.seq)).toEqual(
      Array.from({ length: total }, (_, index) => index)
    );
    expect(history.map((event) => event.id)).toEqual(
      Array.from({ length: total }, (_, index) => `${sessionId}:${index}`)
    );
  });

  it("does not advance the seq cache when persistence fails", async () => {
    const session = await service.createSession();
    const sessionId = session.sessionId;
    const first = await service.append(sessionId, "user/message", {
      id: "cache-0",
      role: "user",
      content: "cache 0",
    });
    expect(first.seq).toBe(0);

    const events = (
      service as unknown as {
        events: { create: (...args: any[]) => Promise<SessionEvent> };
      }
    ).events;
    const create = vi.spyOn(events, "create");
    create.mockRejectedValueOnce(new Error("simulated persistence failure"));
    try {
      await expect(
        service.append(sessionId, "user/message", {
          id: "cache-1",
          role: "user",
          content: "cache 1",
        })
      ).rejects.toThrow();
    } finally {
      create.mockRestore();
    }

    const next = await service.append(sessionId, "user/message", {
      id: "cache-2",
      role: "user",
      content: "cache 2",
    });
    expect(next.seq).toBe(1);
    expect((await service.history(sessionId)).map((event) => event.seq)).toEqual(
      [0, 1]
    );
  });

  it("rejects unknown sessions with SessionNotFoundError (404)", async () => {
    const unknown = `missing-${randomUUID()}`;

    const historyError = await captureRejection(service.history(unknown));
    expect(historyError).toBeInstanceOf(SessionNotFoundError);
    expect((historyError as SessionNotFoundError).code).toBe(404);

    const deriveError = await captureRejection(service.deriveMessages(unknown));
    expect(deriveError).toBeInstanceOf(SessionNotFoundError);
    expect((deriveError as SessionNotFoundError).code).toBe(404);

    const readError = await captureRejection(service.getSession(unknown));
    expect(readError).toBeInstanceOf(SessionNotFoundError);
    expect((readError as SessionNotFoundError).code).toBe(404);
  });

  it("append refuses an unknown session and does not open it", async () => {
    const sessionId = `auto-${randomUUID()}`;

    const appendError = await captureRejection(
      service.append(sessionId, "user/message", {
        id: "auto-message",
        role: "user",
        content: "must not open",
      })
    );
    expect(appendError).toBeInstanceOf(SessionNotFoundError);
    expect((appendError as SessionNotFoundError).code).toBe(404);

    const readError = await captureRejection(service.getSession(sessionId));
    expect(readError).toBeInstanceOf(SessionNotFoundError);
    const sessions = await service.listSessions();
    expect(sessions.some((entry) => entry.sessionId === sessionId)).toBe(false);
  });

  it("dispatches every appended event on the session/event channel", async () => {
    const received: SessionEvent[] = [];
    const subscription = bus
      .observable<SessionEvent>(SESSION_EVENT_CHANNEL)
      .subscribe((event) => received.push(event));

    const session = await service.createSession();
    const first = await service.append(session.sessionId, "user/message", {
      id: "first",
      role: "user",
      content: "first",
    });
    const second = await service.append(session.sessionId, "assistant/message", {
      message: { id: "second", role: "assistant", content: "second" },
    });
    await nextTick();

    expect(received.map((event) => event.id)).toEqual([first.id, second.id]);

    subscription.unsubscribe();
  });

  it("exposes the configured adapter alias", () => {
    expect(service.adapterAlias).toContain("harness-sessions-test-");
  });
  it("reads the persisted log once and serves later reads from the maintained cache", async () => {
    const session = await service.createSession({ title: "cached" });
    const sessionId = session.sessionId;
    await service.append(sessionId, "user/message", { id: "u-1", role: "user", content: "one" });
    await service.append(sessionId, "assistant/message", {
      message: { id: "a-1", role: "assistant", content: "two" },
    });
    const events = (service as any).events as { select: (...args: any[]) => any };
    const originalSelect = events.select.bind(events);
    let selects = 0;
    events.select = (...args: any[]) => {
      selects += 1;
      return originalSelect(...args);
    };
    await service.history(sessionId);
    await service.history(sessionId);
    await service.deriveMessages(sessionId);
    await service.append(sessionId, "user/message", { id: "u-2", role: "user", content: "three" });
    const history = await service.history(sessionId);
    expect(selects).toBe(1);
    expect(history.map((event) => event.seq)).toEqual([0, 1, 2]);
  });

  it("refuses a delegated child when its parent row cannot be read", async () => {
    const parent = await service.createSession({
      title: "parent",
      workspaceId: "workspace-parent",
    });
    const failure = new HarnessError("storage busy", "StorageBusy", 503);
    const read = vi.spyOn(service, "getSession").mockRejectedValue(failure);
    try {
      await expect(
        service.createSession({
          title: "child",
          origin: "subagent",
          parentSessionId: parent.sessionId,
        })
      ).rejects.toBe(failure);
      expect((await service.listSessions()).map((row) => row.sessionId)).toEqual([
        parent.sessionId,
      ]);
    } finally {
      read.mockRestore();
    }
  });

});

describe("SessionLogService sequence recovery", () => {
  const aliases: string[] = [];
  const roots: string[] = [];

  const trackAlias = (alias: string): string => {
    aliases.push(alias);
    return alias;
  };

  afterEach(async () => {
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
    while (roots.length) {
      await rm(roots.pop()!, { recursive: true, force: true });
    }
  });

  it("recovers the next seq from a shared RAM store on a cold service start", async () => {
    const alias = trackAlias(`harness-session-ram-recovery-${randomUUID()}`);
    const first = new SessionLogService();
    await first.initialize({ adapter: "ram", alias });
    const session = await first.createSession({ title: "ram recovery" });
    const sessionId = session.sessionId;

    for (let index = 0; index < 3; index += 1) {
      const event = await first.append(sessionId, "user/message", {
        id: `ram-recovery-${index}`,
        role: "user",
        content: `ram recovery ${index}`,
      });
      expect(event.seq).toBe(index);
    }

    const cold = new SessionLogService();
    await cold.initialize({ adapter: "ram", alias });

    const recovered = await cold.append(sessionId, "user/message", {
      id: "ram-recovery-3",
      role: "user",
      content: "ram recovery 3",
    });
    expect(recovered.seq).toBe(3);
    expect(recovered.id).toBe(`${sessionId}:3`);
    expect((await cold.history(sessionId)).map((event) => event.seq)).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it("recovers the next seq from a filesystem root after re-initialization", async () => {
    const root = await mkdtemp(join(tmpdir(), "harness-session-fs-"));
    roots.push(root);
    const alias = trackAlias(`harness-session-fs-recovery-${randomUUID()}`);

    const service = new SessionLogService();
    await service.initialize({ adapter: "fs", root, alias });
    const session = await service.createSession({ title: "fs recovery" });
    const sessionId = session.sessionId;

    for (let index = 0; index < 3; index += 1) {
      const event = await service.append(sessionId, "user/message", {
        id: `fs-recovery-${index}`,
        role: "user",
        content: `fs recovery ${index}`,
      });
      expect(event.seq).toBe(index);
    }

    await service.initialize({ adapter: "fs", root, alias });

    const recovered = await service.append(sessionId, "user/message", {
      id: "fs-recovery-3",
      role: "user",
      content: "fs recovery 3",
    });
    expect(recovered.seq).toBe(3);
    expect(recovered.id).toBe(`${sessionId}:3`);
    expect((await service.history(sessionId)).map((event) => event.seq)).toEqual(
      [0, 1, 2, 3]
    );
    expect((await service.getSession(sessionId)).sessionId).toBe(sessionId);
  });

});
