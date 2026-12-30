import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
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
import type { GitPullRequestService } from "../../../../plugins/git/src/backend/services/GitPullRequestService";
import "../../../../plugins/git/src/backend/services/GitPullRequestService";
import {
  configureGitEnvironment,
  type GitRunOptions,
  type GitRunResult,
  type GitRunner,
} from "../../../../plugins/git/src/backend/git-runner";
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
  resetService("harness-git-pull-request");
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
  const pullRequests = Service.get<GitPullRequestService>(
    "harness-git-pull-request"
  );
  pullRequests.configureEnvironment(commandEnvironment);
  pullRequests.resetRunner();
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

export function pullRequestService(): GitPullRequestService {
  return Service.get<GitPullRequestService>("harness-git-pull-request");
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

/** The GitHub address the test configuration carries; the push wrapper rewrites it to the bare folder. */
export const GITHUB_REMOTE_URL = "https://github.com/o/r.git";

/** One scripted answer of the false `gh`. */
export interface GhAnswer {
  exit?: number;
  stdout?: string;
  stderr?: string;
  delayMs?: number;
}

/** One recorded call of the false `gh`. */
export interface GhCall {
  argv: string[];
  stdin: string;
  env: string[];
  cwd: string;
  pid: number;
}

/** The false `gh` installed in front of `PATH` by one test. */
export interface FakeGh {
  readonly dir: string;
  setAnswers(answers: GhAnswer[]): Promise<void>;
  calls(): Promise<GhCall[]>;
  dispose(): Promise<void>;
}

const FAKE_GH_SCRIPT = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const dir = process.env.FAKE_GH_DIR;
let stdin = "";
try { stdin = fs.readFileSync(0, "utf8"); } catch {}
fs.appendFileSync(path.join(dir, "calls.jsonl"), JSON.stringify({
  argv: process.argv.slice(2),
  stdin,
  env: Object.keys(process.env),
  cwd: process.cwd(),
  pid: process.pid,
}) + "\\n");
let plan = { answers: [{ exit: 0, stdout: "" }] };
try { plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8")); } catch {}
const counterFile = path.join(dir, "counter");
let index = 0;
try { index = Number(fs.readFileSync(counterFile, "utf8")) || 0; } catch {}
fs.writeFileSync(counterFile, String(index + 1));
const answers = plan.answers && plan.answers.length ? plan.answers : [{ exit: 0, stdout: "" }];
const answer = answers[Math.min(index, answers.length - 1)];
const finish = () => {
  if (answer.stdout) process.stdout.write(answer.stdout);
  if (answer.stderr) process.stderr.write(answer.stderr);
  process.exit(answer.exit ?? 0);
};
if (answer.delayMs) setTimeout(finish, answer.delayMs);
else finish();
`;

/**
 * Install a false `gh` script that goes first in `PATH` and an empty `GH_CONFIG_DIR`.
 * The script records its arguments, standard input, environment names, folder and
 * pid, and answers from the plan file. Restores `PATH` and `GH_CONFIG_DIR` on dispose.
 */
export async function installFakeGh(answers: GhAnswer[] = []): Promise<FakeGh> {
  const dir = await mkdtemp(join(tmpdir(), "harness-fake-gh-"));
  const bin = join(dir, "bin");
  const config = join(dir, "config");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(bin, { recursive: true });
  await mkdir(config, { recursive: true });
  const script = join(bin, "gh");
  await writeFile(script, FAKE_GH_SCRIPT, "utf8");
  await chmod(script, 0o755);
  const savedPath = process.env.PATH;
  const savedConfig = process.env.GH_CONFIG_DIR;
  process.env.PATH = `${bin}:${savedPath ?? ""}`;
  process.env.GH_CONFIG_DIR = config;
  process.env.FAKE_GH_DIR = dir;
  const planFile = join(dir, "plan.json");
  const recordFile = join(dir, "calls.jsonl");
  const setAnswers = async (next: GhAnswer[]): Promise<void> => {
    await writeFile(planFile, JSON.stringify({ answers: next }), "utf8");
    await writeFile(join(dir, "counter"), "0", "utf8");
    if (existsSync(recordFile)) await rm(recordFile, { force: true });
  };
  await setAnswers(answers);
  return {
    dir,
    setAnswers,
    async calls(): Promise<GhCall[]> {
      if (!existsSync(recordFile)) return [];
      const text = await readFile(recordFile, "utf8");
      return text
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line) as GhCall);
    },
    async dispose(): Promise<void> {
      if (savedPath === undefined) delete process.env.PATH;
      else process.env.PATH = savedPath;
      if (savedConfig === undefined) delete process.env.GH_CONFIG_DIR;
      else process.env.GH_CONFIG_DIR = savedConfig;
      delete process.env.FAKE_GH_DIR;
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/**
 * Point `PATH` at a folder holding only a link to `git`, so no `gh` can start.
 * Restores `PATH` on dispose.
 */
export async function installGitOnlyPath(): Promise<{ dispose(): Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "harness-git-only-"));
  let gitPath: string | undefined;
  for (const entry of (process.env.PATH ?? "").split(":")) {
    const candidate = join(entry, "git");
    if (existsSync(candidate)) {
      gitPath = candidate;
      break;
    }
  }
  if (gitPath === undefined) throw new Error("git not found on PATH");
  await symlink(gitPath, join(dir, "git"));
  const savedPath = process.env.PATH;
  process.env.PATH = dir;
  return {
    async dispose(): Promise<void> {
      if (savedPath === undefined) delete process.env.PATH;
      else process.env.PATH = savedPath;
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/**
 * Git runner wrapper for pull-request tests: it records every call, refuses
 * `fetch`, `pull` and `ls-remote`, and on `push` rewrites the GitHub address
 * onto the bare repository beside the test through `pushInsteadOf` with only
 * the file protocol allowed.
 */
export function pushWrappedRunner(
  bare: string,
  original: GitRunner,
  extras: {
    onCall?: (argv: readonly string[]) => Promise<void> | void;
    pushResult?: (argv: readonly string[]) => Promise<GitRunResult | undefined> | GitRunResult | undefined;
  } = {}
): GitRunner & { calls: string[][]; pushOptions: GitRunOptions[] } {
  const calls: string[][] = [];
  const pushOptions: GitRunOptions[] = [];
  return {
    calls,
    pushOptions,
    async run(
      argv: readonly string[],
      cwd: string,
      options: GitRunOptions = {}
    ): Promise<GitRunResult> {
      calls.push([...argv]);
      await extras.onCall?.(argv);
      const program = argv[0] ?? "";
      if (program === "fetch" || program === "pull" || program === "ls-remote") {
        throw new Error(`the test runner refuses ${program}`);
      }
      if (program === "push") {
        pushOptions.push(options);
        const forced = await extras.pushResult?.(argv);
        if (forced !== undefined) return forced;
        return original.run(
          [
            "-c",
            `url.${bare}.pushInsteadOf=${GITHUB_REMOTE_URL}`,
            "-c",
            "protocol.allow=never",
            "-c",
            "protocol.file.allow=always",
            ...argv,
          ],
          cwd,
          options
        );
      }
      return original.run(argv, cwd, options);
    },
    dispose(): void {
      original.dispose();
    },
  };
}

