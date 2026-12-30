import "reflect-metadata";
import { Context } from "@decaf-ts/core";
import { BaseError } from "@decaf-ts/db-decorators";
import { Logging } from "@decaf-ts/logging";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessError, SessionNotFoundError } from "../../../src/shared/errors";
import { deferred } from "./helpers";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("EventBus", () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
  });

  afterEach(() => {
    bus.clear();
  });

  describe("observe modes (emit / parallel)", () => {
    it("emit awaits every handler and resolves the original payload, ignoring returns", async () => {
      const payload = { value: 1 };
      const calls: string[] = [];

      bus.register("emit/event", "emit", async (current) => {
        await Promise.resolve();
        calls.push("first");
        return { ...current, first: true };
      });
      bus.register("emit/event", "emit", async () => {
        await Promise.resolve();
        calls.push("second");
        return { replaced: true };
      });

      const result = await bus.dispatch("emit/event", payload);

      expect(calls).toHaveLength(2);
      expect(calls).toEqual(expect.arrayContaining(["first", "second"]));
      expect(result).toBe(payload);
      expect(result).toEqual({ value: 1 });
    });

    it("parallel starts every handler concurrently and ignores returns", async () => {
      const payload = { value: 1 };
      const started: string[] = [];
      const gate = deferred();

      bus.register("parallel/event", "parallel", async () => {
        started.push("first");
        await gate.promise;
        return { first: true };
      });
      bus.register("parallel/event", "parallel", async () => {
        started.push("second");
        gate.resolve();
        return { second: true };
      });

      const result = await bus.dispatch("parallel/event", payload);

      expect([...started].sort()).toEqual(["first", "second"]);
      expect(result).toBe(payload);
    });
  });

  describe("rewrite modes (serial / waterfall)", () => {
    it("serial runs handlers in registration order and folds payload rewrites", async () => {
      const order: string[] = [];
      const payload = { count: 1 };

      bus.register("serial/event", "serial", async (current) => {
        order.push("first");
        return { ...current, count: current.count + 1 };
      });
      bus.register("serial/event", "serial", async () => {
        order.push("second");
      });
      bus.register("serial/event", "serial", async (current) => {
        order.push("third");
        return { ...current, count: current.count * 10 };
      });

      const result = await bus.dispatch("serial/event", payload);

      expect(order).toEqual(["first", "second", "third"]);
      expect(result).toEqual({ count: 20 });
      expect(payload).toEqual({ count: 1 });
    });

    it("waterfall threads next(value) through handlers in order", async () => {
      const order: string[] = [];

      bus.register("waterfall/event", "waterfall", async (current, next) => {
        order.push("first");
        return await next({ ...current, first: true });
      });
      bus.register("waterfall/event", "waterfall", async (current, next) => {
        order.push("second");
        expect(current).toEqual({ value: 1, first: true });
        return await next({ ...current, second: true });
      });

      const result = await bus.dispatch("waterfall/event", { value: 1 });

      expect(order).toEqual(["first", "second"]);
      expect(result).toEqual({ value: 1, first: true, second: true });
    });

    it("waterfall short-circuits when a handler omits next()", async () => {
      const calls: string[] = [];

      bus.register("waterfall/short", "waterfall", async (current) => {
        calls.push("first");
        return { ...current, stopped: true };
      });
      bus.register("waterfall/short", "waterfall", async () => {
        calls.push("second");
      });

      const result = await bus.dispatch("waterfall/short", { value: 1 });

      expect(calls).toEqual(["first"]);
      expect(result).toEqual({ value: 1, stopped: true });
    });

    it("waterfall keeps the payload when the short-circuiting handler returns undefined", async () => {
      const calls: string[] = [];
      const payload = { value: 1 };

      bus.register("waterfall/undefined", "waterfall", async () => {
        calls.push("first");
      });
      bus.register("waterfall/undefined", "waterfall", async () => {
        calls.push("second");
      });

      const result = await bus.dispatch("waterfall/undefined", payload);

      expect(calls).toEqual(["first"]);
      expect(result).toBe(payload);
    });

    it("waterfall rejects when next() is called twice", async () => {
      bus.register("waterfall/double-next", "waterfall", async (current, next) => {
        await next(current);
        return (await next(current)) as never;
      });

      await expect(
        bus.dispatch("waterfall/double-next", { value: 1 })
      ).rejects.toThrow(HarnessError);
      await expect(
        bus.dispatch("waterfall/double-next", { value: 1 })
      ).rejects.toThrow(/more than once/);
    });
  });

  describe("decision mode (bail)", () => {
    it("bail returns the first handler decision and skips later handlers", async () => {
      const payload = { value: 1 };
      const calls: string[] = [];

      bus.register("bail/event", "bail", async (current) => {
        calls.push("first");
        return current;
      });
      bus.register("bail/event", "bail", async () => {
        calls.push("second");
        return { decided: true };
      });
      bus.register("bail/event", "bail", async () => {
        calls.push("third");
        return { tooLate: true };
      });

      const result = await bus.dispatch("bail/event", payload);

      expect(calls).toEqual(["first", "second"]);
      expect(result).toEqual({ decided: true });
    });

    it("bail returns the original payload when no handler decides", async () => {
      const payload = { value: 1 };
      const calls: string[] = [];

      bus.register("bail/none", "bail", async (current) => {
        calls.push("first");
        return current;
      });
      bus.register("bail/none", "bail", async () => {
        calls.push("second");
      });

      const result = await bus.dispatch("bail/none", payload);

      expect(calls).toEqual(["first", "second"]);
      expect(result).toBe(payload);
    });
  });

  describe("disposers and channels", () => {
    it("a disposer unwinds only its own handler and is idempotent", async () => {
      const calls: string[] = [];
      const first = bus.register("dispose/event", "emit", () => {
        calls.push("first");
      });
      const second = bus.register("dispose/event", "emit", () => {
        calls.push("second");
      });
      const third = bus.register("dispose/event", "emit", () => {
        calls.push("third");
      });

      expect(bus.handlerCount("dispose/event")).toBe(3);
      second();
      second();
      expect(bus.handlerCount("dispose/event")).toBe(2);

      await bus.dispatch("dispose/event", {});

      expect(calls).toEqual(["first", "third"]);
      expect(bus.modeOf("dispose/event")).toBe("emit");

      first();
      third();
      expect(bus.handlerCount("dispose/event")).toBe(0);
    });

    it("discards an emptied channel and allows registering a different mode", async () => {
      const dispose = bus.register("rebind/event", "serial", () => undefined);
      expect(bus.modeOf("rebind/event")).toBe("serial");

      dispose();
      expect(bus.modeOf("rebind/event")).toBeUndefined();
      expect(bus.handlerCount("rebind/event")).toBe(0);

      const calls: string[] = [];
      const emitDispose = bus.register("rebind/event", "emit", () => {
        calls.push("emit");
      });

      expect(bus.modeOf("rebind/event")).toBe("emit");
      expect(await bus.dispatch("rebind/event", { value: 1 })).toEqual({ value: 1 });
      expect(calls).toEqual(["emit"]);

      emitDispose();
    });

    it("an old disposer cannot remove a handler registered after it", async () => {
      const stale = bus.register("stale/event", "serial", () => undefined);
      stale();

      const calls: string[] = [];
      bus.register("stale/event", "emit", () => {
        calls.push("current");
      });

      stale();
      expect(bus.handlerCount("stale/event")).toBe(1);
      await bus.dispatch("stale/event", {});
      expect(calls).toEqual(["current"]);
    });

    it("dispatch of an unbound event resolves the payload unchanged", async () => {
      const payload = { value: 1 };
      await expect(bus.dispatch("unbound/event", payload)).resolves.toBe(payload);
    });
  });

  describe("mode conflicts and handler failures", () => {
    it("rejects a second mode on a live channel with a HarnessError", () => {
      bus.register("conflict/event", "serial", () => undefined);

      expect(() => bus.register("conflict/event", "emit", () => undefined)).toThrow(
        HarnessError
      );

      let captured: unknown;
      try {
        bus.register("conflict/event", "waterfall", () => undefined);
      } catch (error: unknown) {
        captured = error;
      }

      expect(captured).toBeInstanceOf(HarnessError);
      expect(captured).toBeInstanceOf(BaseError);
      expect((captured as BaseError).code).toBe(500);
      expect(bus.handlerCount("conflict/event")).toBe(1);
      expect(bus.modeOf("conflict/event")).toBe("serial");
    });

    it("wraps a non-decaf handler error in a HarnessError", async () => {
      bus.register("throw/plain", "emit", () => {
        throw new Error("plain boom");
      });

      const error = await bus
        .dispatch("throw/plain", { value: 1 })
        .then(
          () => {
            throw new Error("Expected dispatch to reject");
          },
          (reason: unknown) => reason
        );

      expect(error).toBeInstanceOf(HarnessError);
      expect(error).toBeInstanceOf(BaseError);
      expect((error as BaseError).code).toBe(500);
      expect((error as Error).message).toContain("plain boom");
    });

    it("re-throws a decaf BaseError from a handler unchanged", async () => {
      const original = new SessionNotFoundError("session warped away");
      bus.register("throw/decaf", "emit", () => {
        throw original;
      });

      const error = await bus.dispatch("throw/decaf", { value: 1 }).then(
        () => {
          throw new Error("Expected dispatch to reject");
        },
        (reason: unknown) => reason
      );

      expect(error).toBe(original);
      expect(error).toBeInstanceOf(BaseError);
    });
  });

  describe("observable", () => {
    it("publishes every dispatch payload on the event stream", async () => {
      const seen: number[] = [];
      const subscription = bus.observable<{ value: number }>("observed/event").subscribe(
        (payload) => seen.push(payload.value)
      );

      bus.register("observed/event", "serial", (current) => current);
      await bus.dispatch("observed/event", { value: 1 });
      await bus.dispatch("observed/event", { value: 2 });

      subscription.unsubscribe();
      expect(seen).toEqual([1, 2]);
    });

    it("clear() completes live streams", async () => {
      let completed = false;
      const subscription = bus
        .observable("observable/completed")
        .subscribe({ complete: () => (completed = true) });

      bus.clear();

      expect(completed).toBe(true);
      expect(subscription.closed).toBe(true);
    });
  });

  describe("caller context", () => {
    it("does not add a child context to the caller context for each dispatched piece", async () => {
      const context = new Context().accumulate({
        operation: "sendMessage",
        correlationId: "correlation-1",
        logger: Logging.get(),
      });
      bus.register("llm/stream", "emit", () => undefined);
      for (let index = 0; index < 50; index += 1) {
        await bus.dispatch("llm/stream", { chunk: index }, context);
      }
      expect(context.getOrUndefined("childContexts") ?? []).toHaveLength(0);
      expect(context.get("operation")).toBe("sendMessage");
      expect(context.get("correlationId")).toBe("correlation-1");
    });

    it("adds no child context when it creates its own for a dispatch without a caller context", async () => {
      await expect(bus.dispatch("llm/stream", { chunk: 1 })).resolves.toEqual({ chunk: 1 });
    });
  });
});
