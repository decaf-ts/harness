import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/board/BoardColumnService";
import type { BoardColumnService } from "../../../../src/backend/core/board/BoardColumnService";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { describe, expect, it } from "vitest";

const SERVICE_KEYS = ["harness-board-columns", "BoardColumnRowService"];

function resetSingletons(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (
    Repository as unknown as { _cache?: Record<string, unknown> }
  )._cache;
  for (const key of Object.keys(repositories ?? {})) {
    delete repositories?.[key];
  }
}

interface ColumnsUnit {
  columns: BoardColumnService;
  dispose(): Promise<void>;
}

async function bootColumns(root: string, alias: string): Promise<ColumnsUnit> {
  resetSingletons();
  const adapter = new HarnessFilesystemAdapter(
    { user: "harness", rootDir: root, watch: false },
    alias
  );
  await adapter.initialize();
  Adapter.setCurrent(alias);
  const columns = Service.get<BoardColumnService>("harness-board-columns");
  return {
    columns,
    async dispose(): Promise<void> {
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetSingletons();
    },
  };
}

describe("board columns over a file adapter (integration)", () => {
  it("columns come back after the server opens again", async () => {
    const root = await mkdtemp(join(tmpdir(), "harness-board-columns-files-"));
    const alias = `board-columns-files-${randomUUID()}`;
    let first: ColumnsUnit | undefined;
    let second: ColumnsUnit | undefined;
    try {
      first = await bootColumns(root, alias);
      const own = await first.columns.create({
        title: "QA",
        status: "in_review",
      });
      await first.columns.change(own.id, { hidden: true });
      const visible = (await first.columns.list({})).map((column) => column.id);
      await first.columns.order({
        ids: ["done", ...visible.filter((id) => id !== "done")],
      });
      const before = await first.columns.all({});
      expect(before.find((column) => column.id === own.id)).toMatchObject({
        title: "QA",
        hidden: true,
        status: "in_review",
        revision: 2,
      });
      await first.dispose();
      first = undefined;

      second = await bootColumns(root, alias);
      const after = await second.columns.all({});
      expect(after).toEqual(before);
      expect(after.find((column) => column.id === own.id)).toMatchObject({
        title: "QA",
        hidden: true,
        status: "in_review",
        revision: 2,
      });
      expect(after.find((column) => column.id === "done")?.order).toBe(10);
      expect((await second.columns.list({})).map((column) => column.id)).not.toContain(
        own.id
      );
    } finally {
      await first?.dispose();
      await second?.dispose();
      await rm(root, { recursive: true, force: true });
    }
  });
});
