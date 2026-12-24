import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  GENUI_ACTION_EVENT,
  GENUI_ACTION_ID_MAX,
  GENUI_ACTION_SOURCE,
  GenuiActionService,
} from "../../../../plugins/gen-ui/src/backend/services/GenuiActionService";
import { GenuiValidationError } from "../../../../plugins/gen-ui/src/shared/errors";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

class RecordingSessionApi {
  readonly messages: Array<{ sessionId: string; content: string }> = [];

  async sendMessage(
    sessionId: string,
    content: string
  ): Promise<{ queuedAt: number }> {
    this.messages.push({ sessionId, content });
    return { queuedAt: Date.now() };
  }
}

describe("GenuiActionService identifier caps (real RAM session log + real event bus)", () => {
  let sessions: SessionLogService;
  let api: RecordingSessionApi;
  let actions: GenuiActionService;
  let sessionId: string;

  beforeAll(async () => {
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `genui-action-caps-unit-${randomUUID()}`,
    });
    api = new RecordingSessionApi();
    Injectables.register(api, Symbol.for("harness-session-api"), {
      singleton: true,
    }, true);
    actions = new GenuiActionService();
  });

  beforeEach(async () => {
    actions.configure(true);
    api.messages.length = 0;
    const session = await sessions.createSession({ title: "action caps" });
    sessionId = session.sessionId;
  });

  async function actionEvents(): Promise<Array<Record<string, any>>> {
    const history = await sessions.history(sessionId);
    return history.filter((event) => event.type === GENUI_ACTION_EVENT);
  }

  it("uses a 200-character identifier cap", () => {
    expect(GENUI_ACTION_ID_MAX).toBe(200);
  });

  it.each(["specId", "blockId"] as const)(
    "accepts a %s of exactly the 200-character cap",
    async (field) => {
      const identifier = "x".repeat(GENUI_ACTION_ID_MAX);

      const receipt = await actions.relay({
        sessionId,
        name: "submit",
        payload: { value: 1 },
        [field]: identifier,
      } as any);

      expect(receipt.accepted).toBe(true);
      const events = await actionEvents();
      expect(events).toHaveLength(1);
      expect(events[0].payload[field]).toBe(identifier);
      expect(events[0].payload[field]).toHaveLength(GENUI_ACTION_ID_MAX);
      expect(events[0].payload.source).toBe(GENUI_ACTION_SOURCE);
      expect(api.messages).toHaveLength(1);
    }
  );

  it.each(["specId", "blockId"] as const)(
    "rejects a %s one character over the cap without writing the action event",
    async (field) => {
      const identifier = "y".repeat(GENUI_ACTION_ID_MAX + 1);

      await expect(
        actions.relay({
          sessionId,
          name: "submit",
          payload: { value: 1 },
          [field]: identifier,
        } as any)
      ).rejects.toBeInstanceOf(GenuiValidationError);

      expect(await actionEvents()).toHaveLength(0);
      expect(api.messages).toHaveLength(0);
    }
  );

  it.each(["specId", "blockId"] as const)(
    "rejects a non-string %s without writing the action event",
    async (field) => {
      for (const value of [42, null, {}, ["id"]] as unknown[]) {
        await expect(
          actions.relay({
            sessionId,
            name: "submit",
            payload: { value: 1 },
            [field]: value,
          } as any)
        ).rejects.toBeInstanceOf(GenuiValidationError);
      }

      expect(await actionEvents()).toHaveLength(0);
      expect(api.messages).toHaveLength(0);
    }
  );
});
