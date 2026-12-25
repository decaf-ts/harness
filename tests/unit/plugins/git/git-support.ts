import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { clearRepoRootsCache } from "../../../../plugins/git/src/backend/workspace-gate";
import type { GitRepositoryService } from "../../../../plugins/git/src/backend/services/GitRepositoryService";
import "../../../../plugins/git/src/backend/services/GitRepositoryService";
import "../../../../plugins/git/src/backend/services/GitBranchService";
import { configureGitEnvironment } from "../../../../plugins/git/src/backend/git-runner";
import { commandEnvironment } from "../../../../src/backend/core/tools/childEnvironment";

export function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  return env;
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    env: cleanGitEnv(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function resetService(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

export interface Workspaces {
  root: string;
  registry: WorkspaceRegistry;
  create(path: string): Promise<string>;
  dispose(): Promise<void>;
}

export async function initWorkspaces(): Promise<Workspaces> {
  configureGitEnvironment(commandEnvironment);
  resetService("harness-workspace-registry");
  resetService("harness-git-repository");
  resetService("harness-git-settings");
  clearRepoRootsCache();
  const root = await mkdtemp(join(tmpdir(), "harness-git-unit-"));
  const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
  await registry.initialize(
    {},
    {
      adapter: "ram",
      alias: `harness-git-unit-${randomUUID()}`,
      watch: false,
      allowedRoots: [root],
    }
  );
  const repository = Service.get<GitRepositoryService>("harness-git-repository");
  repository.configureEnvironment(commandEnvironment);
  repository.resetRunner();
  const branch = Service.get<
    import("../../../../plugins/git/src/backend/services/GitBranchService").GitBranchService
  >("harness-git-branch");
  branch.configureEnvironment(commandEnvironment);
  branch.resetRunner();
  return {
    root,
    registry,
    async create(path: string): Promise<string> {
      const created = await registry.create({
        path: await realpath(path),
        title: "Git test workspace",
      });
      return created.workspace.workspaceId;
    },
    async dispose(): Promise<void> {
      await registry.dispose();
      resetService("harness-workspace-registry");
      clearRepoRootsCache();
      await rm(root, { recursive: true, force: true });
    },
  };
}

export function gitService(): GitRepositoryService {
  return Service.get<GitRepositoryService>("harness-git-repository");
}

export async function seedRepo(
  dir: string,
  files: Record<string, string> = { "README.md": "hello\n" }
): Promise<string> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  await mkdir(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "Test");
  git(dir, "config", "user.email", "test@example.com");
  for (const [path, content] of Object.entries(files)) {
    await writeFile(join(dir, path), content);
  }
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "initial");
  return (await realpath(dir));
}
