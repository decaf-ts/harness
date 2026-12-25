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

});
