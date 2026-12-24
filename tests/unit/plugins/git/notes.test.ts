import "reflect-metadata";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { GitBranchService } from "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitSettingsService";
import {
  git,
  gitService,
  initWorkspaces,
  resetService,
  seedRepo,
  type Workspaces,
} from "./git-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("git plugin review notes", () => {
  let workspaces: Workspaces;
  let repo: string;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
    resetService("harness-git-branch");
    repo = await seedRepo(join(workspaces.root, "repo"), {
      "old.txt": "some content\n",
    });
    await mkdir(join(repo, "sub"));
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it.each([".git/config", ".GIT/config", "inside/config"])(
    "does not answer %s to a subfolder workspace",
    async (path) => {
      await symlink(join(repo, ".git"), join(repo, "inside"));
      const workspaceId = await workspaces.create(join(repo, "sub"));
      await expect(
        gitService().file(workspaceId, path)
      ).rejects.toMatchObject({ code: 403 });
    }
  );

  it("restores both sides when a rename is unstaged", async () => {
    const workspaceId = await workspaces.create(repo);
    git(repo, "mv", "old.txt", "new.txt");
    await writeFile(join(repo, "other.txt"), "other\n");
    git(repo, "add", "other.txt");
    await gitService().unstage(workspaceId, "new.txt");
    expect(git(repo, "diff", "--cached", "--name-status")).toBe(
      "A\tother.txt\n"
    );
  });

  it("shows a staged rename as a rename, not as a new file", async () => {
    const workspaceId = await workspaces.create(repo);
    git(repo, "mv", "old.txt", "new.txt");
    const { diff } = await gitService().diff(workspaceId, "new.txt", true);
    expect(diff).toContain("rename from old.txt\nrename to new.txt");
  });

  it("says that the branch was kept when git refuses to delete it", async () => {
    const workspaceId = await workspaces.create(repo);
    const branches = Service.get<GitBranchService>("harness-git-branch");
    const added = await branches.addWorktree(workspaceId, "held", undefined);
    if (!added.ok) throw new Error(added.error.message);
    // A lock on the ref makes git refuse the deletion.
    await writeFile(join(repo, ".git/refs/heads/wt/held.lock"), "");
    expect(
      await branches.removeWorktree(workspaceId, added.path, {
        deleteBranch: true,
      })
    ).toEqual({ ok: true, warning: expect.stringContaining("wt/held"), keptBranch: "wt/held" });
    expect(git(repo, "branch", "--list", "wt/held")).toContain("wt/held");
  });
});
