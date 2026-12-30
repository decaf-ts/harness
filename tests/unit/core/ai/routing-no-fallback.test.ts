import "reflect-metadata";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmRoutingService } from "../../../../src/backend/core/ai/routing/LlmRoutingService";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("LlmRoutingService and an error that must not be tried elsewhere", () => {
  let dispose: () => void;
  let service: LlmRoutingService;

  beforeEach(() => {
    service = new LlmRoutingService();
    dispose = service.initialize({
      bus: new EventBus(),
      sessions: { append: async () => undefined } as unknown as SessionLogService,
      providers: [
        { id: "first", models: [{ model: "a" }] },
        { id: "second", models: [{ model: "b" }] },
      ],
      defaults: {
        primary: { role: "primary", provider: "first", model: "a" },
        fallback: { role: "fallback", provider: "second", model: "b" },
      },
    });
  });
  afterEach(() => {
    dispose();
    service.dispose();
  });

  /** Runs the chain with a first provider that fails, and returns who was called and how it ended. */
  const run = async (failure: unknown) => {
    const called: string[] = [];
    const ending = await service
      .executeWithFallback({
        execute: async ({ provider }) => {
          called.push(provider);
          if (provider === "first") throw failure;
          return "answered";
        },
      })
      .catch((error: unknown) => error);
    return { called, ending };
  };

  it("C36 stops the chain at a marked error", async () => {
    const marked = Object.assign(new Error("stopped after output"), { noFallback: true });
    expect(await run(marked)).toEqual({ called: ["first"], ending: marked });

    const ordinary = await run(new Error("unavailable"));
    expect(ordinary.called).toEqual(["first", "second"]);
    expect(ordinary.ending).toMatchObject({ result: "answered" });
  });
});
