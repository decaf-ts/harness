/**
 * @module harness/tests/unit/core/project/suggest.test
 * @summary The project suggestion rule of `ProjectService.suggestFor` and its
 * helpers: folder by real path segments (inside, deepest, similar sibling,
 * links, worktree), repository owner (ssh and https, one project or two,
 * archived), no repository and a slow git.
 */
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readRemoteOrigin,
  remoteOwner,
  sameOrInsideFolder,
} from "../../../../src/backend/core/project/suggest";
import { bootScopingUnit, type ScopingUnit } from "../../../integration/core/scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("sameOrInsideFolder", () => {
  it("tells a folder, a folder inside it and a sibling with a similar name apart", () => {
    expect(sameOrInsideFolder("/a/lib", "/a/lib")).toBe(true);
    expect(sameOrInsideFolder("/a/lib", "/a/lib/sub")).toBe(true);
    expect(sameOrInsideFolder("/a/lib", "/a/li")).toBe(false);
    expect(sameOrInsideFolder("/a/lib", "/a/library")).toBe(false);
    expect(sameOrInsideFolder("/a/lib", "/a")).toBe(false);
    expect(sameOrInsideFolder("/a/lib/", "/a/lib/")).toBe(true);
    expect(sameOrInsideFolder("/", "/a/b")).toBe(true);
    expect(sameOrInsideFolder("", "/a")).toBe(false);
  });

  it("reads Windows and UNC paths by segments without case", () => {
    expect(sameOrInsideFolder("C:\\Work\\App", "c:/work/app/src")).toBe(true);
    expect(sameOrInsideFolder("c:/work/app", "C:\\Work\\Application")).toBe(false);
    expect(sameOrInsideFolder("\\\\server\\share\\proj", "\\\\Server\\Share\\proj\\lib")).toBe(true);
  });
});

describe("remoteOwner", () => {
  it("answers host and owner for the https and ssh forms without credentials or case", () => {
    expect(remoteOwner("https://github.com/acme/app.git")).toBe("github.com/acme");
    expect(remoteOwner("https://user:secret@GitHub.com/Acme/other")).toBe("github.com/acme");
    expect(remoteOwner("git@github.com:Acme/app.git")).toBe("github.com/acme");
    expect(remoteOwner("ssh://git@github.com:22/acme/app.git")).toBe("github.com/acme");
    expect(remoteOwner("ssh://git@gitlab.example.com/group/sub/repo.git")).toBe("gitlab.example.com/group");
  });

  it("refuses a local path and a malformed address", () => {
    expect(remoteOwner("/home/someone/repo")).toBeUndefined();
    expect(remoteOwner("file:///home/someone/repo")).toBeUndefined();
    expect(remoteOwner("not a remote")).toBeUndefined();
    expect(remoteOwner("https://github.com/acme")).toBeUndefined();
    expect(remoteOwner("")).toBeUndefined();
  });
});

