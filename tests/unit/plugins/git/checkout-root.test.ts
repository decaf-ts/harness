import "reflect-metadata";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  git,
  gitService,
  initWorkspaces,
  seedRepo,
  type Workspaces,
} from "./git-support";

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
});
