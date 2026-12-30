import "reflect-metadata";
import { existsSync, rmSync } from "node:fs";
import {
  mkdir,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  initWorkspaces,
  git,
  resetService,
  seedRepo,
  type Workspaces,
} from "../../../unit/plugins/git/git-support";
import type { GitBranchService } from "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitSettingsService";
import "../../../../plugins/git/src/backend/services/GitTaskDeliveryService";
import { GitTaskDeliveryService } from "../../../../plugins/git/src/backend/services/GitTaskDeliveryService";
import type { GitRunOptions, GitRunner } from "../../../../plugins/git/src/backend/git-runner";
import { commandEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import type { TaskWorktree } from "../../../../plugins/git/src/shared/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("GitTaskDeliveryService over a real temporary repository", () => {
  let workspaces: Workspaces;
  let delivery: GitTaskDeliveryService;

  beforeEach(async () => {
    resetService("harness-git-task-delivery");
    workspaces = await initWorkspaces();
    delivery = Service.get<GitTaskDeliveryService>(
      "harness-git-task-delivery"
    );
    delivery.configureEnvironment(commandEnvironment);
    delivery.renewRunner();
  });

  afterEach(async () => {
    delivery.dispose();
    resetService("harness-git-task-delivery");
    await workspaces.dispose();
  });

  async function repo(
    files: Record<string, string> = { "README.md": "hello\n" }
  ): Promise<{ dir: string; workspaceId: string }> {
    const dir = join(workspaces.root, `repo-${Math.random().toString(36).slice(2, 10)}`);
    await seedRepo(dir, files);
    const workspaceId = await workspaces.create(dir);
    return { dir, workspaceId };
  }

  async function writeAndCommit(
    folder: string,
    files: Record<string, string | null>,
    message = "change"
  ): Promise<string> {
    for (const [path, content] of Object.entries(files)) {
      const target = join(folder, path);
      if (content === null) {
        git(folder, "rm", "-q", path);
        continue;
      }
      await mkdir(join(target, ".."), { recursive: true });
      await writeFile(target, content, "utf8");
      git(folder, "add", "-A", path);
    }
    git(folder, "commit", "-q", "-m", message);
    return git(folder, "rev-parse", "HEAD").trim();
  }

  async function openTask(
    workspaceId: string,
    taskId: string,
    from?: string
  ): Promise<TaskWorktree> {
    return delivery.open({ taskId, workspaceId, ...(from ? { from } : {}) });
  }

  it("opens a folder from a branch, and finds it again", async () => {
    const { dir, workspaceId } = await repo();
    const taskId = "11111111-aaaa-bbbb-cccc-000000000001";
    const first = await openTask(workspaceId, taskId);
    expect(existsSync(first.path)).toBe(true);
    expect(first.branch).toBe("wt/task-11111111");
    expect(first.base).toBe("main");
    expect(first.baseCommit).toBe(git(dir, "rev-parse", "main").trim());
    expect(git(first.path, "symbolic-ref", "--short", "HEAD").trim()).toBe(
      "wt/task-11111111"
    );
    expect((await workspaces.registry.list()).map((w) => w.workspaceId)).not.toContain(
      first.workspaceId
    );
    expect(
      (await workspaces.registry.get(first.workspaceId))?.taskId
    ).toBe(taskId);
    const again = await openTask(workspaceId, taskId);
    expect(again.path).toBe(first.path);
    expect(again.workspaceId).toBe(first.workspaceId);
    expect(again.branch).toBe(first.branch);
  });

  it("a task whose id begins like another one gets a folder of its own, and the first folder is not touched", async () => {
    const { dir, workspaceId } = await repo();
    const firstId = "abcdefgh-0000-0000-0000-000000000001";
    const secondId = "abcdefgh-0000-0000-0000-000000000002";
    const first = await openTask(workspaceId, firstId);
    const before = git(first.path, "rev-parse", "HEAD").trim();
    const second = await openTask(workspaceId, secondId);
    expect(second.path).not.toBe(first.path);
    expect(second.branch).toBe(`wt/task-${secondId}`);
    expect(git(first.path, "rev-parse", "HEAD").trim()).toBe(before);
    expect(
      (await workspaces.registry.get(first.workspaceId))?.taskId
    ).toBe(firstId);
    expect(
      (await workspaces.registry.get(second.workspaceId))?.taskId
    ).toBe(secondId);
    const listed = git(dir, "worktree", "list", "--porcelain");
    expect(listed).toContain(first.path);
    expect(listed).toContain(second.path);
  });

  it("a snapshot has new files, leaves the index of the person as it was, and ignores what git ignores", async () => {
    const { dir, workspaceId } = await repo({
      "README.md": "hello\n",
      ".gitignore": "ignored.txt\n",
    });
    const worktree = await openTask(workspaceId, "snap-task-1");
    await writeFile(join(worktree.path, "new.txt"), "new\n", "utf8");
    await writeFile(join(worktree.path, "ignored.txt"), "no\n", "utf8");
    await writeFile(join(dir, "person-staged.txt"), "p\n", "utf8");
    git(dir, "add", "person-staged.txt");
    const stagedBefore = git(dir, "ls-files", "--stage");
    const tree = await delivery.snapshot(worktree.path);
    const names = git(
      worktree.path,
      "diff",
      "--name-only",
      worktree.baseCommit,
      tree
    )
      .split("\n")
      .filter(Boolean);
    expect(names).toContain("new.txt");
    expect(names).not.toContain("ignored.txt");
    expect(git(dir, "ls-files", "--stage")).toBe(stagedBefore);
    expect(git(dir, "diff", "--cached", "--name-only").trim()).toBe(
      "person-staged.txt"
    );
  });

  it("the change of a folder with nothing new is empty", async () => {
    const { workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "empty-task-1");
    const change = await delivery.changes(
      worktree.path,
      worktree.baseCommit
    );
    expect(change.empty).toBe(true);
    expect(change.patch).toBe("");
    expect(change.files).toEqual([]);
    expect(change.bytes).toBe(0);
  });

  it("merges with a merge commit", async () => {
    const { dir, workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "merge-task-1");
    await writeAndCommit(worktree.path, { "a.txt": "a\n" }, "add a");
    const result = await delivery.merge({
      path: dir,
      into: "main",
      branch: worktree.branch,
      message: "Merge task: A",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.commit).toBe(git(dir, "rev-parse", "HEAD").trim());
    const parents = git(dir, "rev-list", "--parents", "-n", "1", result.commit)
      .trim()
      .split(" ");
    expect(parents).toHaveLength(3);
    expect(
      git(dir, "diff", "--name-only", `${result.commit}^1`, result.commit)
    ).toContain("a.txt");
  });

  async function divergedRepo(): Promise<{
    dir: string;
    workspaceId: string;
    worktree: TaskWorktree;
  }> {
    const { dir, workspaceId } = await repo({ "a.txt": "base\n" });
    const worktree = await openTask(workspaceId, "conflict-task-1");
    await writeAndCommit(worktree.path, { "a.txt": "task\n" }, "task side");
    await writeFile(join(dir, "a.txt"), "main\n", "utf8");
    git(dir, "add", "a.txt");
    git(dir, "commit", "-q", "-m", "main side");
    return { dir, workspaceId, worktree };
  }

  it("a conflict leaves both sides as they were and names the files", async () => {
    const { dir, worktree } = await divergedRepo();
    const mainBefore = git(dir, "rev-parse", "main").trim();
    const branchBefore = git(worktree.path, "rev-parse", worktree.branch).trim();
    const result = await delivery.merge({
      path: dir,
      into: "main",
      branch: worktree.branch,
      message: "Merge task: C",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("conflict");
    expect(result.files).toEqual(["a.txt"]);
    expect(git(dir, "rev-parse", "main").trim()).toBe(mainBefore);
    expect(git(worktree.path, "rev-parse", worktree.branch).trim()).toBe(
      branchBefore
    );
    expect(
      git(dir, "status", "--porcelain")
        .split("\n")
        .filter((line) => /^(UU|AA|DD|AU|UD|UA|DU)/.test(line))
    ).toEqual([]);
  });

  it("with leaveConflict the marks stay and the next commit ends the merge", async () => {
    const { dir, worktree } = await divergedRepo();
    const result = await delivery.merge({
      path: worktree.path,
      into: worktree.branch,
      branch: "main",
      message: "Bring main",
      leaveConflict: true,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("conflict");
    expect(result.files).toEqual(["a.txt"]);
    const marked = await readFile(join(worktree.path, "a.txt"), "utf8");
    expect(marked).toContain("<<<<<<< ");
    await writeFile(join(worktree.path, "a.txt"), "resolved\n", "utf8");
    const committed = await delivery.commitAll(worktree, "Solve the conflict");
    expect(committed.committed).toBe(true);
    const parents = git(
      worktree.path,
      "rev-list",
      "--parents",
      "-n",
      "1",
      "HEAD"
    )
      .trim()
      .split(" ");
    expect(parents).toHaveLength(3);
    const merged = await delivery.merge({
      path: dir,
      into: "main",
      branch: worktree.branch,
      message: "Merge task: resolved",
    });
    expect(merged.ok).toBe(true);
  });

  it("refuses over changes of the person in the same files, and passes over others", async () => {
    {
      const { dir, workspaceId } = await repo({ "a.txt": "base\n" });
      const worktree = await openTask(workspaceId, "dirty-task-1");
      await writeAndCommit(worktree.path, { "a.txt": "task\n" }, "change a");
      await writeFile(join(dir, "a.txt"), "person\n", "utf8");
      const refused = await delivery.merge({
        path: dir,
        into: "main",
        branch: worktree.branch,
        message: "Merge task: D",
      });
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.reason).toBe("dirty");
      expect(refused.files).toContain("a.txt");
    }
    // A change of the person in another file does not block the merge.
    {
      const { dir, workspaceId } = await repo({
        "a.txt": "base\n",
        "other.txt": "o\n",
      });
      const worktree = await openTask(workspaceId, "dirty-task-2");
      await writeAndCommit(worktree.path, { "a.txt": "task\n" }, "change a");
      await writeFile(join(dir, "other.txt"), "person other\n", "utf8");
      const merged = await delivery.merge({
        path: dir,
        into: "main",
        branch: worktree.branch,
        message: "Merge task: D2",
      });
      expect(merged.ok).toBe(true);
    }
  });

  it("refuses when the checkout is on another branch", async () => {
    const { dir, workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "branch-task-1");
    await writeAndCommit(worktree.path, { "b.txt": "b\n" }, "add b");
    git(dir, "switch", "-q", "-c", "other");
    const result = await delivery.merge({
      path: dir,
      into: "main",
      branch: worktree.branch,
      message: "Merge task: E",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("wrong-branch");
    expect(result.detail).toBe("other");
  });

  it("closes, and keeps a folder with something to lose", async () => {
    const { dir, workspaceId } = await repo();
    const first = await openTask(workspaceId, "close-task-1");
    const closed = await delivery.close(first, workspaceId);
    expect(closed.removed).toBe(true);
    expect(existsSync(first.path)).toBe(false);
    expect(git(dir, "branch", "--list", first.branch).trim()).toBe("");
    expect(await workspaces.registry.get(first.workspaceId)).toBeUndefined();
    const second = await openTask(workspaceId, "close-task-2");
    await writeFile(join(second.path, "left.txt"), "left\n", "utf8");
    const kept = await delivery.close(second, workspaceId);
    expect(kept.removed).toBe(false);
    expect(kept.warning).toBeTruthy();
    expect(existsSync(second.path)).toBe(true);
  });

  it("closes the folder and keeps the branch", async () => {
    const { dir, workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "keep-branch-1");
    const closed = await delivery.close(worktree, workspaceId, {
      keepBranch: true,
    });
    expect(closed.removed).toBe(true);
    expect(existsSync(worktree.path)).toBe(false);
    expect(git(dir, "branch", "--list", worktree.branch).trim()).toBe(
      worktree.branch
    );
    expect(await workspaces.registry.get(worktree.workspaceId)).toBeUndefined();
  });

  it("conflict marks left in a file are not committed", async () => {
    const { worktree } = await divergedRepo();
    await delivery.merge({
      path: worktree.path,
      into: worktree.branch,
      branch: "main",
      message: "Bring main",
      leaveConflict: true,
    });
    const before = git(worktree.path, "rev-parse", "HEAD").trim();
    const result = await delivery.commitAll(worktree, "Commit with marks");
    expect(result.committed).toBe(false);
    expect(result.problem).toContain("Conflict marks are left in");
    expect(result.problem).toContain("a.txt");
    expect(git(worktree.path, "rev-parse", "HEAD").trim()).toBe(before);
  });

  it("the files of the conversation are in no commit and do not hold the folder", async () => {
    const { dir, workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "conv-task-1");
    const sessions = join(worktree.path, ".harness", "sessions", "s-1");
    await mkdir(sessions, { recursive: true });
    await writeFile(join(sessions, "log.txt"), "talk\n", "utf8");
    const excluded = await readFile(join(dir, ".git", "info", "exclude"), "utf8");
    expect(excluded).toContain("/.harness/sessions/");
    const committed = await delivery.commitAll(worktree, "Title");
    expect(committed.committed).toBe(false);
    expect(committed.problem).toBeUndefined();
    const closed = await delivery.close(worktree, workspaceId);
    expect(closed.removed).toBe(true);
  });

  it("two opens of one task at once give one folder", async () => {
    const { dir, workspaceId } = await repo();
    const taskId = "twice-task-1";
    const [left, right] = await Promise.all([
      delivery.open({ taskId, workspaceId }),
      delivery.open({ taskId, workspaceId }),
    ]);
    expect(left.path).toBe(right.path);
    expect(left.workspaceId).toBe(right.workspaceId);
    const listed = git(dir, "worktree", "list", "--porcelain")
      .split("\n")
      .filter((line) => line.startsWith("worktree "));
    expect(listed).toHaveLength(2);
  });

  it("the change of a task leaves out the base brought into it", async () => {
    const { dir, workspaceId } = await repo({ "a.txt": "a\n" });
    const worktree = await openTask(workspaceId, "base-task-1");
    await writeAndCommit(worktree.path, { "task.txt": "t\n" }, "task change");
    await writeAndCommit(dir, { "main.txt": "m\n" }, "main moves");
    const brought = await delivery.merge({
      path: worktree.path,
      into: worktree.branch,
      branch: "main",
      message: "Bring main in",
    });
    expect(brought.ok).toBe(true);
    const start = await delivery.start(worktree);
    expect(start).toBe(git(dir, "rev-parse", "main").trim());
    const change = await delivery.changes(worktree.path, start);
    expect(change.files).toContain("task.txt");
    expect(change.files).not.toContain("main.txt");
  });

  it("work committed on another branch reaches the branch of the task", async () => {
    // Made and left checked out.
    {
      const { workspaceId } = await repo();
      const worktree = await openTask(workspaceId, "other-branch-1");
      git(worktree.path, "switch", "-q", "-c", "side");
      const commit = await writeAndCommit(
        worktree.path,
        { "side.txt": "s\n" },
        "side work"
      );
      const result = await delivery.commitAll(worktree, "Title");
      expect(result.movedFrom).toBe("side");
      expect(git(worktree.path, "rev-parse", worktree.branch).trim()).toBe(
        commit
      );
      expect(
        git(worktree.path, "symbolic-ref", "--short", "HEAD").trim()
      ).toBe(worktree.branch);
    }
    // Made and left behind on another branch.
    {
      const { workspaceId } = await repo();
      const worktree = await openTask(workspaceId, "other-branch-2");
      git(worktree.path, "switch", "-q", "-c", "behind");
      const commit = await writeAndCommit(
        worktree.path,
        { "behind.txt": "b\n" },
        "behind work"
      );
      git(worktree.path, "switch", "-q", worktree.branch);
      const result = await delivery.commitAll(worktree, "Title");
      expect(result.movedFrom).toBe("behind");
      expect(git(worktree.path, "rev-parse", worktree.branch).trim()).toBe(
        commit
      );
    }
    // A commit with no branch, checked out.
    {
      const { workspaceId } = await repo();
      const worktree = await openTask(workspaceId, "other-branch-3");
      git(worktree.path, "switch", "-q", "--detach");
      const commit = await writeAndCommit(
        worktree.path,
        { "detached.txt": "d\n" },
        "detached work"
      );
      const result = await delivery.commitAll(worktree, "Title");
      expect(result.movedFrom).toBe(commit);
      expect(git(worktree.path, "rev-parse", worktree.branch).trim()).toBe(
        commit
      );
      expect(
        git(worktree.path, "symbolic-ref", "--short", "HEAD").trim()
      ).toBe(worktree.branch);
    }
    // A branch that does not come after it.
    {
      const { workspaceId } = await repo();
      const worktree = await openTask(workspaceId, "other-branch-4");
      git(worktree.path, "switch", "-q", "-c", "diverged");
      await writeAndCommit(worktree.path, { "side.txt": "s\n" }, "side work");
      git(worktree.path, "switch", "-q", worktree.branch);
      await writeAndCommit(worktree.path, { "task.txt": "t\n" }, "task work");
      git(worktree.path, "switch", "-q", "diverged");
      const result = await delivery.commitAll(worktree, "Title");
      expect(result.problem).toContain("diverged");
      expect(result.problem).toContain(worktree.branch);
    }
  });

  it("copies the ignored files the repository names, and no other", async () => {
    const { dir, workspaceId } = await repo({
      "README.md": "hello\n",
      ".gitignore": "*.local\n",
      ".worktreeinclude": [
        "secret.local",
        "README.md",
        "link.local",
        "lnk.local",
        "../x",
        "big.local",
      ].join("\n"),
    });
    await writeFile(join(dir, "secret.local"), "secret\n", "utf8");
    await writeFile(join(dir, "other.local"), "other\n", "utf8");
    await symlink(join(dir, "secret.local"), join(dir, "link.local"));
    const realDir = join(dir, "real-dir");
    await mkdir(realDir, { recursive: true });
    await writeFile(join(realDir, "inside.local"), "inside\n", "utf8");
    await symlink(realDir, join(dir, "lnk.local"));
    await writeFile(
      join(dir, "big.local"),
      Buffer.alloc(11 * 1024 * 1024, 97)
    );
    const worktree = await openTask(workspaceId, "include-task-1");
    expect(
      await readFile(join(worktree.path, "secret.local"), "utf8")
    ).toBe("secret\n");
    expect(existsSync(join(worktree.path, "other.local"))).toBe(false);
    expect(existsSync(join(worktree.path, "link.local"))).toBe(false);
    expect(existsSync(join(worktree.path, "lnk.local"))).toBe(false);
    expect(existsSync(join(worktree.path, "big.local"))).toBe(false);
    expect(existsSync(join(workspaces.root, "x"))).toBe(false);
  });

  it("the summary counts commits and lines, and cuts at 100 files", async () => {
    const { workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "summary-task-1");
    const first = await writeAndCommit(
      worktree.path,
      { "lines.txt": "one\ntwo\nthree\n" },
      "three lines"
    );
    await writeAndCommit(
      worktree.path,
      { "lines.txt": "one\nTWO\nthree\nfour\n" },
      "change"
    );
    const summary = await delivery.summary(worktree, worktree.baseCommit);
    expect(summary.commits).toBe(2);
    const row = summary.files.find((entry) => entry.path === "lines.txt");
    expect(row?.added).toBe(4);
    expect(row?.removed).toBe(0);
    const many: Record<string, string> = {};
    for (let index = 0; index < 101; index += 1) {
      many[`f${String(index).padStart(3, "0")}.txt`] = `${index}\n`;
    }
    await writeAndCommit(worktree.path, many, "many files");
    const cut = await delivery.summary(worktree, first);
    expect(cut.commits).toBe(2);
    expect(cut.files).toHaveLength(100);
    expect(cut.filesTruncated).toBe(true);
    expect(cut.files[0]!.path).toBe("f000.txt");
    expect(cut.files[99]!.path).toBe("f099.txt");
  });

  it("a patch of 2 MiB is never held whole", async () => {
    const { workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "patch-task-1");
    const branch = Service.get<GitBranchService>("harness-git-branch");
    const underlying: GitRunner = branch.gitRunner;
    const seen: Array<{ argv: readonly string[]; options?: GitRunOptions }> = [];
    delivery.useRunner({
      run(argv, cwd, options) {
        seen.push({ argv, options });
        return underlying.run(argv, cwd, options);
      },
      dispose() {
        // The branch service owns the real runner.
      },
    });
    const big = "x".repeat(2 * 1024 * 1024);
    await writeFile(join(worktree.path, "huge.txt"), `${big}\n`, "utf8");
    const change = await delivery.changes(worktree.path, worktree.baseCommit);
    expect(change.patch).toBe("");
    expect(change.bytes).toBe(65537);
    expect(change.files).toContain("huge.txt");
    expect(change.empty).toBe(false);
    const patchCall = seen.find(
      (call) =>
        call.argv[0] === "diff" &&
        !call.argv.includes("--stat") &&
        !call.argv.includes("--name-only")
    );
    expect(patchCall?.options?.maxOutputBytes).toBe(65537);
  });

  it("merged is true after the merge, and false before it", async () => {
    const { dir, workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "merged-task-1");
    await writeAndCommit(worktree.path, { "merged.txt": "one\n" });
    expect(await delivery.merged(worktree)).toBe(false);
    const result = await delivery.merge({
      path: dir,
      into: "main",
      branch: worktree.branch,
      message: "Merge task: merged",
    });
    expect(result.ok).toBe(true);
    expect(await delivery.merged(worktree)).toBe(true);
  });

  it("merged answers false when the folder is gone", async () => {
    const { workspaceId } = await repo();
    const worktree = await openTask(workspaceId, "merged-gone-1");
    await writeAndCommit(worktree.path, { "gone.txt": "one\n" });
    rmSync(worktree.path, { recursive: true, force: true });
    expect(await delivery.merged(worktree)).toBe(false);
  });

});
