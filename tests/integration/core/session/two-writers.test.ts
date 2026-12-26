import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { otherProcess } from "./other-process";
import { afterAll, describe, expect, test } from "vitest";

const root = mkdtempSync(join(tmpdir(), "harness-two-writers-"));

afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A session log as one more process over the same data root would hold it. */
async function writer(
  adapter: "fs" | "ram",
  alias: string
): Promise<SessionLogService> {
  const { SessionLogService } = await otherProcess();
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter, alias, root });
  return sessions;
}

describe("integration: two writers of one session log", () => {
  test("fs: many appends at the same time never replace an event", async () => {
    const alias = `writers-${randomUUID()}`;
    const first = await writer("fs", alias);
    // A second process open on an empty cache: it must discover what the first
    // process creates after it started.
    const second = await writer("fs", alias);
    const { sessionId } = await first.createSession({ title: "kept" });
    await first.append(sessionId, "user/message", { n: "seed" });
    await second.append(sessionId, "user/message", { n: "second-seed" });

    const names = Array.from({ length: 20 }, (_, n) => `n${n}`);
    const events = await Promise.all(
      names.map((n, i) =>
        (i % 2 ? first : second).append(sessionId, "user/message", { n })
      )
    );

    expect(new Set(events.map((event) => event.seq)).size).toBe(20);
    // a fresh boot reads what is really on disk
    const reader = await writer("fs", alias);
    const stored = (await reader.history(sessionId)).map((e) => e.payload?.n);
    expect(stored.sort()).toEqual(["seed", "second-seed", ...names].sort());
    expect((await reader.getSession(sessionId)).title).toBe("kept");
  });

  test("fs: history shows an event another process appended", async () => {
    const alias = `writers-${randomUUID()}`;
    const first = await writer("fs", alias);
    // started before the event exists, so its cache never saw it
    const second = await writer("fs", alias);
    const { sessionId } = await first.createSession({ title: "shared" });
    await first.append(sessionId, "user/message", { n: "elsewhere" });

    const history = await second.history(sessionId);

    expect(history.map((event) => event.payload?.n)).toEqual(["elsewhere"]);
  });

  test("ram: a number taken by another writer is skipped", async () => {
    const { SessionLogService, SessionEvent, Repository } = await otherProcess();
    const alias = `writers-${randomUUID()}`;
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    const { sessionId } = await sessions.createSession();
    await sessions.append(sessionId, "user/message", { n: 0 });
    // the other writer takes seq 1 behind the service's cached number
    await Repository.forModel(SessionEvent, alias).create(
      new SessionEvent({
        id: `${sessionId}:1`,
        sessionId,
        seq: 1,
        type: "user/message",
        payload: { n: 1 },
        ts: Date.now(),
      })
    );

    const event = await sessions.append(sessionId, "user/message", { n: 2 });

    expect(event.seq).toBe(2);
    const stored = await sessions.history(sessionId);
    expect(stored.map((e) => e.payload?.n)).toEqual([0, 1, 2]);
  });

  test("fs: a history already cached sees an event another process appends later", async () => {
    const alias = `writers-${randomUUID()}`;
    const first = await writer("fs", alias);
    const second = await writer("fs", alias);
    const { sessionId } = await first.createSession({ title: "shared-cache" });
    await first.append(sessionId, "user/message", { n: "first" });
    expect((await second.history(sessionId)).map((e) => e.payload?.n)).toEqual(["first"]);
    await first.append(sessionId, "user/message", { n: "second" });
    expect((await second.history(sessionId)).map((e) => e.payload?.n)).toEqual(["first", "second"]);
  });

  test("fs: a row written below the cached tail is read once its writer finishes", async () => {
    const alias = `writers-${randomUUID()}`;
    const first = await writer("fs", alias);
    const second = await writer("fs", alias);
    const { sessionId } = await first.createSession({ title: "hole" });
    await first.append(sessionId, "user/message", { n: "first" });

    const secondAdapter = (second as unknown as {
      adapter: {
        writeRecord: (table: string, id: string, record: unknown) => Promise<void>;
      };
    }).adapter;
    const write = secondAdapter.writeRecord.bind(secondAdapter);
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => (entered = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    secondAdapter.writeRecord = async (table, id, record) => {
      if (id === `${sessionId}:1`) {
        entered();
        await gate;
      }
      return write(table, id, record);
    };
    try {
      const other = second.append(sessionId, "user/message", { n: "FROM-OTHER" });
      await started;
      const own = await first.append(sessionId, "user/message", { n: "mine" });
      expect(own.seq).toBe(2);
      expect((await first.history(sessionId)).map((e) => e.seq)).toEqual([0, 2]);
      release();
      await other;
    } finally {
      secondAdapter.writeRecord = write;
    }

    const history = await first.history(sessionId);
    expect(history.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(history.map((e) => e.payload?.n)).toEqual(["first", "FROM-OTHER", "mine"]);

    await first.append(sessionId, "user/message", { n: "next" });
    await first.append(sessionId, "user/message", { n: "next2" });
    expect((await first.history(sessionId)).map((e) => e.seq)).toEqual([0, 1, 2, 3, 4]);
    expect((await first.history(sessionId)).map((e) => e.payload?.n)).toEqual([
      "first",
      "FROM-OTHER",
      "mine",
      "next",
      "next2",
    ]);
  });

  test("fs: an event loaded while an own write is in flight is not hidden by the table size", async () => {
    const alias = `writers-${randomUUID()}`;
    const first = await writer("fs", alias);
    const second = await writer("fs", alias);
    const { sessionId } = await first.createSession({ title: "in-flight" });
    await first.append(sessionId, "user/message", { n: "first" });
    expect((await first.history(sessionId)).map((e) => e.seq)).toEqual([0]);

    const firstAdapter = (first as unknown as {
      adapter: {
        writeRecord: (table: string, id: string, record: unknown) => Promise<void>;
      };
    }).adapter;
    const write = firstAdapter.writeRecord.bind(firstAdapter);
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => (entered = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    firstAdapter.writeRecord = async (table, id, record) => {
      if (id === `${sessionId}:1`) {
        entered();
        await gate;
      }
      return write(table, id, record);
    };
    try {
      const own = first.append(sessionId, "user/message", { n: "mine" });
      await started;
      const other = await second.append(sessionId, "user/message", { n: "FROM-OTHER" });
      expect(other.seq).toBe(2);
      // A reader of the first process loads the second process's row 2 into
      // the first adapter's table without touching its history cache.
      await first.sessionData.open(sessionId);
      release();
      await own;
    } finally {
      firstAdapter.writeRecord = write;
    }

    expect((await first.history(sessionId)).map((e) => e.seq)).toEqual([0, 1, 2]);
    expect((await first.history(sessionId)).map((e) => e.payload?.n)).toEqual([
      "first",
      "mine",
      "FROM-OTHER",
    ]);
    expect((await second.history(sessionId)).map((e) => e.payload?.n)).toEqual([
      "first",
      "mine",
      "FROM-OTHER",
    ]);
  });

});
