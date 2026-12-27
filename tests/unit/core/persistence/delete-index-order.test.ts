/**
 * @module harness/tests/unit/core/persistence/delete-index-order
 * @summary The filesystem adapter drops a record's index entry before its record file, so a
 * delete that stops between the two files leaves a row the next delete finishes, never an index
 * entry naming a record that is gone; concurrent deletes of one table keep every remaining index
 * entry.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository, type Repo } from "@decaf-ts/core";
import { afterEach, describe, expect, it } from "vitest";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { SessionEvent } from "../../../../src/shared/session/models";

describe("filesystem adapter delete order", () => {
  const roots: string[] = [];
  const aliases: string[] = [];

  afterEach(() => {
    for (const alias of aliases.splice(0)) Adapter.unregister(alias);
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  async function setup(): Promise<{
    root: string;
    alias: string;
    adapter: HarnessFilesystemAdapter;
    repo: Repo<SessionEvent>;
  }> {
    const root = mkdtempSync(join(tmpdir(), "harness-delete-index-"));
    roots.push(root);
    const alias = `delete-index-${randomUUID()}`;
    aliases.push(alias);
    const adapter = new HarnessFilesystemAdapter({ user: "harness", rootDir: root, watch: false }, alias);
    await adapter.initialize();
    return { root, alias, adapter, repo: Repository.forModel<SessionEvent, Repo<SessionEvent>>(SessionEvent, alias) };
  }

  const event = (id: string): SessionEvent =>
    new SessionEvent({
      id,
      sessionId: "child",
      seq: Number(id.split(":")[1]),
      type: "user/message",
      payload: {},
      ts: Date.now(),
    });

  it("keeps the record for the next delete when the index drop fails", async () => {
    const { root, alias, adapter, repo } = await setup();
    const id = "child:0";
    await repo.create(event(id));

    const indexer = adapter as unknown as {
      removeIndexesForRecord: (...args: any[]) => Promise<void>;
    };
    const original = indexer.removeIndexesForRecord.bind(adapter);
    let fail = true;
    indexer.removeIndexesForRecord = async (...args: any[]) => {
      if (fail) {
        fail = false;
        throw Object.assign(new Error("EACCES: index write refused"), { code: "EACCES" });
      }
      return original(...args);
    };
    try {
      await expect(repo.delete(id)).rejects.toThrow("index write refused");
    } finally {
      indexer.removeIndexesForRecord = original;
    }

    const recordFile = join(root, alias, "harness_session_events", `${encodeURIComponent(id)}.json`);
    expect(existsSync(recordFile)).toBe(true);
    expect((await repo.read(id)).id).toBe(id);

    await repo.delete(id);
    expect(existsSync(recordFile)).toBe(false);
    const indexFile = join(root, alias, "harness_session_events", "indexes", "harness_session_events_id.json");
    expect(readFileSync(indexFile, "utf8")).not.toContain(id);
  });

  it("removes every id of a table deleted at the same time from its index", async () => {
    const { root, alias, repo } = await setup();
    const ids = Array.from({ length: 61 }, (_, index) => `child:${index}`);
    for (const id of ids) await repo.create(event(id));

    await Promise.all(ids.map((id) => repo.delete(id)));

    const indexFile = join(root, alias, "harness_session_events", "indexes", "harness_session_events_id.json");
    const index = readFileSync(indexFile, "utf8");
    for (const id of ids) expect(index).not.toContain(id);
  });
});
