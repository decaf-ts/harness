import "reflect-metadata";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { describe, expect, it } from "vitest";
import type { GitBranchService } from "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitSettingsService";
import {
  gitService,
  initWorkspaces,
  resetService,
  seedRepo,
} from "./git-support";

describe("the task mark of a worktree", () => {
  it("a folder of a task has the id of its task, and the others none", async () => {
    const workspaces = await initWorkspaces();
    try {
      resetService("harness-git-branch");
      const repo = await seedRepo(join(workspaces.root, "repo"));
      const workspaceId = await workspaces.create(repo);
      const branches = Service.get<GitBranchService>("harness-git-branch");
      const taskFolder = await branches.addWorktree(
        workspaceId,
        "task-folder",
        undefined
      );
      if (!taskFolder.ok) throw taskFolder.error;
      const otherFolder = await branches.addWorktree(
        workspaceId,
        "other-folder",
        undefined
      );
      if (!otherFolder.ok) throw otherFolder.error;
      const canonical = await realpath(taskFolder.path);
      await workspaces.registry.create({
        path: canonical,
        title: "Task folder",
        taskId: "task-1",
      });
      const listed = await gitService().worktrees(workspaceId);
      expect(listed.worktrees.length).toBe(3);
      const taskRow = listed.worktrees.find(
        (entry) => entry.path === canonical
      );
      expect(taskRow?.taskId).toBe("task-1");
      expect(
        listed.worktrees
          .filter((entry) => entry.path !== canonical)
          .every((entry) => entry.taskId === undefined)
      ).toBe(true);
    } finally {
      await workspaces.dispose();
    }
  });
});
