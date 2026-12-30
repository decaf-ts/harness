import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  SessionEventTypeRegistry,
  deriveMessageFromEvent,
  isEmptyContent,
  sessionEventTypes,
  type SessionEventTypeDefinition,
} from "../../../src/shared/session/models";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../src/shared/errors";
import { describe, it, expect } from "vitest";

describe("SessionEventTypeRegistry", () => {
  it("seeds the built-in session event types", () => {
    const registry = new SessionEventTypeRegistry();
    const types = registry.list().map((definition) => definition.type);

    expect(registry.has("user/message")).toBe(true);
    expect(registry.get("user/message")).toMatchObject({
      messageRole: "user",
      messageField: null,
    });
    expect(registry.has("assistant/message")).toBe(true);
    expect(registry.has("tool/result")).toBe(true);
    expect(types).toEqual(
      expect.arrayContaining([
        "system/message",
        "developer/message",
        "assistant/message",
        "tool/result",
        "turn/start",
      ])
    );
    expect(registry.get("turn/start")?.messageRole).toBeUndefined();
  });

  it("registers a new definition and its disposer removes it", () => {
    const registry = new SessionEventTypeRegistry();
    const definition: SessionEventTypeDefinition = {
      type: "plugin/notice",
      description: "A plugin notice",
      messageRole: "assistant",
      messageField: "message",
    };

    const dispose = registry.register(definition);

    expect(registry.has("plugin/notice")).toBe(true);
    expect(registry.get("plugin/notice")).toEqual(definition);
    expect(registry.list().map((entry) => entry.type)).toContain(
      "plugin/notice"
    );

    dispose();
    dispose();

    expect(registry.has("plugin/notice")).toBe(false);
    expect(registry.get("plugin/notice")).toBeUndefined();
  });

  it("disposing a replacement restores the prior definition", () => {
    const registry = new SessionEventTypeRegistry();
    const original = registry.get("user/message")!;

    const dispose = registry.register({
      ...original,
      description: "overridden description",
    });
    expect(registry.get("user/message")?.description).toBe(
      "overridden description"
    );

    dispose();
    expect(registry.get("user/message")).toBe(original);
    expect(registry.get("user/message")).toEqual(original);
  });

  it("rejects a definition without a type", () => {
    const registry = new SessionEventTypeRegistry();

    expect(() =>
      registry.register({ type: "" } as SessionEventTypeDefinition)
    ).toThrow(HarnessError);
  });

  it("projects built-in message-producing types and skips empty content", () => {
    expect(
      deriveMessageFromEvent({
        type: "user/message",
        payload: { id: "user-1", role: "user", content: "hello" },
        seq: 0,
      })
    ).toEqual({ id: "user-1", role: "user", content: "hello" });

    expect(
      deriveMessageFromEvent({
        type: "assistant/message",
        payload: {
          message: { id: "assistant-1", role: "assistant", content: "ok" },
        },
        seq: 1,
      })?.id
    ).toBe("assistant-1");

    expect(
      deriveMessageFromEvent({
        type: "assistant/message",
        payload: {
          message: { id: "assistant-empty", role: "assistant", content: "   " },
        },
        seq: 2,
      })
    ).toBeNull();

    expect(
      deriveMessageFromEvent({
        type: "assistant/message",
        payload: { message: { id: "assistant-blocks", content: [] } },
        seq: 3,
      })
    ).toBeNull();

    expect(
      deriveMessageFromEvent({ type: "turn/start", payload: {}, seq: 4 })
    ).toBeNull();
  });

  it("recognizes empty content strings and blocks", () => {
    expect(isEmptyContent(undefined)).toBe(true);
    expect(isEmptyContent("   ")).toBe(true);
    expect(isEmptyContent([])).toBe(true);
    expect(isEmptyContent("visible")).toBe(false);
    expect(isEmptyContent([{ type: "text", text: "visible" }])).toBe(false);
  });

  it("projects a plugin-registered message-producing type through deriveMessages", async () => {
    const bus = new EventBus();
    bus.clear();
    const service = new SessionLogService();
    await service.initialize({
      adapter: "ram",
      alias: `event-types-${randomUUID()}`,
    });

    const type = `plugin/notice-${randomUUID()}`;
    const dispose = sessionEventTypes.register({
      type,
      description: "Plugin-provided assistant notice",
      messageRole: "assistant",
      messageField: "message",
    });

    try {
      const session = await service.createSession();
      await service.append(session.sessionId, type, {
        message: {
          id: "plugin-1",
          role: "assistant",
          content: "plugin message",
        },
      });

      const messages = await service.deriveMessages(session.sessionId);

      expect(messages.map((message) => message.id)).toEqual(["plugin-1"]);
      expect(messages[0]).toMatchObject({
        role: "assistant",
        content: "plugin message",
      });
    } finally {
      dispose();
      bus.clear();
    }

    expect(sessionEventTypes.has(type)).toBe(false);
  });
});
