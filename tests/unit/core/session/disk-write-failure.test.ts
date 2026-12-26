import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository } from "@decaf-ts/core";
import { afterEach, describe, expect, it } from "vitest";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { Session } from "../../../../src/shared/session/models";

describe("failed filesystem writes", () => {
  const roots: string[] = [];
  const aliases: string[] = [];

  afterEach(() => {
    for (const alias of aliases.splice(0)) Adapter.unregister(alias);
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it("does not keep an event in memory when its disk write fails", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-disk-failure-"));
    roots.push(root);
    const alias = `disk-failure-${randomUUID()}`;
    aliases.push(alias);
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias, watch: false });
    const { sessionId } = await sessions.createSession({ title: "disk", model: "mock" });

    const adapter = (sessions as unknown as {
      adapter: HarnessFilesystemAdapter;
    }).adapter;
    const writeRecord = adapter.writeRecord.bind(adapter);
    let fail = true;
    adapter.writeRecord = async (...args) => {
      if (fail) {
        fail = false;
        throw Object.assign(new Error("ENOSPC: no space left on device"), {
          code: "ENOSPC",
        });
      }
      return writeRecord(...args);
    };
    try {
      await expect(
        sessions.append(sessionId, "user/message", { n: "failed" })
      ).rejects.toThrow();
    } finally {
      adapter.writeRecord = writeRecord;
    }

    expect(await sessions.history(sessionId)).toEqual([]);
    const retry = await sessions.append(sessionId, "user/message", { n: "kept" });
    expect(retry.seq).toBe(0);
    expect((await sessions.history(sessionId)).map((event) => event.payload?.n)).toEqual([
      "kept",
    ]);

    const reopened = new SessionLogService();
    await reopened.initialize({ adapter: "fs", root, alias, watch: false });
    expect((await reopened.history(sessionId)).map((event) => event.payload?.n)).toEqual([
      "kept",
    ]);
  });

  it("keeps the first row when two creates race for the same id", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-create-race-"));
    roots.push(root);
    const alias = `create-race-${randomUUID()}`;
    aliases.push(alias);
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias, watch: false });
    const sessionId = `same-${randomUUID()}`;
    const results = await Promise.allSettled([
      sessions.createSession({ sessionId, title: "one", model: "mock" }),
      sessions.createSession({ sessionId, title: "two", model: "mock" }),
    ]);
    const won = results.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<SessionLogService["createSession"]>>> =>
        result.status === "fulfilled"
    );
    expect(won).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const winner = won[0].value;
    expect((await sessions.getSession(sessionId)).title).toBe(winner.title);
    expect((await sessions.listSessions()).filter((row) => row.sessionId === sessionId)).toHaveLength(1);
    await expect(
      sessions.createSession({ sessionId, title: "third", model: "mock" })
    ).rejects.toThrow();
    expect((await sessions.getSession(sessionId)).title).toBe(winner.title);

    const reopened = new SessionLogService();
    await reopened.initialize({ adapter: "fs", root, alias, watch: false });
    expect((await reopened.getSession(sessionId)).title).toBe(winner.title);
  });

  it("keeps an existing row when a create is refused", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-create-existing-"));
    roots.push(root);
    const alias = `create-existing-${randomUUID()}`;
    aliases.push(alias);
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias, watch: false });
    const sessionId = `existing-${randomUUID()}`;
    await sessions.createSession({ sessionId, title: "one", model: "mock" });
    await expect(
      sessions.createSession({ sessionId, title: "two", model: "mock" })
    ).rejects.toThrow();

    expect((await sessions.getSession(sessionId)).title).toBe("one");
    await expect(
      sessions.createSession({ sessionId, title: "third", model: "mock" })
    ).rejects.toThrow();
    expect((await sessions.getSession(sessionId)).title).toBe("one");
  });

  it("drops a cached failed event so the retry replaces it in history and fork", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-failed-cache-"));
    roots.push(root);
    const alias = `failed-cache-${randomUUID()}`;
    aliases.push(alias);
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias, watch: false });
    const { sessionId } = await sessions.createSession({ title: "cached-failure", model: "mock" });
    await sessions.append(sessionId, "user/message", { n: "a" });
    expect((await sessions.history(sessionId)).map((event) => event.payload?.n)).toEqual(["a"]);

    const adapter = (sessions as unknown as {
      adapter: HarnessFilesystemAdapter;
    }).adapter;
    const writeRecord = adapter.writeRecord.bind(adapter);
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => (entered = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    let failed = false;
    adapter.writeRecord = async (table, id, record) => {
      if (!failed && id === `${sessionId}:1`) {
        failed = true;
        entered();
        await gate;
        throw Object.assign(new Error("ENOSPC: no space left on device"), {
          code: "ENOSPC",
        });
      }
      return writeRecord(table, id, record);
    };
    try {
      const append = sessions.append(sessionId, "user/message", { n: "FAILED" });
      await started;
      expect((await sessions.history(sessionId)).map((event) => event.payload?.n)).toEqual([
        "a",
        "FAILED",
      ]);
      release();
      await expect(append).rejects.toThrow();
    } finally {
      adapter.writeRecord = writeRecord;
    }

    const retry = await sessions.append(sessionId, "user/message", { n: "RETRY" });
    expect(retry.seq).toBe(1);
    await sessions.append(sessionId, "user/message", { n: "c" });
    expect((await sessions.history(sessionId)).map((event) => event.payload?.n)).toEqual([
      "a",
      "RETRY",
      "c",
    ]);
    const forked = await sessions.forkSession({
      sourceSessionId: sessionId,
      boundarySeq: 1,
    });
    expect(
      (await sessions.history(forked.childSessionId))
        .slice(0, 2)
        .map((event) => event.payload?.n)
    ).toEqual(["a", "RETRY"]);
  });

  it("keeps the previous row in memory when an update disk write fails", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-update-failure-"));
    roots.push(root);
    const alias = `update-failure-${randomUUID()}`;
    aliases.push(alias);
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias, watch: false });
    const { sessionId } = await sessions.createSession({ title: "old", model: "mock" });
    const adapter = (sessions as unknown as {
      adapter: HarnessFilesystemAdapter;
    }).adapter;
    const writeRecord = adapter.writeRecord.bind(adapter);
    let fail = true;
    adapter.writeRecord = async (...args) => {
      if (fail) {
        fail = false;
        throw Object.assign(new Error("ENOSPC: no space left on device"), {
          code: "ENOSPC",
        });
      }
      return writeRecord(...args);
    };
    try {
      await expect(sessions.updateSession(sessionId, { title: "new" })).rejects.toThrow();
    } finally {
      adapter.writeRecord = writeRecord;
    }

    expect((await sessions.listSessions()).find((row) => row.sessionId === sessionId)?.title).toBe(
      "old"
    );
    const reopened = new SessionLogService();
    await reopened.initialize({ adapter: "fs", root, alias, watch: false });
    expect((await reopened.getSession(sessionId)).title).toBe("old");
  });

  it("keeps the row in memory when removing its file fails", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-delete-failure-"));
    roots.push(root);
    const alias = `delete-failure-${randomUUID()}`;
    aliases.push(alias);
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias, watch: false });
    const { sessionId } = await sessions.createSession({ title: "keep", model: "mock" });
    const adapter = (sessions as unknown as {
      adapter: HarnessFilesystemAdapter & {
        removeRecord: (...args: any[]) => Promise<void>;
      };
    }).adapter;
    const removeRecord = adapter.removeRecord.bind(adapter);
    let fail = true;
    adapter.removeRecord = async (...args) => {
      if (fail) {
        fail = false;
        throw Object.assign(new Error("EACCES: remove refused"), { code: "EACCES" });
      }
      return removeRecord(...args);
    };
    try {
      await expect(Repository.forModel(Session, alias).delete(sessionId)).rejects.toThrow();
    } finally {
      adapter.removeRecord = removeRecord;
    }

    expect((await sessions.listSessions()).find((row) => row.sessionId === sessionId)?.title).toBe(
      "keep"
    );
    const reopened = new SessionLogService();
    await reopened.initialize({ adapter: "fs", root, alias, watch: false });
    expect((await reopened.getSession(sessionId)).title).toBe("keep");
  });
});
