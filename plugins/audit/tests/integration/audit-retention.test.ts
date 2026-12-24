/**
 * @module harness-audit/tests/integration/audit-retention.test
 * @summary F3 coverage for SAA-3377: the audit trail prunes the oldest rows
 * once the append counter crosses the 64-event boundary and the persisted row
 * count exceeds `HARNESS_AUDIT_MAX_ROWS`, without breaking `list`/`count`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { AuditProjectionService } from "../../src/services/AuditProjectionService.js";
import "../../src/services/AuditProjectionService.js";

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

const ALIAS = `audit-retention-${randomUUID()}`;
const SESSION_CHANNEL = "session/event";
const APPEND_COUNT = 64;
const ROW_CAP = 5;

let adapter: RamAdapter;
let bus: FakeBus;
let audit: AuditProjectionService;
let previousCap: string | undefined;

beforeAll(async () => {
  previousCap = process.env.HARNESS_AUDIT_MAX_ROWS;
  process.env.HARNESS_AUDIT_MAX_ROWS = String(ROW_CAP);

  adapter = new RamAdapter({ user: "harness" }, ALIAS);
  await adapter.initialize();
  Adapter.setCurrent(ALIAS);
  bus = new FakeBus();
  audit = Service.get<AuditProjectionService>("harness-audit-projection");
  audit.attach({ bus });
});

afterAll(() => {
  audit.detach();
  Adapter.unregister(ALIAS);
  if (previousCap === undefined) delete process.env.HARNESS_AUDIT_MAX_ROWS;
  else process.env.HARNESS_AUDIT_MAX_ROWS = previousCap;
});

beforeEach(() => {
  adapter.client.clear();
});

describe("audit retention", () => {
  it("prunes the oldest rows at the append boundary while list/count keep working", async () => {
    for (let index = 0; index < APPEND_COUNT; index += 1) {
      await bus.dispatch(SESSION_CHANNEL, {
        type: "session/updated",
        sessionId: "session-retention",
        ts: 1_000 + index,
        payload: {},
      });
    }

    const count = await audit.count();
    expect(count.total).toBe(ROW_CAP);
    expect(count.byCategory).toEqual({ session: ROW_CAP });

    const entries = await audit.list();
    expect(entries).toHaveLength(ROW_CAP);
    // The newest-first read survives pruning and keeps the most recent rows.
    expect(entries.map((entry) => entry.at)).toEqual(
      [1_000 + APPEND_COUNT - 1, 1_000 + APPEND_COUNT - 2, 1_000 + APPEND_COUNT - 3, 1_000 + APPEND_COUNT - 4, 1_000 + APPEND_COUNT - 5]
    );
    expect((await audit.list({ limit: 2 })).map((entry) => entry.at)).toEqual([
      1_000 + APPEND_COUNT - 1,
      1_000 + APPEND_COUNT - 2,
    ]);
  });
});