describe("readRemoteOrigin", () => {
  it("reads what the runner prints, and nothing when it fails or prints nothing", async () => {
    await expect(
      readRemoteOrigin("/anywhere", {
        run: async () => ({ stdout: "git@github.com:acme/app.git\n" }),
      })
    ).resolves.toBe("git@github.com:acme/app.git");
    await expect(
      readRemoteOrigin("/anywhere", {
        run: async () => {
          throw new Error("timeout");
        },
      })
    ).resolves.toBeUndefined();
    await expect(
      readRemoteOrigin("/anywhere", { run: async () => ({ stdout: "\n" }) })
    ).resolves.toBeUndefined();
    await expect(readRemoteOrigin("")).resolves.toBeUndefined();
  });

  it("reads a real repository origin and answers nothing outside a repository", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-origin-"));
    try {
      const repo = join(root, "repo");
      mkdirSync(repo, { recursive: true });
      execFileSync("git", ["init", "-q"], { cwd: repo });
      execFileSync("git", ["remote", "add", "origin", "git@github.com:acme/app.git"], { cwd: repo });
      await expect(readRemoteOrigin(repo)).resolves.toBe("git@github.com:acme/app.git");
      const plain = join(root, "plain");
      mkdirSync(plain, { recursive: true });
      await expect(readRemoteOrigin(plain)).resolves.toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.skipIf(process.platform === "win32")("gives nothing when git is slower than the time limit", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-slow-git-"));
    const bin = join(root, "bin");
    mkdirSync(bin, { recursive: true });
    const fakeGit = join(bin, "git");
    writeFileSync(fakeGit, "#!/bin/sh\nsleep 5\n", "utf8");
    chmodSync(fakeGit, 0o755);
    const folder = join(root, "folder");
    mkdirSync(folder, { recursive: true });
    const original = process.env.PATH ?? "";
    process.env.PATH = `${bin}:${original}`;
    const started = Date.now();
    try {
      await expect(readRemoteOrigin(folder, { timeoutMs: 150 })).resolves.toBeUndefined();
      expect(Date.now() - started).toBeLessThan(4000);
    } finally {
      process.env.PATH = original;
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.skipIf(process.platform === "win32")("does not hand the server environment to the git call", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-git-env-"));
    const bin = join(root, "bin");
    mkdirSync(bin, { recursive: true });
    const fakeGit = join(bin, "git");
    writeFileSync(fakeGit, '#!/bin/sh\nprintf "%s:%s\\n" "${LLM_KEY_FOR_TEST:-absent}" "${GIT_DIR:-absent}"\n', "utf8");
    chmodSync(fakeGit, 0o755);
    const folder = join(root, "folder");
    mkdirSync(folder, { recursive: true });
    const originalPath = process.env.PATH ?? "";
    const previousKey = process.env.LLM_KEY_FOR_TEST;
    const previousGitDir = process.env.GIT_DIR;
    process.env.PATH = `${bin}:${originalPath}`;
    process.env.LLM_KEY_FOR_TEST = "secret-value";
    process.env.GIT_DIR = join(root, "redirected");
    try {
      await expect(readRemoteOrigin(folder)).resolves.toBe("absent:absent");
    } finally {
      process.env.PATH = originalPath;
      if (previousKey === undefined) delete process.env.LLM_KEY_FOR_TEST;
      else process.env.LLM_KEY_FOR_TEST = previousKey;
      if (previousGitDir === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = previousGitDir;
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("ProjectService.suggestFor (the rule)", () => {
  let unit: ScopingUnit;
  let root: string;

  beforeEach(async () => {
    unit = await bootScopingUnit("project-suggest");
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-suggest-")));
  });

  afterEach(async () => {
    await unit.dispose();
    rmSync(root, { recursive: true, force: true });
  });

  function folder(...parts: string[]): string {
    const path = join(root, ...parts);
    mkdirSync(path, { recursive: true });
    return path;
  }

  function gitRepo(path: string, origin: string): string {
    mkdirSync(path, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: path });
    execFileSync("git", ["remote", "add", "origin", origin], { cwd: path });
    return path;
  }

  async function registerWorkspace(path: string): Promise<string> {
    const created = await unit.registry.create({ path });
    return created.workspace.workspaceId;
  }

  it("suggests the project whose folder holds the path, or is the path", async () => {
    const base = folder("work", "decaf");
    const nested = folder("work", "decaf", "lib", "core");
    const project = await unit.projects.create({
      name: "Decaf",
      key: "DECAF",
      workspaceId: await registerWorkspace(base),
    });
    await expect(unit.projects.suggestFor(nested)).resolves.toEqual({
      projectId: project.id,
      reason: "folder",
    });
    await expect(unit.projects.suggestFor(base)).resolves.toEqual({
      projectId: project.id,
      reason: "folder",
    });
  });

  it("deepest folder wins when projects nest", async () => {
    const outer = folder("work", "outer");
    const inner = folder("work", "outer", "inner");
    const deep = folder("work", "outer", "inner", "deep");
    const first = await unit.projects.create({
      name: "Outer",
      key: "OUT",
      workspaceId: await registerWorkspace(outer),
    });
    const second = await unit.projects.create({
      name: "Inner",
      key: "INN",
      workspaceId: await registerWorkspace(inner),
    });
    await expect(unit.projects.suggestFor(deep)).resolves.toEqual({
      projectId: second.id,
      reason: "folder",
    });
    await expect(unit.projects.suggestFor(folder("work", "outer", "other"))).resolves.toEqual({
      projectId: first.id,
      reason: "folder",
    });
  });

  it("a sibling with a similar name is not inside", async () => {
    const held = folder("work", "li");
    const sibling = folder("work", "lib");
    await unit.projects.create({
      name: "Li",
      key: "LI",
      workspaceId: await registerWorkspace(held),
    });
    await expect(unit.projects.suggestFor(sibling)).resolves.toBeNull();
  });

  it("resolves links before comparing folders", async () => {
    const real = folder("store", "real");
    const inside = folder("store", "real", "sub");
    const link = join(root, "link");
    symlinkSync(real, link);
    const project = await unit.projects.create({
      name: "Linked",
      key: "LNK",
      workspaceId: await registerWorkspace(real),
    });
    await expect(unit.projects.suggestFor(join(link, "sub"))).resolves.toEqual({
      projectId: project.id,
      reason: "folder",
    });
    await expect(unit.projects.suggestFor(inside)).resolves.toEqual({
      projectId: project.id,
      reason: "folder",
    });
  });

  it("suggests the single project with a folder of the same repository owner (ssh and https)", async () => {
    const held = gitRepo(folder("repos", "one"), "https://user:secret@github.com/Acme/one.git");
    const candidate = gitRepo(folder("repos", "two"), "git@github.com:acme/two.git");
    const sshPort = gitRepo(folder("repos", "three"), "ssh://git@github.com:22/acme/three.git");
    const project = await unit.projects.create({
      name: "Acme",
      key: "ACM",
      workspaceId: await registerWorkspace(held),
    });
    await expect(unit.projects.suggestFor(candidate)).resolves.toEqual({
      projectId: project.id,
      reason: "repository",
    });
    await expect(unit.projects.suggestFor(sshPort)).resolves.toEqual({
      projectId: project.id,
      reason: "repository",
    });
  });

  it("two projects with the same owner give no suggestion", async () => {
    const first = gitRepo(folder("repos", "a"), "https://github.com/acme/a.git");
    const second = gitRepo(folder("repos", "b"), "https://github.com/acme/b.git");
    const candidate = gitRepo(folder("repos", "c"), "git@github.com:acme/c.git");
    await unit.projects.create({ name: "A", key: "PA", workspaceId: await registerWorkspace(first) });
    await unit.projects.create({ name: "B", key: "PB", workspaceId: await registerWorkspace(second) });
    await expect(unit.projects.suggestFor(candidate)).resolves.toBeNull();
  });

  it("never suggests an archived project; a paused one is suggested", async () => {
    const archivedRoot = folder("work", "archived");
    const archivedInside = folder("work", "archived", "sub");
    const archivedProject = await unit.projects.create({
      name: "Archived",
      key: "ARC",
      workspaceId: await registerWorkspace(archivedRoot),
    });
    await unit.projects.archive(archivedProject.id);
    await expect(unit.projects.suggestFor(archivedInside)).resolves.toBeNull();

    const pausedRoot = folder("work", "paused");
    const pausedInside = folder("work", "paused", "sub");
    const pausedProject = await unit.projects.create({
      name: "Paused",
      key: "PAU",
      workspaceId: await registerWorkspace(pausedRoot),
    });
    await unit.projects.pause(pausedProject.id, []);
    await expect(unit.projects.suggestFor(pausedInside)).resolves.toEqual({
      projectId: pausedProject.id,
      reason: "folder",
    });

    const active = gitRepo(folder("repos", "active"), "https://github.com/acme/active.git");
    const archivedRepo = gitRepo(folder("repos", "old"), "https://github.com/acme/old.git");
    const candidate = gitRepo(folder("repos", "new"), "git@github.com:acme/new.git");
    const activeProject = await unit.projects.create({
      name: "Active",
      key: "ACT",
      workspaceId: await registerWorkspace(active),
    });
    const oldProject = await unit.projects.create({
      name: "Old",
      key: "OLD",
      workspaceId: await registerWorkspace(archivedRepo),
    });
    await unit.projects.archive(oldProject.id);
    await expect(unit.projects.suggestFor(candidate)).resolves.toEqual({
      projectId: activeProject.id,
      reason: "repository",
    });
  });

  it("[C4] a folder that is no repository gives no suggestion when no Default row exists", async () => {
    const held = gitRepo(folder("repos", "held"), "https://github.com/acme/held.git");
    const plain = folder("plain");
    await unit.projects.create({ name: "Acme", key: "ACM", workspaceId: await registerWorkspace(held) });
    await expect(unit.projects.suggestFor(plain)).resolves.toBeNull();
    await expect(unit.projects.suggestFor(join(root, "missing"))).resolves.toBeNull();
  });

  it("a linked worktree follows its main checkout", async () => {
    const main = folder("work", "main");
    const worktree = folder("work", "wt1");
    mkdirSync(join(main, ".git", "worktrees", "wt1"), { recursive: true });
    writeFileSync(join(worktree, ".git"), `gitdir: ${join(main, ".git", "worktrees", "wt1")}\n`, "utf8");
    const project = await unit.projects.create({
      name: "Main",
      key: "MAIN",
      workspaceId: await registerWorkspace(main),
    });
    await expect(unit.projects.suggestFor(worktree)).resolves.toEqual({
      projectId: project.id,
      reason: "folder",
    });
  });
});

describe("ProjectService.suggestFor with the Default project", () => {
  let unit: ScopingUnit;
  let root: string;

  beforeEach(async () => {
    unit = await bootScopingUnit("project-suggest-default");
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-suggest-default-")));
    await unit.projects.ensureDefault();
  });

  afterEach(async () => {
    await unit.dispose();
    rmSync(root, { recursive: true, force: true });
  });

  function folder(...parts: string[]): string {
    const path = join(root, ...parts);
    mkdirSync(path, { recursive: true });
    return path;
  }

  function gitRepo(path: string, origin: string): string {
    mkdirSync(path, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: path });
    execFileSync("git", ["remote", "add", "origin", origin], { cwd: path });
    return path;
  }

  async function registerWorkspace(path: string): Promise<string> {
    const created = await unit.registry.create({ path });
    return created.workspace.workspaceId;
  }

  it("[C1] ends in Default when the folder matches no other project", async () => {
    const plain = folder("plain");
    await expect(unit.projects.suggestFor(plain)).resolves.toEqual({
      projectId: "default",
      reason: "default",
    });
    await expect(unit.projects.suggestFor(join(root, "missing"))).resolves.toEqual({
      projectId: "default",
      reason: "default",
    });
  });

  it("[C2] leaves Default out of the folder and repository rules", async () => {
    const defaultFolder = folder("work", "away");
    await unit.projects.addWorkspace("default", await registerWorkspace(defaultFolder));
    const inside = folder("work", "away", "sub");
    await expect(unit.projects.suggestFor(inside)).resolves.toEqual({
      projectId: "default",
      reason: "default",
    });

    const projectFolder = gitRepo(folder("repos", "other"), "https://github.com/acme/other.git");
    const project = await unit.projects.create({
      name: "Acme",
      key: "ACM",
      workspaceId: await registerWorkspace(projectFolder),
    });
    const defaultRepo = gitRepo(folder("repos", "home"), "https://github.com/acme/home.git");
    await unit.projects.addWorkspace("default", await registerWorkspace(defaultRepo));

    const candidate = gitRepo(folder("repos", "new"), "git@github.com:acme/new.git");
    await expect(unit.projects.suggestFor(candidate)).resolves.toEqual({
      projectId: project.id,
      reason: "repository",
    });
    const insideDefaultRepo = folder("repos", "home", "nested");
    await expect(unit.projects.suggestFor(insideDefaultRepo)).resolves.toEqual({
      projectId: project.id,
      reason: "repository",
    });
  });

  it("[C3] suggests a renamed or paused Default by its id", async () => {
    const plain = folder("plain");
    await unit.projects.update("default", { name: "House" });
    await expect(unit.projects.suggestFor(plain)).resolves.toEqual({
      projectId: "default",
      reason: "default",
    });
    await unit.projects.pause("default", []);
    await expect(unit.projects.suggestFor(plain)).resolves.toEqual({
      projectId: "default",
      reason: "default",
    });
  });

  it("[C4] gives null when Default is archived", async () => {
    const plain = folder("plain");
    await unit.projects.archive("default");
    await expect(unit.projects.suggestFor(plain)).resolves.toBeNull();
  });
});
