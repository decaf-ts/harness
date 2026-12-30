/**
 * @module harness-audit/tests/integration/audit-controller.test
 * @summary Integration coverage for the audit REST surface mounted by the
 * bundle: list filters, count, single read, 404 mapping, and validation errors.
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
import "../../src/services/AuditProjectionService.js";
import { auditBundle } from "../../src/bundle.js";
import { AuditController } from "../../src/http/AuditController.js";
import { AuditError, AuditNotFoundError } from "../../src/errors.js";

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

const ALIAS = `audit-controller-${randomUUID()}`;
const SESSION_CHANNEL = "session/event";

let adapter: RamAdapter;
let bus: FakeBus;
let controller: AuditController;

function sessionEvent(type: string, ts: number, sessionId = "session-1") {
  return { type, sessionId, ts, payload: {} };
}

beforeAll(async () => {
  adapter = new RamAdapter({ user: "harness" }, ALIAS);
  await adapter.initialize();
  Adapter.setCurrent(ALIAS);
  bus = new FakeBus();

  const context = {
    pluginId: "audit",
    bus,
    effect() {
      return undefined;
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
  auditBundle.register(context);

  controller = new AuditController(undefined as any);
});

afterAll(() => {
  Adapter.unregister(ALIAS);
});

beforeEach(() => {
  adapter.client.clear();
});

describe("AuditController list", () => {
  it("returns entries newest first", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created", 1_000));
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated", 3_000));

    const entries = await controller.list();

    expect(entries.map((entry) => entry.at)).toEqual([3_000, 1_000]);
  });

  it("filters by category, action, sessionId, since, until, and limit", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created", 1_000, "s-1"));
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated", 2_000, "s-2"));
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/closed", 3_000, "s-1"));

    expect(
      await controller.list("session", "session/updated")
    ).toHaveLength(1);
    expect(
      await controller.list(undefined, undefined, "s-1")
    ).toHaveLength(2);
    expect(
      await controller.list(undefined, undefined, undefined, "2000")
    ).toHaveLength(2);
    expect(
      await controller.list(undefined, undefined, undefined, undefined, "1500")
    ).toHaveLength(1);
    expect(
      await controller.list(undefined, undefined, undefined, "1500", "2500")
    ).toHaveLength(1);
    expect(
      await controller.list(undefined, undefined, undefined, undefined, undefined, "2")
    ).toHaveLength(2);
  });

  it.each([
    { field: "since", since: "abc", until: undefined, limit: undefined },
    { field: "until", since: undefined, until: "abc", limit: undefined },
    { field: "limit", since: undefined, until: undefined, limit: "abc" },
  ])(
    "rejects an invalid $field with a 400 validation error",
    ({ since, until, limit }) => {
      expect(() =>
        controller.list(undefined, undefined, undefined, since, until, limit)
      ).toThrow(AuditError);
      try {
        controller.list(undefined, undefined, undefined, since, until, limit);
      } catch (error) {
        expect((error as AuditError).code).toBe(400);
      }
    }
  );

  it.each(["0", "-2"])(
    "rejects a non-positive limit %s with a 400 validation error",
    (limit) => {
      expect(() =>
        controller.list(
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          limit
        )
      ).toThrow(AuditError);
      try {
        controller.list(undefined, undefined, undefined, undefined, undefined, limit);
      } catch (error) {
        expect((error as AuditError).code).toBe(400);
      }
    }
  );

  it("rejects a limit above 1000 with a 400 validation error", () => {
    expect(() =>
      controller.list(undefined, undefined, undefined, undefined, undefined, "1001")
    ).toThrow(AuditError);
    try {
      controller.list(undefined, undefined, undefined, undefined, undefined, "1001");
    } catch (error) {
      expect((error as AuditError).code).toBe(400);
      expect((error as AuditError).message).toContain("at most 1000");
    }
  });

  it.each(["bogus", "not-a-category"])(
    "rejects the unknown category %s with a 400 validation error",
    (category) => {
      expect(() => controller.list(category)).toThrow(AuditError);
      try {
        controller.list(category);
      } catch (error) {
        expect((error as AuditError).code).toBe(400);
        expect((error as AuditError).message).toContain("Unknown audit category");
      }
    }
  );

  it("still accepts a known category and keeps newest-first order", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created", 1_000));
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated", 2_000));
    await bus.dispatch("plugin.catalog", { rev: 1, ids: {} });

    const sessions = await controller.list("session");

    expect(sessions.every((entry) => entry.category === "session")).toBe(true);
    expect(sessions.map((entry) => entry.at)).toEqual([2_000, 1_000]);
  });
});

describe("AuditController count and get", () => {
  it("counts entries and splits by category, honoring the category filter", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created", 1_000));
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated", 2_000));
    await bus.dispatch("plugin.catalog", { rev: 2, ids: {} });

    const all = await controller.count();
    expect(all.total).toBe(3);
    expect(all.byCategory).toEqual({ session: 2, plugin: 1 });

    const plugins = await controller.count("plugin");
    expect(plugins.total).toBe(1);
    expect(plugins.byCategory).toEqual({ plugin: 1 });
  });

  it("rejects an unknown category with a 400 validation error", () => {
    expect(() => controller.count("bogus")).toThrow(AuditError);
    try {
      controller.count("bogus");
    } catch (error) {
      expect((error as AuditError).code).toBe(400);
      expect((error as AuditError).message).toContain("Unknown audit category");
    }
  });

  it("reads one entry and maps an unknown id to AuditNotFoundError (404)", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created", 1_000));
    const [entry] = await controller.list();

    expect((await controller.get(entry.id)).id).toBe(entry.id);

    const error = await controller.get("missing").catch((reason) => reason);
    expect(error).toBeInstanceOf(AuditNotFoundError);
    expect((error as AuditNotFoundError).code).toBe(404);
  });
});
