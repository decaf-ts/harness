import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Repository } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SessionEvent } from "../../../../src/shared/session/models";

describe("the session history cache", () => {
  let sessions: SessionLogService;
  let alias: string;

  beforeEach(async () => {
    alias = `harness-history-cache-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
  });

  afterEach(() => {
    if (alias) Adapter.unregister(alias);
  });

  it("does not duplicate an event appended while a stale history read is in flight", async () => {
    const { sessionId } = await sessions.createSession({ title: "cache", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0]);

    const internals = sessions as unknown as {
      freshEvents: (...args: unknown[]) => Promise<SessionEvent[] | null>;
    };
    const original = internals.freshEvents;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let appended: SessionEvent | undefined;
    internals.freshEvents = async () => {
      entered();
      await gate;
      return appended ? [appended] : [];
    };
    try {
      const stale = sessions.history(sessionId);
      await started;
      appended = await sessions.append(sessionId, "trace/second", { n: 2 });
      release();
      expect((await stale).map((event) => event.seq)).toEqual([0, 1]);
    } finally {
      internals.freshEvents = original;
    }
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1]);
  });

  it("reloads when the cached tail is gone from the adapter table", async () => {
    const { sessionId } = await sessions.createSession({ title: "tail", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    await sessions.append(sessionId, "trace/second", { n: 2 });
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1]);

    const internals = sessions as unknown as {
      eventCache: Map<string, { events: SessionEvent[]; tableSize?: number }>;
    };
    const entry = internals.eventCache.get(sessionId)!;
    const fakeTail = new SessionEvent({
      id: `${sessionId}:2`,
      sessionId,
      seq: 2,
      type: "trace/fake",
      payload: { n: 3 },
      ts: Date.now(),
    });
    internals.eventCache.set(sessionId, {
      events: [entry.events[0], fakeTail],
      tableSize: entry.tableSize,
    });

    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1]);
  });

  it("drops the cache when an own append skips a sequence taken by another writer", async () => {
    const { sessionId } = await sessions.createSession({ title: "gap", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0]);
    await Repository.forModel(SessionEvent, alias).create(
      new SessionEvent({
        id: `${sessionId}:1`,
        sessionId,
        seq: 1,
        type: "trace/taken",
        payload: { n: 2 },
        ts: Date.now(),
      })
    );

    const event = await sessions.append(sessionId, "trace/third", { n: 3 });
    expect(event.seq).toBe(2);
    const internals = sessions as unknown as { eventCache: Map<string, unknown> };
    expect(internals.eventCache.has(sessionId)).toBe(false);
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1, 2]);
  });

  it("answers an unchanged history without scanning the table keys", async () => {
    const { sessionId } = await sessions.createSession({ title: "unchanged", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    await sessions.history(sessionId);
    const internals = sessions as unknown as {
      eventTable(): Map<unknown, unknown> | undefined;
    };
    const table = internals.eventTable()!;
    const originalKeys = table.keys.bind(table);
    let scans = 0;
    table.keys = function* () {
      scans += 1;
      yield* originalKeys();
    } as typeof table.keys;
    try {
      expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0]);
    } finally {
      delete (table as unknown as { keys?: unknown }).keys;
    }
    expect(scans).toBe(0);
  });

  it("clears the cache when persistence is released again", async () => {
    const { sessionId } = await sessions.createSession({ title: "released", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    await sessions.history(sessionId);
    const internals = sessions as unknown as { eventCache: Map<string, unknown> };
    expect(internals.eventCache.size).toBe(1);

    await sessions.initialize({ adapter: "ram", alias });

    expect(internals.eventCache.size).toBe(0);
  });

  it("does not share the cached event array with storedEvents callers", async () => {
    const { sessionId } = await sessions.createSession({ title: "copied", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    await sessions.history(sessionId);
    const internals = sessions as unknown as {
      storedEvents(id: string): Promise<SessionEvent[]>;
    };

    const first = await internals.storedEvents(sessionId);
    expect(first.map((event) => event.seq)).toEqual([0]);
    first.pop();

    expect(
      (await internals.storedEvents(sessionId)).map((event) => event.seq)
    ).toEqual([0]);
  });

  it("does not let a merged fresh read hide an event that arrived during it", async () => {
    const { sessionId } = await sessions.createSession({ title: "merged", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0]);
    const repository = Repository.forModel(SessionEvent, alias);
    const fresh = await repository.create(
      new SessionEvent({
        id: `${sessionId}:1`,
        sessionId,
        seq: 1,
        type: "trace/second",
        payload: { n: 2 },
        ts: Date.now(),
      })
    );
    await repository.create(
      new SessionEvent({
        id: `${sessionId}:2`,
        sessionId,
        seq: 2,
        type: "trace/third",
        payload: { n: 3 },
        ts: Date.now(),
      })
    );

    const internals = sessions as unknown as {
      freshEvents: (...args: unknown[]) => Promise<SessionEvent[] | null>;
    };
    const original = internals.freshEvents;
    internals.freshEvents = async () => [fresh];
    try {
      expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1]);
    } finally {
      internals.freshEvents = original;
    }
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1, 2]);
  });

  it("clears the child cache before and after copying a fork prefix", async () => {
    const source = await sessions.createSession({ title: "source", model: "mock" });
    await sessions.append(source.sessionId, "trace/first", { n: 1 });
    await sessions.append(source.sessionId, "trace/second", { n: 2 });
    const childId = `fork-${randomUUID()}`;
    await sessions.createSession({ sessionId: childId, title: "child", model: "mock" });
    await sessions.append(childId, "trace/first", { n: 1 });
    await sessions.history(childId);

    const internals = sessions as unknown as {
      eventCache: Map<string, unknown>;
      events: {
        create: (...args: any[]) => Promise<any>;
      };
    };
    const originalCreate = internals.events.create.bind(internals.events);
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => (entered = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    let countRead = false;
    internals.events.create = async (event: SessionEvent, ...args: any[]) => {
      if (event.id === `${childId}:1`) {
        entered();
        await gate;
      }
      if (event.id === `${childId}:2` && !countRead) {
        countRead = true;
        await sessions.history(childId);
      }
      return originalCreate(event, ...args);
    };
    try {
      const forked = sessions.forkSession({
        sourceSessionId: source.sessionId,
        boundarySeq: 1,
        childSessionId: childId,
      });
      await started;
      expect(internals.eventCache.has(childId)).toBe(false);
      release();
      await forked;
    } finally {
      internals.events.create = originalCreate;
    }
    expect(internals.eventCache.has(childId)).toBe(false);
  });
});
