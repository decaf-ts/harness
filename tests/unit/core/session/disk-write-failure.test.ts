import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { afterEach, describe, expect, it } from "vitest";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";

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
});
