/**
 * @module harness-inbox/tests/integration/inbox-controller.test
 * @summary Integration coverage for the inbox REST surface mounted by the
 * bundle: list filters, badge, single read, reversible read/unread, mark-all,
 * and validation errors.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, vi } from "vitest";
vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property: string,
    descriptor: PropertyDescriptor
  ) => descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Post: () => methodDecorator(),
    Query: () => () => undefined,
    Param: () => () => undefined,
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
}));

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import "../../src/services/InboxProjectionService.js";
import { inboxBundle } from "../../src/bundle.js";
import { InboxController } from "../../src/http/InboxController.js";
import {
  InboxError,
  InboxNotFoundError,
} from "../../src/errors.js";

class FakeBus {
  private readonly handlers = new Map<
    string,
    Array<(payload: unknown) => unknown>
  >();

  register(
    event: string,
    _mode: string,
    handler: (payload: unknown) => unknown
  ): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const current = this.handlers.get(event) ?? [];
      const index = current.indexOf(handler);
      if (index >= 0) current.splice(index, 1);
    };
  }

  async dispatch(event: string, payload: unknown): Promise<void> {
    for (const handler of [...(this.handlers.get(event) ?? [])]) {
      await handler(payload);
    }
  }
}

const ALIAS = `inbox-controller-${randomUUID()}`;
let adapter: RamAdapter;
let bus: FakeBus;
let controller: InboxController;

function approvalEvent(id: string, ts: number, extra: Record<string, any> = {}) {
  return {
    type: "interaction/approval",
    sessionId: "session-1",
    ts,
    payload: {
      interaction: {
        id,
        kind: "approval",
        payload: { summary: `Summary ${id}` },
      },
    },
    ...extra,
  };
}

beforeAll(async () => {
  adapter = new RamAdapter({ user: "harness" }, ALIAS);
  await adapter.initialize();
  Adapter.setCurrent(ALIAS);
  bus = new FakeBus();

  const effects: Array<() => void> = [];
  const context = {
    pluginId: "inbox",
    bus,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
    registerModel() {
      return () => undefined;
    },
    registerPage() {
      return () => undefined;
    },
    registerContribution() {
      return () => undefined;
    },
    registerController() {
      return () => undefined;
    },
  };
  inboxBundle.register(context);

  controller = new InboxController(undefined as any);
});

afterAll(() => {
  Adapter.unregister(ALIAS);
});

beforeEach(() => {
  adapter.client.clear();
});

describe("InboxController list", () => {
  it("returns items newest first", async () => {
    await bus.dispatch("session/event", approvalEvent("old", 1_000));
    await bus.dispatch("session/event", approvalEvent("new", 3_000));

    const items = await controller.list();

    expect(items.map((item) => item.refId)).toEqual(["new", "old"]);
    expect(items[0].occurredAt).toBeGreaterThan(items[1].occurredAt);
  });

  it("filters by status, category, kind, sessionId, and limit", async () => {
    await bus.dispatch("session/event", approvalEvent("a1", 1_000));
    await bus.dispatch("session/event", approvalEvent("a2", 2_000));
    await bus.dispatch("session/event", {
      type: "interaction/question",
      sessionId: "session-2",
      ts: 3_000,
      payload: {
        interaction: {
          id: "q1",
          kind: "question",
          payload: { questions: [{ question: "Which?" }] },
        },
      },
    });

    expect(await controller.list("unread")).toHaveLength(3);
    expect(
      await controller.list(undefined, "interaction")
    ).toHaveLength(3);
    expect(
      (await controller.list(undefined, "interaction")).map(
        (item) => item.refId
      )
    ).toEqual(["q1", "a2", "a1"]);
    expect(
      await controller.list(undefined, undefined, "interaction/approval")
    ).toHaveLength(2);
    expect(
      await controller.list(undefined, undefined, undefined, "session-2")
    ).toHaveLength(1);
    expect(
      await controller.list(undefined, undefined, undefined, undefined, "1")
    ).toHaveLength(1);
  });

  it("rejects an unknown status with a 400 validation error", () => {
    expect(() => controller.list("bogus")).toThrow(InboxError);
    try {
      controller.list("bogus");
    } catch (error) {
      expect((error as InboxError).code).toBe(400);
    }
  });

  it.each(["0", "-3", "abc"])(
    "rejects an invalid limit %s with a 400 validation error",
    (limit) => {
      expect(() => controller.list(undefined, undefined, undefined, undefined, limit)).toThrow(
        InboxError
      );
      try {
        controller.list(undefined, undefined, undefined, undefined, limit);
      } catch (error) {
        expect((error as InboxError).code).toBe(400);
      }
    }
  );

  it("rejects a limit above 1000 with a 400 validation error", () => {
    expect(() =>
      controller.list(undefined, undefined, undefined, undefined, "1001")
    ).toThrow(InboxError);
    try {
      controller.list(undefined, undefined, undefined, undefined, "1001");
    } catch (error) {
      expect((error as InboxError).code).toBe(400);
      expect((error as InboxError).message).toContain("at most 1000");
    }
  });

  it.each(["bogus", "not-a-category"])(
    "rejects the unknown category %s with a 400 validation error",
    (category) => {
      expect(() =>
        controller.list(undefined, category)
      ).toThrow(InboxError);
      try {
        controller.list(undefined, category);
      } catch (error) {
        expect((error as InboxError).code).toBe(400);
        expect((error as InboxError).message).toContain("Unknown inbox category");
      }
    }
  );
});

describe("InboxController badge and reads", () => {
  it("returns the unread count and per-category split for the badge", async () => {
    await bus.dispatch("session/event", approvalEvent("a1", 1_000));
    await bus.dispatch("session/event", approvalEvent("a2", 2_000));

    const badge = await controller.badge();

    expect(badge).toEqual({ unread: 2, byCategory: { interaction: 2 } });
  });

  it("reads one item and maps an unknown id to InboxNotFoundError (404)", async () => {
    await bus.dispatch("session/event", approvalEvent("a1", 1_000));
    const [item] = await controller.list();

    expect((await controller.get(item.id)).refId).toBe("a1");

    const error = await controller.get("missing").catch((reason) => reason);
    expect(error).toBeInstanceOf(InboxNotFoundError);
    expect((error as InboxNotFoundError).code).toBe(404);
  });

  it("marks all read and reports the updated count", async () => {
    await bus.dispatch("session/event", approvalEvent("a1", 1_000));
    await bus.dispatch("session/event", approvalEvent("a2", 2_000));

    expect(await controller.markAllRead()).toEqual({ updated: 2 });
    expect((await controller.badge()).unread).toBe(0);
  });

  it("marks one item read and unread reversibly", async () => {
    await bus.dispatch("session/event", approvalEvent("a1", 1_000));
    const [item] = await controller.list();

    const read = await controller.markRead(item.id);
    expect(read.status).toBe("read");

    const unread = await controller.markUnread(item.id);
    expect(unread.status).toBe("unread");
    expect((await controller.badge()).unread).toBe(1);
  });
});
