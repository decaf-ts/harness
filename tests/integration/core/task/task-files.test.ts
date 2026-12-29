import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Service } from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import "../../../../src/backend/core/task/TaskService";
import type { TaskService } from "../../../../src/backend/core/task/TaskService";
import { resetTaskSingletons } from "./support";
import { describe, expect, it } from "vitest";

async function openStore(rootDir: string, alias: string) {
  const adapter = new HarnessFilesystemAdapter(
    { user: "harness", rootDir, watch: false },
    alias
  );
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetTaskSingletons();
  return {
    adapter,
    tasks: Service.get<TaskService>("harness-tasks"),
    async close(): Promise<void> {
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetTaskSingletons();
    },
  };
}

describe("TaskService store on the filesystem adapter (integration)", () => {
  it("reads waiting, worktree, acceptance and the question equal after reopening the adapter", async () => {
    const rootDir = mkdtempSync(join(tmpdir(), "harness-task-files-"));
    try {
      const first = await openStore(rootDir, "task-files-first");
      const created = await first.tasks.create({
        title: "Durable task",
        kind: "code",
        acceptance: ["first criterion", "second criterion"],
      });
      const waiting = {
        on: "person" as const,
        who: "person",
        why: "Waiting for the person",
        messageId: "q-1",
      };
      const worktree = {
        path: join(rootDir, "worktree"),
        branch: "wt/task-durable",
        base: "main",
        baseCommit: "abc123",
        workspaceId: "workspace-1",
      };
      await first.tasks.settle(created.id, { waiting, worktree });
      const question = {
        to: "person",
        options: [
          { label: "yes", consequence: "go on", estimate: "1m" },
          { label: "no" },
        ],
        recommendation: "yes",
      };
      await first.tasks.say({
        id: "q-1",
        taskId: created.id,
        kind: "question",
        author: "agent-a",
        text: "Which one?",
        question,
      });
      await first.close();

      const second = await openStore(rootDir, "task-files-first");
      try {
        const view = await second.tasks.get(created.id);
        expect(view.acceptance).toEqual([
          "first criterion",
          "second criterion",
        ]);
        expect(view.waiting).toEqual(waiting);
        expect(view.worktree).toEqual(worktree);
        expect(view.kind).toBe("code");

        const thread = await second.tasks.wholeThread(created.id);
        expect(thread).toHaveLength(1);
        expect(thread[0]).toMatchObject({
          id: "q-1",
          taskId: created.id,
          kind: "question",
          author: "agent-a",
          text: "Which one?",
          question,
        });
      } finally {
        await second.close();
      }
    } finally {
      await rm(rootDir, { recursive: true, force: true });
    }
  });
});
