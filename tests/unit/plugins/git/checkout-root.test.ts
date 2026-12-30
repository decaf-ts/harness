import "reflect-metadata";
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
  seedRepo,
  type Workspaces,
} from "./git-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("the checkout must contain the folder of the workspace", () => {
  let workspaces: Workspaces;
  let repo: string;
  let elsewhere: string;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
    repo = await seedRepo(join(workspaces.root, "repo"), { "top.txt": "a\n" });
    elsewhere = await seedRepo(join(workspaces.root, "elsewhere"), {
      "top.txt": "committed\n",
    });
    await writeFile(join(elsewhere, "top.txt"), "uncommitted\n");
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  async function refused(workspaceId: string): Promise<void> {
    const service = gitService();
    const calls = [
      () => service.marks(workspaceId),
      () => service.lines(workspaceId, "top.txt"),
      () => service.blame(workspaceId, "top.txt"),
      () => service.status(workspaceId),
      () => service.file(workspaceId, "top.txt"),
      () => service.diff(workspaceId, "top.txt"),
      () => service.stage(workspaceId, "top.txt"),
      () => service.discard(workspaceId, "top.txt"),
    ];
    for (const call of calls) {
      // A refusal is an error or an answer that carries nothing of the folder.
      const answer = await call().then(
        (value) => JSON.stringify(value ?? null),
        () => ""
      );
      expect(answer).not.toContain("top.txt");
      expect(answer).not.toContain("uncommitted");
    }
    await expect(service.discard(workspaceId, "top.txt")).rejects.toThrow();
    expect(await readFile(join(elsewhere, "top.txt"), "utf8")).toBe(
      "uncommitted\n"
    );
  }

  it("refuses a core.worktree that names another repository", async () => {
    git(repo, "config", "core.worktree", elsewhere);
    await refused(await workspaces.create(repo));
  });

  it("refuses a core.worktree that names a plain folder", async () => {
    const plain = join(workspaces.root, "plain");
    await mkdir(plain);
    await writeFile(join(plain, "top.txt"), "uncommitted\n");
    git(repo, "config", "core.worktree", plain);
    await refused(await workspaces.create(repo));
  });

  it("refuses a core.worktree set after the repository was found", async () => {
    const workspaceId = await workspaces.create(repo);
    await gitService().status(workspaceId);
    git(repo, "config", "core.worktree", elsewhere);
    await refused(workspaceId);
  });

  it("refuses a core.worktree that names a repository above", async () => {
    const inner = await seedRepo(join(elsewhere, "inner"), { "in.txt": "a\n" });
    git(inner, "config", "core.worktree", elsewhere);
    await refused(await workspaces.create(inner));
  });

  async function changesAndStages(workspaceId: string, dir: string) {
    await writeFile(join(dir, "top.txt"), "edit\n");
    const status = await gitService().status(workspaceId);
    expect(status.entries.map((entry) => entry.path)).toEqual(["top.txt"]);
    await gitService().stage(workspaceId, "top.txt");
    expect(git(dir, "diff", "--cached", "--name-only")).toBe("top.txt\n");
  }

  it("keeps a submodule working", async () => {
    git(
      repo,
      "-c",
      "protocol.file.allow=always",
      "submodule",
      "add",
      "-q",
      elsewhere,
      "module"
    );
    const module = join(repo, "module");
    expect(git(module, "config", "core.worktree").trim()).not.toBe("");
    await changesAndStages(await workspaces.create(module), module);
  });

  it("keeps a linked worktree working", async () => {
    const linked = join(workspaces.root, "linked");
    git(repo, "worktree", "add", "-q", "-b", "side", linked);
    await changesAndStages(await workspaces.create(linked), linked);
  });

  it("refuses a selected checkout whose own configuration moves it", async () => {
    const linked = join(workspaces.root, "linked");
    git(repo, "worktree", "add", "-q", "-b", "side", linked);
    git(repo, "config", "extensions.worktreeConfig", "true");
    git(linked, "config", "--worktree", "core.worktree", elsewhere);
    const workspaceId = await workspaces.create(repo);
    await expect(
      gitService().discard(workspaceId, "top.txt", { worktree: linked })
    ).rejects.toThrow();
    expect(await readFile(join(elsewhere, "top.txt"), "utf8")).toBe(
      "uncommitted\n"
    );
  });

  describe("a submodule, whose main checkout git lists by its git directory", () => {
    let module: string;
    let linked: string;
    let gitDir: string;

    beforeEach(() => {
      git(
        repo,
        ...["-c", "protocol.file.allow=always"],
        ...["submodule", "add", "-q", elsewhere, "module"]
      );
      module = join(repo, "module");
      linked = join(workspaces.root, "linked");
      git(module, "worktree", "add", "-q", "-b", "side", linked);
      gitDir = join(repo, ".git", "modules", "module");
      expect(git(module, "worktree", "list", "--porcelain")).toContain(
        `worktree ${gitDir}\n`
      );
    });

    it.each(["main", "linked"])(
      "lists the working folders when the workspace is the %s checkout",
      async (kind) => {
        const own = kind === "main" ? module : linked;
        const workspaceId = await workspaces.create(own);
        const { worktrees } = await gitService().worktrees(workspaceId);
        expect(
          worktrees.map(({ path, main, current }) => ({ path, main, current }))
        ).toEqual(
          [
            { path: module, main: true, current: own === module },
            { path: linked, main: false, current: own === linked },
          ].sort((a, b) => Number(b.current) - Number(a.current))
        );
        for (const { path, branch } of worktrees) {
          await writeFile(join(path, "top.txt"), `edit of ${path}\n`);
          const status = await gitService().status(workspaceId, {
            worktree: path,
          });
          expect(status.branch).toBe(branch);
          expect(status.entries.map((entry) => entry.path)).toEqual(["top.txt"]);
        }
      }
    );

    it("creates and removes a managed worktree beside the working folder", async () => {
      const branches = Service.get<GitBranchService>("harness-git-branch");
      const workspaceId = await workspaces.create(module);
      const added = await branches.addWorktree(workspaceId, "extra");
      if (!added.ok) throw new Error(added.error.message);
      expect(added.path.startsWith(gitDir)).toBe(false);
      const { worktrees } = await gitService().worktrees(workspaceId);
      expect(
        worktrees.find(({ path }) => path === added.path)?.managed
      ).toBe(true);
      expect(
        await branches.removeWorktree(workspaceId, module)
      ).toMatchObject({ ok: false, error: { code: "worktree-is-main" } });
      expect(
        await branches.removeWorktree(workspaceId, added.path)
      ).toMatchObject({ ok: true });
    });

    it.each(["another repository", "a plain folder", "a missing folder"])(
      "refuses a core.worktree that names %s",
      async (kind) => {
        const target =
          kind === "another repository"
            ? elsewhere
            : join(workspaces.root, "plain");
        if (kind === "a plain folder") {
          await mkdir(target);
          await writeFile(join(target, "top.txt"), "uncommitted\n");
        }
        // The linked checkout stays valid, so its list is still answered.
        const workspaceId = await workspaces.create(linked);
        git(module, "config", "core.worktree", target);
        const { worktrees } = await gitService().worktrees(workspaceId);
        expect(worktrees.map(({ path }) => path)).toEqual([linked, gitDir]);
        for (const worktree of [target, gitDir]) {
          await expect(
            gitService().status(workspaceId, { worktree })
          ).rejects.toThrow();
          await expect(
            gitService().discard(workspaceId, "top.txt", { worktree })
          ).rejects.toThrow();
        }
        if (kind !== "a missing folder") {
          expect(await readFile(join(target, "top.txt"), "utf8")).toBe(
            "uncommitted\n"
          );
        }
      }
    );
  });
});
