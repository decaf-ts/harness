import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  cleanGitEnv,
  git,
  gitService,
  initWorkspaces,
  seedRepo,
  type Workspaces,
} from "./git-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

/** An executable that leaves a marker when something runs it. */
async function trap(dir: string, name: string): Promise<string> {
  const script = join(dir, `${name}.sh`);
  await writeFile(script, `#!/bin/sh\ntouch "${join(dir, name)}.ran"\nexit 1\n`);
  await chmod(script, 0o755);
  return script;
}

describe("reads run no program named by the repository configuration", () => {
  let workspaces: Workspaces;

  beforeEach(async () => {
    workspaces = await initWorkspaces();
  });

  afterEach(async () => {
    await workspaces.dispose();
  });

  it("does not run the signature program", async () => {
    const repo = await seedRepo(join(workspaces.root, "repo"));
    const signed = git(repo, "cat-file", "commit", "HEAD").replace(
      /\n\n/,
      "\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----\n\n"
    );
    const hash = execFileSync(
      "git",
      ["hash-object", "-t", "commit", "-w", "--stdin"],
      { cwd: repo, env: cleanGitEnv(), input: signed, encoding: "utf8" }
    ).trim();
    git(repo, "update-ref", "HEAD", hash);
    git(repo, "config", "log.showSignature", "true");
    git(repo, "config", "gpg.program", await trap(workspaces.root, "gpg"));
    const workspaceId = await workspaces.create(repo);
    expect(await gitService().logEntries(workspaceId, 5, 0)).toHaveLength(1);
    await gitService().graph(workspaceId, 5, undefined);
    await gitService().commitDiff(workspaceId, hash);
    expect(existsSync(join(workspaces.root, "gpg.ran"))).toBe(false);
  });

  it("does not run a merge driver to show a merge commit", async () => {
    const repo = await seedRepo(join(workspaces.root, "repo"), {
      "a.txt": "base\n",
    });
    git(repo, "checkout", "-q", "-b", "side");
    await writeFile(join(repo, "a.txt"), "side\n");
    git(repo, "commit", "-q", "-am", "side");
    git(repo, "checkout", "-q", "main");
    await writeFile(join(repo, "a.txt"), "main\n");
    git(repo, "commit", "-q", "-am", "main");
    expect(() => git(repo, "merge", "side")).toThrow();
    await writeFile(join(repo, "a.txt"), "both\n");
    git(repo, "commit", "-q", "-am", "merge");
    const hash = git(repo, "rev-parse", "HEAD").trim();
    const driver = await trap(workspaces.root, "merge");
    git(repo, "config", "merge.trap.driver", driver);
    git(repo, "config", "log.diffMerges", "remerge");
    await mkdir(join(repo, ".git", "info"), { recursive: true });
    await writeFile(join(repo, ".git", "info", "attributes"), "* merge=trap\n");
    const workspaceId = await workspaces.create(repo);
    expect((await gitService().commitDiff(workspaceId, hash)).diff).toContain(
      "+both"
    );
    expect(existsSync(join(workspaces.root, "merge.ran"))).toBe(false);
  });

  it("does not fetch the missing objects of a partial clone", async () => {
    const origin = await seedRepo(join(workspaces.root, "origin"), {
      "a.txt": "one\n",
    });
    git(origin, "config", "uploadpack.allowFilter", "true");
    await writeFile(join(origin, "a.txt"), "two\n");
    git(origin, "commit", "-q", "-am", "second");
    const clone = join(workspaces.root, "clone");
    git(workspaces.root, "clone", "-q", "--filter=blob:none", `file://${origin}`, clone);
    const repo = await realpath(clone);
    git(repo, "config", "remote.origin.url", "ssh://unreachable.invalid/repo");
    git(repo, "config", "core.sshCommand", await trap(workspaces.root, "ssh"));
    const workspaceId = await workspaces.create(repo);
    const first = git(repo, "rev-list", "--max-parents=0", "HEAD").trim();
    expect(
      (await gitService().show(workspaceId, first, "a.txt")).content
    ).toBeNull();
    await expect(gitService().commitDiff(workspaceId, first)).rejects.toThrow();
    expect(existsSync(join(workspaces.root, "ssh.ran"))).toBe(false);
  });
});
