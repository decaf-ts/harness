/**
 * @module harness-inbox/tests/integration/inbox-retention.test
 * @summary F3 coverage for SAA-3377: the inbox prunes the oldest items once the
 * append counter crosses the 64-event boundary and the persisted row count
 * exceeds `HARNESS_INBOX_MAX_ROWS`, without breaking `list`/`unreadCount`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { InboxProjectionService } from "../../src/services/InboxProjectionService.js";
import "../../src/services/InboxProjectionService.js";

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

const ALIAS = `inbox-retention-${randomUUID()}`;
const SESSION_CHANNEL = "session/event";
const APPEND_COUNT = 64;
const ROW_CAP = 5;

let adapter: RamAdapter;
let bus: FakeBus;
let inbox: InboxProjectionService;
let previousCap: string | undefined;

function approvalEvent(id: string, ts: number) {
  return {
    type: "interaction/approval",
    sessionId: "session-retention",
    ts,
    payload: {
      interaction: {
        id,
        kind: "approval",
        payload: { summary: `Approve ${id}` },
      },
    },
  };
}

beforeAll(async () => {
  previousCap = process.env.HARNESS_INBOX_MAX_ROWS;
  process.env.HARNESS_INBOX_MAX_ROWS = String(ROW_CAP);

  adapter = new RamAdapter({ user: "harness" }, ALIAS);
  await adapter.initialize();
  Adapter.setCurrent(ALIAS);
  bus = new FakeBus();
  inbox = Service.get<InboxProjectionService>("harness-inbox-projection");
  inbox.attach({ bus });
});

afterAll(() => {
  inbox.detach();
  Adapter.unregister(ALIAS);
  if (previousCap === undefined) delete process.env.HARNESS_INBOX_MAX_ROWS;
  else process.env.HARNESS_INBOX_MAX_ROWS = previousCap;
});

beforeEach(() => {
  adapter.client.clear();
});

describe("inbox retention", () => {
  it("prunes the oldest items at the append boundary while list/unreadCount keep working", async () => {
    for (let index = 0; index < APPEND_COUNT; index += 1) {
      await bus.dispatch(
        SESSION_CHANNEL,
        approvalEvent(`int-${index}`, 1_000 + index)
      );
    }

    const items = await inbox.list();
    expect(items).toHaveLength(ROW_CAP);
    // The newest-first read survives pruning and keeps the most recent items.
    expect(items.map((item) => item.occurredAt)).toEqual([
      1_000 + APPEND_COUNT - 1,
      1_000 + APPEND_COUNT - 2,
      1_000 + APPEND_COUNT - 3,
      1_000 + APPEND_COUNT - 4,
      1_000 + APPEND_COUNT - 5,
    ]);

    const badge = await inbox.unreadCount();
    expect(badge.unread).toBe(ROW_CAP);
    expect(badge.byCategory).toEqual({ interaction: ROW_CAP });
    expect((await inbox.list({ limit: 2 })).map((item) => item.occurredAt)).toEqual([
      1_000 + APPEND_COUNT - 1,
      1_000 + APPEND_COUNT - 2,
    ]);
  });
});
