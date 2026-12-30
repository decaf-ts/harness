import "reflect-metadata";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
  type Workspaces,
} from "./git-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const FILES = ["a.txt", "sub/a.txt", "sub/sub/a.txt"];

async function seed(repo: string): Promise<void> {
  await mkdir(join(repo, "sub", "sub"), { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@example.com");
  for (const path of FILES) await writeFile(join(repo, path), `${path}\n`);
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "initial");
}

describe.each(["root", "subfolder", "linked worktree"])(
  "every path is relative to the checkout root, workspace = %s",
  (layout) => {
    let workspaces: Workspaces;
    let checkout: string;
    let workspaceId: string;

    const text = (path: string) => readFile(join(checkout, path), "utf8");
    const marksOfStatus = async () =>
      Object.fromEntries(
        (await gitService().status(workspaceId)).entries.map((entry) => [
          entry.path,
          entry.xy,
        ])
      );
    const dirty = async () => {
      for (const path of FILES) {
        await writeFile(join(checkout, path), `${path} EDIT\n`);
      }
    };

    beforeEach(async () => {
      workspaces = await initWorkspaces();
      resetService("harness-git-branch");
      const repo = join(workspaces.root, "repo");
      await seed(repo);
      checkout = repo;
      if (layout === "linked worktree") {
        checkout = join(workspaces.root, "linked");
        git(repo, "worktree", "add", "-q", "-b", "side", checkout);
      }
      workspaceId = await workspaces.create(
        layout === "subfolder" ? join(repo, "sub") : checkout
      );
      await dirty();
    });

    afterEach(async () => {
      await workspaces.dispose();
    });

    it("reads the file that status names", async () => {
      const git_ = gitService();
      const status = await git_.status(workspaceId);
      expect(status.entries.map((entry) => entry.path).sort()).toEqual(FILES);
      for (const entry of status.entries) {
        expect(entry.unstaged).toEqual({ additions: 1, deletions: 1 });
      }
      const diff = (await git_.diff(workspaceId, "sub/a.txt", false)).diff;
      expect(diff).toContain("+sub/a.txt EDIT");
      expect(diff).not.toContain("sub/sub/a.txt");
      expect((await git_.show(workspaceId, "HEAD", "sub/a.txt")).content).toBe(
        "sub/a.txt\n"
      );
      expect((await git_.file(workspaceId, "sub/a.txt")).content).toBe(
        "sub/a.txt EDIT\n"
      );
    });

    it("stages, unstages and discards only the named file", async () => {
      const git_ = gitService();
      await git_.stage(workspaceId, "sub/a.txt");
      expect(await marksOfStatus()).toEqual({
        "a.txt": " M",
        "sub/a.txt": "M ",
        "sub/sub/a.txt": " M",
      });
      await git_.unstage(workspaceId, "sub/a.txt");
      expect((await marksOfStatus())["sub/a.txt"]).toBe(" M");
      await git_.discard(workspaceId, "sub/a.txt");
      expect(await text("sub/a.txt")).toBe("sub/a.txt\n");
      expect(await text("sub/sub/a.txt")).toBe("sub/sub/a.txt EDIT\n");
      expect(await text("a.txt")).toBe("a.txt EDIT\n");
      await git_.discard(workspaceId, "a.txt");
      expect(await text("a.txt")).toBe("a.txt\n");
      expect(await text("sub/sub/a.txt")).toBe("sub/sub/a.txt EDIT\n");
    });

    it("commits, reverts and cherry-picks in the selected checkout", async () => {
      const git_ = gitService();
      await git_.stage(workspaceId, undefined);
      await git_.commit(workspaceId, "edit");
      const edit = git(checkout, "rev-parse", "HEAD").trim();
      expect((await git_.commitDiff(workspaceId, edit)).diff).toContain(
        "+a.txt EDIT"
      );
      await git_.revert(workspaceId, edit);
      for (const path of FILES) expect(await text(path)).toBe(`${path}\n`);
      await git_.cherryPick(workspaceId, edit);
      for (const path of FILES) expect(await text(path)).toBe(`${path} EDIT\n`);
    });

    it("switches, creates branches and manages worktrees", async () => {
      const branches = Service.get<GitBranchService>("harness-git-branch");
      const before = git(checkout, "branch", "--show-current").trim();
      for (const path of FILES) git(checkout, "checkout", "--", path);
      expect(await branches.createBranch(workspaceId, "topic")).toEqual({
        ok: true,
        branch: "topic",
      });
      expect(await branches.switchBranch(workspaceId, before)).toEqual({
        ok: true,
        branch: before,
      });
      const added = await branches.addWorktree(workspaceId, "extra", undefined);
      if (!added.ok) throw new Error(added.error.message);
      expect(existsSync(join(added.path, "sub", "a.txt"))).toBe(true);
      // the .gitignore line of the managed folder is not a change of the worktree
      expect(
        await branches.removeWorktree(workspaceId, added.path)
      ).toEqual({ ok: true });
      expect(existsSync(added.path)).toBe(false);
    });

    if (layout === "subfolder") {
      it("keeps marks, lines and blame relative to the workspace", async () => {
        const git_ = gitService();
        const marks = await git_.marks(workspaceId);
        expect(marks.entries.map((entry) => entry.path).sort()).toEqual([
          "a.txt",
          "sub/a.txt",
        ]);
        expect((await git_.lines(workspaceId, "a.txt")).lines).toEqual([
          { line: 1, kind: "changed" },
        ]);
        git(checkout, "checkout", "--", "sub/a.txt");
        expect((await git_.blame(workspaceId, "a.txt", 1))?.summary).toBe(
          "initial"
        );
      });
    }
  }
);
