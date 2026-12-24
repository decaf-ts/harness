import "reflect-metadata";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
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

describe("removing a managed worktree loses only what the caller accepted", () => {
  let workspaces: Workspaces;
  let repo: string;
  let workspaceId: string;
  let branches: GitBranchService;

  async function worktree(name: string): Promise<string> {
    const added = await branches.addWorktree(workspaceId, name, undefined);
    if (!added.ok) throw new Error(added.error.message);
    return added.path;
  }

  const branchExists = (name: string) =>
    git(repo, "branch", "--list", name).trim() !== "";

  beforeEach(async () => {
    workspaces = await initWorkspaces();
    resetService("harness-git-branch");
    repo = await seedRepo(join(workspaces.root, "repo"));
    workspaceId = await workspaces.create(repo);
    branches = Service.get<GitBranchService>("harness-git-branch");
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("sees untracked files although the repository hides them", async () => {
    const path = await worktree("hidden");
    git(repo, "config", "status.showUntrackedFiles", "no");
    await writeFile(join(path, "new.txt"), "new\n");
    expect(await branches.removeWorktree(workspaceId, path)).toMatchObject({
      ok: false,
      error: { code: "worktree-dirty" },
    });
    expect(existsSync(join(path, "new.txt"))).toBe(true);
    const view = await gitService().branches(workspaceId, { worktree: path });
    expect(view?.untrackedFiles).toBe(1);
  });

  it("keeps a branch with commits of its own until the loss is confirmed", async () => {
    const path = await worktree("work");
    await writeFile(join(path, "work.txt"), "work\n");
    git(path, "add", "work.txt");
    git(path, "commit", "-q", "-m", "only here");
    expect(
      await branches.removeWorktree(workspaceId, path, { deleteBranch: true })
    ).toMatchObject({ ok: false, error: { code: "worktree-dirty" } });
    expect(existsSync(path)).toBe(true);
    expect(branchExists("wt/work")).toBe(true);
    expect(
      await branches.removeWorktree(workspaceId, path, {
        deleteBranch: true,
        acceptLosses: ["own-commits"],
      })
    ).toEqual({ ok: true });
    expect(branchExists("wt/work")).toBe(false);
  });

  it("deletes a branch whose commits another branch holds", async () => {
    const path = await worktree("merged");
    await writeFile(join(path, "work.txt"), "work\n");
    git(path, "add", "work.txt");
    git(path, "commit", "-q", "-m", "kept elsewhere");
    git(repo, "branch", "keep", "wt/merged");
    expect(
      await branches.removeWorktree(workspaceId, path, { deleteBranch: true })
    ).toEqual({ ok: true });
    expect(branchExists("wt/merged")).toBe(false);
    expect(branchExists("keep")).toBe(true);
  });

  it.each([
    ["without", false],
    ["with", true],
  ])("keeps the commits of a detached HEAD %s deleteBranch", async (_, deleteBranch) => {
    const path = await worktree("detached");
    git(path, "checkout", "-q", "--detach");
    await writeFile(join(path, "work.txt"), "work\n");
    git(path, "add", "work.txt");
    git(path, "commit", "-q", "-m", "only on HEAD");
    expect(
      await branches.removeWorktree(workspaceId, path, { deleteBranch })
    ).toMatchObject({ ok: false, error: { code: "worktree-dirty" } });
    expect(existsSync(path)).toBe(true);
  });

  it.each([
    ["a tag", ["tag", "keep"]],
    ["a remote-tracking ref", ["update-ref", "refs/remotes/origin/keep"]],
  ])("removes a detached HEAD whose commits %s holds", async (_, ref) => {
    const path = await worktree("held");
    git(path, "checkout", "-q", "--detach");
    await writeFile(join(path, "work.txt"), "work\n");
    git(path, "add", "work.txt");
    git(path, "commit", "-q", "-m", "held");
    git(path, ...ref, git(path, "rev-parse", "HEAD").trim());
    expect(await branches.removeWorktree(workspaceId, path)).toEqual({
      ok: true,
    });
  });

  it.each([
    ["uncommitted-files", false, true],
    ["own-commits", true, false],
    ["uncommitted-files,own-commits", true, true],
  ])("says that %s would be lost", async (losses, commit, dirty) => {
    const path = await worktree("loss");
    if (commit) {
      await writeFile(join(path, "work.txt"), "work\n");
      git(path, "add", "work.txt");
      git(path, "commit", "-q", "-m", "only here");
    }
    if (dirty) await writeFile(join(path, "new.txt"), "new\n");
    expect(
      await branches.removeWorktree(workspaceId, path, { deleteBranch: true })
    ).toMatchObject({
      ok: false,
      error: { code: "worktree-dirty", losses: losses.split(",") },
    });
  });

  async function commitIn(path: string): Promise<void> {
    await writeFile(join(path, "work.txt"), "work\n");
    git(path, "add", "work.txt");
    git(path, "commit", "-q", "-m", "only here");
  }

  it("refuses the branch loss that the accepted losses do not name", async () => {
    const path = await worktree("unshown");
    await commitIn(path);
    await writeFile(join(path, "new.txt"), "new\n");
    expect(
      await branches.removeWorktree(workspaceId, path, {
        deleteBranch: true,
        acceptLosses: ["uncommitted-files"],
      })
    ).toMatchObject({
      ok: false,
      error: { code: "worktree-dirty", losses: ["uncommitted-files", "own-commits"] },
    });
    expect(existsSync(join(path, "new.txt"))).toBe(true);
    expect(branchExists("wt/unshown")).toBe(true);
  });

  it("refuses a loss that appeared after the question", async () => {
    const path = await worktree("late");
    await commitIn(path);
    // The question showed the commit only; a file appears before the answer.
    await writeFile(join(path, "new.txt"), "new\n");
    expect(
      await branches.removeWorktree(workspaceId, path, {
        deleteBranch: true,
        acceptLosses: ["own-commits"],
      })
    ).toMatchObject({ ok: false, error: { code: "worktree-dirty" } });
    expect(existsSync(join(path, "new.txt"))).toBe(true);
  });

  it("takes a bare force of an old client as accepting nothing", async () => {
    const path = await worktree("bare");
    await writeFile(join(path, "new.txt"), "new\n");
    expect(
      await branches.removeWorktree(workspaceId, path, { force: true } as never)
    ).toMatchObject({ ok: false, error: { code: "worktree-dirty" } });
    expect(existsSync(join(path, "new.txt"))).toBe(true);
  });
});
