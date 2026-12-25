import "reflect-metadata";
import { chmod, mkdir, realpath, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  ManagedGitRunner,
  OUTPUT_TRUNCATED_MARKER,
  type GitRunResult,
  type GitRunner,
} from "../../../../plugins/git/src/backend/git-runner";
import { GitTooLargeError, GitUnavailableError } from "../../../../plugins/git/src/shared/errors";
import { commandEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import {
  git,
  gitService,
  initWorkspaces,
  seedRepo,
  type Workspaces,
} from "./git-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForFile(path: string, timeoutMs = 4000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(path)) {
      const { readFile } = await import("node:fs/promises");
      const text = (await readFile(path, "utf8")).trim();
      if (text !== "") return text;
    }
    await sleep(25);
  }
  throw new Error(`file ${path} did not appear`);
}

function processGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject");
}

describe("C3 inherited git variables never redirect a command", () => {
  let workspaces: Workspaces;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("C3 status reads the workspace although GIT_DIR, GIT_WORK_TREE and GIT_INDEX_FILE point elsewhere", async () => {
    const target = await seedRepo(join(workspaces.root, "target"), {
      "target.txt": "target\n",
    });
    const decoy = await seedRepo(join(workspaces.root, "decoy"), {
      "decoy.txt": "decoy\n",
    });
    await writeFile(join(target, "target.txt"), "changed\n");
    const workspaceId = await workspaces.create(target);
    const saved = {
      GIT_DIR: process.env.GIT_DIR,
      GIT_WORK_TREE: process.env.GIT_WORK_TREE,
      GIT_INDEX_FILE: process.env.GIT_INDEX_FILE,
    };
    try {
      process.env.GIT_DIR = join(decoy, ".git");
      process.env.GIT_WORK_TREE = decoy;
      process.env.GIT_INDEX_FILE = join(decoy, ".git", "index");
      const service = gitService();
      const result = await service.status(workspaceId);
      expect(result.isRepo).toBe(true);
      expect(result.branch).toBe("main");
      expect(result.entries.map((entry) => entry.path)).toEqual(["target.txt"]);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("C3 the argument list never goes through a shell", async () => {
    const repo = await seedRepo(join(workspaces.root, "shell"));
    const marker = join(workspaces.root, "shell-marker");
    const runner = new ManagedGitRunner(commandEnvironment);
    await runner.run(
      ["rev-parse", "--verify", "--quiet", `$(touch ${marker})`],
      repo,
      { read: true }
    );
    await sleep(50);
    expect(existsSync(marker)).toBe(false);
  });
});

describe("C3b git and its hooks receive the filtered environment", () => {
  let workspaces: Workspaces;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("C3b a post-checkout hook sees PATH, HOME and passing variables, never filtered or internal ones", async () => {
    const repo = await seedRepo(join(workspaces.root, "hook-repo"), {
      "file.txt": "one\n",
    });
    const hookFile = join(workspaces.root, "hook-env.json");
    const hooks = join(repo, ".git", "hooks");
    await mkdir(hooks, { recursive: true });
    const hook = join(hooks, "post-checkout");
    await writeFile(
      hook,
      `#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.HOOK_ENV_FILE, JSON.stringify(process.env));\n`,
      "utf8"
    );
    await chmod(hook, 0o755);
    const saved = {
      FAKE_API_KEY: process.env.FAKE_API_KEY,
      HARNESS__X: process.env.HARNESS__X,
      DATABASE_URL: process.env.DATABASE_URL,
      HOOK_ENV_FILE: process.env.HOOK_ENV_FILE,
      GIT_DIR: process.env.GIT_DIR,
    };
    process.env.FAKE_API_KEY = "fake-provider-key";
    process.env.HARNESS__X = "fake-internal";
    process.env.DATABASE_URL = "postgres://user:fake@db/app";
    process.env.HOOK_ENV_FILE = hookFile;
    process.env.GIT_DIR = join(workspaces.root, "elsewhere.git");
    try {
      const runner = new ManagedGitRunner(commandEnvironment);
      const result = await runner.run(
        ["worktree", "add", "-b", "hook-branch", join(workspaces.root, "linked")],
        repo
      );
      expect(result.exitCode, result.stderr).toBe(0);
      const seen = JSON.parse(await readFile(hookFile, "utf8")) as Record<string, string>;
      expect(seen.FAKE_API_KEY).toBeUndefined();
      expect(seen.HARNESS__X).toBeUndefined();
      expect(seen.GIT_DIR).toBeUndefined();
      expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
      expect(seen.GIT_OPTIONAL_LOCKS).toBe("0");
      expect(seen.HOOK_ENV_FILE).toBe(hookFile);
      expect(seen.PATH).toBeTruthy();
      expect(seen.HOME).toBeTruthy();
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});

describe("C4 reads run no program of the repository", () => {
  let workspaces: Workspaces;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("C4 status, diff, commit-diff, show, blame, log and graph leave no marker", async () => {
    const repo = await seedRepo(join(workspaces.root, "guarded"), {
      "a.txt": "one\n",
      ".gitattributes": "*.txt diff=eviltxt\n",
    });
    const head = git(repo, "rev-parse", "HEAD").trim();
    await writeFile(join(repo, "a.txt"), "two\n");
    const markers = {
      external: join(workspaces.root, "m-external"),
      textconv: join(workspaces.root, "m-textconv"),
      fsmonitor: join(workspaces.root, "m-fsmonitor"),
      hook: join(workspaces.root, "m-hook"),
    };
    const script = async (file: string, body: string): Promise<string> => {
      await writeFile(file, `#!/bin/sh\n${body}\n`, "utf8");
      await chmod(file, 0o755);
      return file;
    };
    const external = await script(
      join(workspaces.root, "external.sh"),
      `touch "${markers.external}"`
    );
    const textconv = await script(
      join(workspaces.root, "textconv.sh"),
      `touch "${markers.textconv}"`
    );
    const fsmonitor = await script(
      join(workspaces.root, "fsmonitor.sh"),
      `touch "${markers.fsmonitor}"`
    );
    const hooks = join(repo, ".git", "hooks");
    await mkdir(hooks, { recursive: true });
    for (const name of [
      "pre-commit",
      "post-checkout",
      "post-index-change",
      "reference-transaction",
      "pre-auto-gc",
    ]) {
      await script(join(hooks, name), `touch "${markers.hook}"`);
    }
    git(repo, "config", "diff.external", external);
    git(repo, "config", "diff.eviltxt.textconv", textconv);
    git(repo, "config", "core.fsmonitor", fsmonitor);
    git(repo, "config", "core.hooksPath", hooks);
    const workspaceId = await workspaces.create(repo);
    const service = gitService();
    const steps: Array<[string, () => Promise<unknown>]> = [
      ["status", () => service.status(workspaceId)],
      ["diff", () => service.diff(workspaceId, "a.txt", false)],
      ["commit-diff", () => service.commitDiff(workspaceId, head)],
      ["show", () => service.show(workspaceId, "HEAD", "a.txt")],
      ["blame", () => service.blame(workspaceId, "a.txt", 1)],
      ["log", () => service.logEntries(workspaceId, undefined, undefined)],
      ["graph", () => service.graph(workspaceId, undefined, undefined)],
    ];
    for (const [step, run] of steps) {
      await run();
      for (const [kind, marker] of Object.entries(markers)) {
        expect({ step, kind, created: existsSync(marker) }).toEqual({
          step,
          kind,
          created: false,
        });
      }
    }
  });
});

describe("C5 output and time limits hold", () => {
  let workspaces: Workspaces;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("C5 output over the limit makes diff answer 413", async () => {
    const repo = await seedRepo(join(workspaces.root, "large"), {
      "big.txt": "small\n",
    });
    await writeFile(join(repo, "big.txt"), "a".repeat(9 * 1024 * 1024));
    const workspaceId = await workspaces.create(repo);
    const service = gitService();
    const error = await rejection(service.diff(workspaceId, "big.txt", false));
    expect(error).toBeInstanceOf(GitTooLargeError);
    expect(error.code).toBe(413);
  });

  it("C5 status keeps complete records before a cut and says truncated", async () => {
    const repo = await seedRepo(join(workspaces.root, "cut"));
    const canonical = await realpath(repo);
    const workspaceId = await workspaces.create(canonical);
    const fake: GitRunner = {
      async run(argv: readonly string[]): Promise<GitRunResult> {
        const joined = argv.join(" ");
        if (joined.includes("--show-toplevel")) {
          return { exitCode: 0, stdout: `${canonical}\n`, stderr: "", stdoutTruncated: false, stderrTruncated: false };
        }
        if (joined.includes("--abbrev-ref HEAD")) {
          return { exitCode: 0, stdout: "main\n", stderr: "", stdoutTruncated: false, stderrTruncated: false };
        }
        if (joined.includes("status --porcelain=v1")) {
          return {
            exitCode: 0,
            stdout: `?? a\0?? b\0?? partial${OUTPUT_TRUNCATED_MARKER}tail\0`,
            stderr: "",
            stdoutTruncated: true,
            stderrTruncated: false,
          };
        }
        if (joined.includes("@{upstream}")) {
          return { exitCode: 1, stdout: "", stderr: "", stdoutTruncated: false, stderrTruncated: false };
        }
        return { exitCode: 0, stdout: "", stderr: "", stdoutTruncated: false, stderrTruncated: false };
      },
      dispose(): void {},
    };
    const service = gitService();
    service.useRunner(fake);
    const result = await service.status(workspaceId);
    expect(result.truncated).toBe(true);
    expect(result.entries.map((entry) => entry.path)).toEqual(["a", "b"]);
  });

  it("C5 2001 entries give 2000 and truncated", async () => {
    const repo = await seedRepo(join(workspaces.root, "many"));
    const folder = join(repo, "many");
    await mkdir(folder);
    for (let index = 0; index < 2001; index += 1) {
      await writeFile(join(folder, `f${index}`), "");
    }
    const workspaceId = await workspaces.create(repo);
    const service = gitService();
    const result = await service.status(workspaceId);
    expect(result.entries).toHaveLength(2000);
    expect(result.truncated).toBe(true);
    expect(result.entries.every((entry) => entry.path.startsWith("many/"))).toBe(true);
  });

  it("C5 a command over the time answers 503 and its process is gone", async () => {
    const repo = await seedRepo(join(workspaces.root, "slow"));
    const pidFile = join(repo, "slow.pid");
    const runner = new ManagedGitRunner(commandEnvironment);
    const error = await rejection(
      runner.run(
        [
          "-c",
          `alias.slow=!sh -c 'echo $$ > "${pidFile}"; sleep 5'`,
          "slow",
        ],
        repo,
        { timeoutMs: 300 }
      )
    );
    expect(error).toBeInstanceOf(GitUnavailableError);
    expect(error.code).toBe(503);
    const pid = Number(await waitForFile(pidFile));
    await sleep(100);
    expect(processGone(pid)).toBe(true);
  });

  it("C5 stopping the plugin ends running commands", async () => {
    const repo = await seedRepo(join(workspaces.root, "stop"));
    const pidFile = join(repo, "stop.pid");
    const service = gitService();
    const running = service.gitRunner
      .run(
        [
          "-c",
          `alias.slow=!sh -c 'echo $$ > "${pidFile}"; sleep 5'`,
          "slow",
        ],
        repo,
        { timeoutMs: 10000 }
      )
      .then(
        () => undefined,
        (error: unknown) => error
      );
    const pid = Number(await waitForFile(pidFile));
    service.dispose();
    const error = await running;
    expect(error).toBeInstanceOf(GitUnavailableError);
    expect(error.code).toBe(503);
    await sleep(100);
    expect(processGone(pid)).toBe(true);
  });
});

describe("C8 status reads every kind of entry", () => {
  let workspaces: Workspaces;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("C8 parses untracked folders, spaces, accents, renames, copies, numstat, binary and ahead/behind", async () => {
    const remote = join(workspaces.root, "remote.git");
    git(workspaces.root, "init", "-q", "--bare", remote);
    const repo = await seedRepo(join(workspaces.root, "repo"), {
      "text.txt": "one\ntwo\n",
      "old.txt": "old\n",
      "café file.txt": "accent\n",
      "base.txt": "base\n",
    });
    git(repo, "remote", "add", "origin", remote);
    git(repo, "push", "-q", "-u", "origin", "main");
    const other = join(workspaces.root, "other");
    git(workspaces.root, "clone", "-q", "-b", "main", remote, other);
    git(other, "config", "user.name", "Other");
    git(other, "config", "user.email", "other@example.com");
    await writeFile(join(other, "base.txt"), "base other\n");
    git(other, "add", ".");
    git(other, "commit", "-q", "-m", "other work");
    git(other, "push", "-q", "origin", "main");
    await writeFile(join(repo, "base.txt"), "base local\n");
    git(repo, "add", "base.txt");
    git(repo, "commit", "-q", "-m", "local work");
    git(repo, "fetch", "-q", "origin");

    await mkdir(join(repo, "untracked"));
    await writeFile(join(repo, "untracked", "a.txt"), "a\n");
    await writeFile(join(repo, "untracked", "b.txt"), "b\n");
    await writeFile(join(repo, "café file.txt"), "accent changed\n");
    git(repo, "mv", "old.txt", "new.txt");
    git(repo, "config", "status.renames", "copies");
    git(repo, "config", "diff.renames", "copies");
    await writeFile(join(repo, "copy.txt"), "one\ntwo\n");
    git(repo, "add", "copy.txt");
    await writeFile(join(repo, "text.txt"), "one\nTWO\n");
    await writeFile(join(repo, "bin.dat"), Buffer.from([0, 1, 2, 0, 255]));
    git(repo, "add", "bin.dat");

    const workspaceId = await workspaces.create(repo);
    const service = gitService();
    const status = await service.status(workspaceId);
    expect(status.isRepo).toBe(true);
    expect(status.branch).toBe("main");
    expect(status.upstream).toBe("origin/main");
    expect(status.ahead).toBe(1);
    expect(status.behind).toBe(1);
    expect(status.truncated).toBe(false);
    const byPath = new Map(status.entries.map((entry) => [entry.path, entry]));
    expect(byPath.get("untracked/a.txt")?.xy).toBe("??");
    expect(byPath.get("untracked/b.txt")?.xy).toBe("??");
    expect(byPath.get("café file.txt")?.xy).toBe(" M");
    expect(byPath.get("new.txt")?.xy).toMatch(/^R/);
    expect(byPath.get("new.txt")?.staged).toEqual({ additions: 0, deletions: 0 });
    expect(byPath.get("bin.dat")?.staged).toEqual({ binary: true });
    expect(byPath.get("text.txt")?.unstaged).toEqual({ additions: 1, deletions: 1 });
    expect(byPath.has("copy.txt")).toBe(true);
  });

  it("C8 handles no upstream, no commit yet and no repository", async () => {
    const local = await seedRepo(join(workspaces.root, "local"));
    const noCommitsDir = join(workspaces.root, "unborn");
    await mkdir(noCommitsDir);
    git(noCommitsDir, "init", "-q", "-b", "main");
    await writeFile(join(noCommitsDir, "new.txt"), "x\n");
    const empty = join(workspaces.root, "empty");
    await mkdir(empty);
    const service = gitService();
    const localId = await workspaces.create(local);
    const localStatus = await service.status(localId);
    expect(localStatus.isRepo).toBe(true);
    expect(localStatus.upstream).toBeUndefined();
    expect(localStatus.ahead).toBeUndefined();
    expect(localStatus.behind).toBeUndefined();

    const unbornId = await workspaces.create(noCommitsDir);
    const unborn = await service.status(unbornId);
    expect(unborn.isRepo).toBe(true);
    expect(unborn.branch).toBe("");
    expect(unborn.entries.map((entry) => entry.path)).toEqual(["new.txt"]);

    const emptyId = await workspaces.create(empty);
    const none = await service.status(emptyId);
    expect(none).toEqual({
      isRepo: false,
      entries: [],
      repositories: [],
      truncated: false,
    });
  });
});
