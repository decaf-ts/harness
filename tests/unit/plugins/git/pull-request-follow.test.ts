import "reflect-metadata";
import { existsSync, writeFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { describe, it, expect } from "vitest";
import type { GitTaskDeliveryService } from "../../../../plugins/git/src/backend/services/GitTaskDeliveryService";
import "../../../../plugins/git/src/backend/services/GitTaskDeliveryService";
import "../../../../plugins/git/src/backend/services/GitBranchService";
import "../../../../plugins/git/src/backend/services/GitSettingsService";
import {
  ManagedGitRunner,
  type GitRunOptions,
  type GitRunResult,
  type GitRunner,
} from "../../../../plugins/git/src/backend/git-runner";
import type {
  GhRunOptions,
  GhRunner,
} from "../../../../plugins/git/src/backend/gh-runner";
import { commandEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import type { TaskPullRequest } from "../../../../plugins/git/src/shared/contracts";
import {
  GITHUB_REMOTE_URL,
  git,
  gitService,
  initWorkspaces,
  installFakeGh,
  installGitOnlyPath,
  pullRequestService,
  pushWrappedRunner,
  resetService,
  seedRepo,
  type FakeGh,
  type GhAnswer,
  type Workspaces,
} from "./git-support";

type Json = Record<string, unknown>;

interface Ctx {
  workspaces: Workspaces;
  gh: FakeGh;
}

function stateAnswer(pullRequest: Json | null = {}): GhAnswer {
  return {
    exit: 0,
    stdout: JSON.stringify({
      data: { repository: { pullRequest } },
    }),
  };
}

function contextNode(overrides: Json = {}): Json {
  return {
    __typename: "CheckRun",
    databaseId: 7,
    name: "test",
    status: "COMPLETED",
    conclusion: "SUCCESS",
    startedAt: "2026-12-29T10:00:00Z",
    detailsUrl: "https://github.com/o/r/actions/runs/1/job/7",
    checkSuite: { app: { slug: "github-actions" } },
    workflowRun: { workflow: { name: "CI" } },
    ...overrides,
  };
}

function pullRequestNode(overrides: Json = {}): Json {
  return {
    number: 42,
    url: "https://github.com/o/r/pull/42",
    state: "OPEN",
    mergeable: "MERGEABLE",
    reviewDecision: null,
    headRefOid: "a".repeat(40),
    baseRefName: "main",
    author: { login: "alice" },
    mergeCommit: null,
    reviews: { nodes: [] },
    comments: { nodes: [] },
    reviewThreads: { nodes: [] },
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: {
              contexts: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [],
              },
            },
          },
        },
      ],
    },
    ...overrides,
  };
}

function withChecks(
  nodes: Json[],
  pageInfo: Json = {}
): Json {
  return pullRequestNode({
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: {
              contexts: {
                pageInfo: { hasNextPage: false, endCursor: null, ...pageInfo },
                nodes,
              },
            },
          },
        },
      ],
    },
  });
}

const ref: TaskPullRequest = {
  host: "github.com",
  repository: "o/r",
  number: 42,
  url: "https://github.com/o/r/pull/42",
};

async function setup(answers: GhAnswer[] = []): Promise<Ctx> {
  const workspaces = await initWorkspaces();
  const gh = await installFakeGh(answers);
  return { workspaces, gh };
}

async function teardown(ctx: Ctx): Promise<void> {
  await ctx.gh.dispose();
  await ctx.workspaces.dispose();
}

function writeCommit(
  repo: string,
  file: string,
  content: string,
  subject: string
): string {
  writeFileSync(join(repo, file), content);
  git(repo, "add", file);
  git(repo, "commit", "-q", "-m", subject);
  return git(repo, "rev-parse", "HEAD").trim();
}

const WRITE_REFS = "refs/heads/feature/x";

/** Git runner that rewrites the GitHub address onto the bare repository for `fetch` only. */
function fetchWrappedRunner(bare: string, original: GitRunner): GitRunner {
  return {
    async run(argv, cwd, options: GitRunOptions = {}) {
      if (argv[0] === "fetch") {
        return original.run(
          [
            "-c",
            `url.${bare}.insteadOf=${GITHUB_REMOTE_URL}`,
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

/** A task delivery service whose fetches come from the bare repository. */
function deliveryFor(bare: string): GitTaskDeliveryService {
  resetService("harness-git-task-delivery");
  const delivery = Service.get<GitTaskDeliveryService>(
    "harness-git-task-delivery"
  );
  delivery.configureEnvironment(commandEnvironment);
  delivery.useRunner(
    fetchWrappedRunner(bare, new ManagedGitRunner(commandEnvironment))
  );
  return delivery;
}

async function bareRepo(ctx: Ctx, name: string): Promise<{
  repo: string;
  bare: string;
  main: string;
  workspaceId: string;
}> {
  const bare = join(ctx.workspaces.root, `${name}.git`);
  git(ctx.workspaces.root, "init", "-q", "--bare", bare);
  const repo = await seedRepo(join(ctx.workspaces.root, name), { "a.txt": "base\n" });
  git(repo, "remote", "add", "origin", GITHUB_REMOTE_URL);
    const main = git(repo, "rev-parse", "HEAD").trim();
  git(repo, "push", "-q", bare, "main:refs/heads/main");
  git(repo, "checkout", "-q", "-b", "feature/x");
  const workspaceId = await ctx.workspaces.create(repo);
  return { repo, bare, main, workspaceId };
}

/** A commit of somebody else on the remote branch `branch` (built on `from`). */
function remoteCommit(
  repo: string,
  bare: string,
  branch: string,
  file: string,
  content: string,
  subject: string,
  from = "main"
): string {
  git(repo, "checkout", "-q", "-b", "remote-writer", from);
  const oid = writeCommit(repo, file, content, subject);
  git(repo, "push", "-q", bare, `remote-writer:refs/heads/${branch}`);
  git(repo, "checkout", "-q", "feature/x");
  git(repo, "branch", "-q", "-D", "remote-writer");
  return oid;
}

function graphAnswer(options: {
  main: string;
  remoteHead?: string | null;
  existing?: boolean;
  number?: number;
}): GhAnswer {
  const number = options.number ?? 12;
  return {
    exit: 0,
    stdout: JSON.stringify({
      data: {
        repository: {
          nameWithOwner: "o/r",
          defaultBranchRef: { name: "main", target: { oid: options.main } },
          typedBaseRef: { target: { oid: options.main } },
          headRef: { target: { oid: options.remoteHead ?? null } },
          pullRequestTemplates: [],
          pullRequests: {
            nodes:
              options.existing === false
                ? []
                : [
                    {
                      number,
                      url: `https://github.com/o/r/pull/${number}`,
                      headRefName: "feature/x",
                      headRepository: { nameWithOwner: "o/r" },
                    },
                  ],
          },
          parent: null,
        },
      },
    }),
  };
}

const updateRef: TaskPullRequest = {
  host: "github.com",
  repository: "o/r",
  number: 12,
  url: "https://github.com/o/r/pull/12",
};

async function updateSetup(
  name: string,
  options: { remoteHead?: string | null; existing?: boolean; number?: number } = {}
): Promise<{
  ctx: Ctx;
  repo: string;
  bare: string;
  main: string;
  head: string;
  workspaceId: string;
  wrapper: ReturnType<typeof pushWrappedRunner>;
}> {
  const ctx = await setup();
  const repo = await bareRepo(ctx, name);
  const head = writeCommit(repo.repo, "b.txt", "b\n", "feat: b");
  const wrapper = pushWrappedRunner(repo.bare, gitService().gitRunner);
  gitService().useRunner(wrapper);
  await ctx.gh.setAnswers([
    graphAnswer({
      main: repo.main,
      remoteHead: options.remoteHead === undefined ? null : options.remoteHead,
      ...(options.existing !== undefined ? { existing: options.existing } : {}),
      ...(options.number !== undefined ? { number: options.number } : {}),
    }),
  ]);
  return {
    ctx,
    repo: repo.repo,
    bare: repo.bare,
    main: repo.main,
    head,
    workspaceId: repo.workspaceId,
    wrapper,
  };
}

describe("pull-request state and log through gh (unit)", () => {
  it("asks by number, with host and repository, and never by the folder", async () => {
    const ctx = await setup([stateAnswer(pullRequestNode())]);
    try {
      const result = await pullRequestService().state(ref);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.state.number).toBe(42);
        expect(result.state.state).toBe("open");
        expect(result.state.head).toBe("a".repeat(40));
        expect(result.state.base).toBe("main");
      }
      const calls = await ctx.gh.calls();
      expect(calls).toHaveLength(1);
      expect(calls[0]!.argv).toEqual([
        "api",
        "--hostname",
        "github.com",
        "graphql",
        "--input",
        "-",
      ]);
      expect(calls[0]!.cwd).toBe(homedir());
      const body = JSON.parse(calls[0]!.stdin) as {
        query: string;
        variables: Record<string, unknown>;
      };
      expect(body.query).toContain("pullRequest(number: $number)");
      expect(body.variables).toEqual({
        owner: "o",
        name: "r",
        number: 42,
        after: null,
      });
      for (const arg of calls[0]!.argv) {
        expect(arg).not.toContain(ctx.workspaces.root);
      }
    } finally {
      await teardown(ctx);
    }
  });

  it("joins the pages of the checks", async () => {
    const ctx = await setup([
      stateAnswer(
        withChecks(
          [
            contextNode({
              name: "test",
              conclusion: "FAILURE",
              startedAt: "2026-12-29T10:00:00Z",
            }),
            contextNode({
              name: "lint",
              conclusion: "SUCCESS",
              startedAt: "2026-12-29T10:00:00Z",
            }),
          ],
          { hasNextPage: true, endCursor: "cursor-a" }
        )
      ),
      stateAnswer(
        withChecks(
          [
            contextNode({
              name: "test",
              conclusion: "SUCCESS",
              startedAt: "2026-12-29T10:05:00Z",
            }),
            contextNode({
              name: "docs",
              conclusion: "FAILURE",
              startedAt: "2026-12-29T10:06:00Z",
            }),
          ],
          { hasNextPage: false, endCursor: null }
        )
      ),
    ]);
    try {
      const result = await pullRequestService().state(ref);
      expect(result.ok).toBe(true);
      if (result.ok) {
        const checks = result.state.checks.map((check) => ({
          name: check.name,
          result: check.result,
        }));
        expect(checks).toEqual([
          { name: "test", result: "pass" },
          { name: "lint", result: "pass" },
          { name: "docs", result: "fail" },
        ]);
      }
      const calls = await ctx.gh.calls();
      expect(calls).toHaveLength(2);
      const second = JSON.parse(calls[1]!.stdin) as {
        variables: Record<string, unknown>;
      };
      expect(second.variables["after"]).toBe("cursor-a");
    } finally {
      await teardown(ctx);
    }

    // at most five pages
    const many = await setup(
      [1, 2, 3, 4, 5, 6].map((page) =>
        stateAnswer(
          withChecks(
            [
              contextNode({
                name: `check-${page}`,
                startedAt: `2026-12-29T10:0${page}:00Z`,
              }),
            ],
            { hasNextPage: true, endCursor: `cursor-${page}` }
          )
        )
      )
    );
    try {
      const result = await pullRequestService().state(ref);
      expect(result.ok).toBe(true);
      const calls = await many.gh.calls();
      expect(calls).toHaveLength(5);
    } finally {
      await teardown(many);
    }
  });

  it("each problem has its code and no text of the program", async () => {
    const ctx = await setup();
    try {
      // signed out by code 4
      await ctx.gh.setAnswers([
        { exit: 4, stderr: "gh auth login required for host" },
      ]);
      expect(await pullRequestService().state(ref)).toEqual({
        ok: false,
        reason: "signed-out",
      });

      // signed out by the words
      await ctx.gh.setAnswers([
        { exit: 1, stderr: "HTTP 401: Bad credentials (https://api.github.com/graphql)" },
      ]);
      expect(await pullRequestService().state(ref)).toEqual({
        ok: false,
        reason: "signed-out",
      });

      // unreachable
      await ctx.gh.setAnswers([
        { exit: 1, stderr: "HTTP 500: Internal Server Error secret-detail" },
      ]);
      const unreachable = await pullRequestService().state(ref);
      expect(unreachable).toEqual({ ok: false, reason: "unreachable" });
      expect(JSON.stringify(unreachable)).not.toContain("secret-detail");
      expect(JSON.stringify(unreachable)).not.toContain("HTTP");

      // not found by code and by a null pull request
      await ctx.gh.setAnswers([
        {
          exit: 1,
          stdout: JSON.stringify({
            errors: [
              {
                type: "NOT_FOUND",
                path: ["repository"],
                message: "Could not resolve to a Repository with the name 'o/r'.",
              },
            ],
          }),
        },
      ]);
      expect(await pullRequestService().state(ref)).toEqual({
        ok: false,
        reason: "not-found",
      });
      await ctx.gh.setAnswers([
        {
          exit: 0,
          stdout: JSON.stringify({ data: { repository: { pullRequest: null } } }),
        },
      ]);
      expect(await pullRequestService().state(ref)).toEqual({
        ok: false,
        reason: "not-found",
      });

      // a host that is not GitHub's asks auth status first
      await ctx.gh.setAnswers([
        { exit: 1, stderr: "You are not logged into git.example.test" },
      ]);
      expect(
        await pullRequestService().state({
          ...ref,
          host: "git.example.test",
          url: "https://git.example.test/o/r/pull/42",
        })
      ).toEqual({ ok: false, reason: "unreachable" });
      const calls = await ctx.gh.calls();
      expect(calls).toHaveLength(1);
      expect(calls[0]!.argv).toEqual([
        "auth",
        "status",
        "--hostname",
        "git.example.test",
      ]);

      // no program
      const onlyGit = await installGitOnlyPath();
      try {
        expect(await pullRequestService().state(ref)).toEqual({
          ok: false,
          reason: "no-program",
        });
      } finally {
        await onlyGit.dispose();
      }
    } finally {
      await teardown(ctx);
    }
  });

  it("the log is the last 20 lines, asked once for each job", async () => {
    const lines = ["line-1", "line-2"];
    for (let index = 3; index <= 24; index += 1) lines.push(`line-${index}`);
    lines.push("x".repeat(600));
    const ctx = await setup([{ exit: 0, stdout: `${lines.join("\n")}\n` }]);
    try {
      const first = await pullRequestService().jobLog(ref, "77");
      expect(first).toBeDefined();
      const out = (first ?? "").split("\n");
      expect(out).toHaveLength(20);
      expect(out[0]).toBe("line-6");
      expect(out[19]).toHaveLength(500);
      expect(out[19]).toBe("x".repeat(500));
      const again = await pullRequestService().jobLog(ref, "77");
      expect(again).toBe(first);
      const calls = await ctx.gh.calls();
      expect(calls).toHaveLength(1);
      expect(calls[0]!.argv).toEqual([
        "run",
        "view",
        "--job",
        "77",
        "--log-failed",
        "-R",
        "github.com/o/r",
      ]);

      await ctx.gh.setAnswers([{ exit: 1, stderr: "no such job" }]);
      expect(await pullRequestService().jobLog(ref, "78")).toBeUndefined();
      await ctx.gh.setAnswers([{ exit: 0, stdout: "   \n" }]);
      expect(await pullRequestService().jobLog(ref, "79")).toBeUndefined();
    } finally {
      await teardown(ctx);
    }
  });

  it("a job that is not a number is never asked", async () => {
    const ctx = await setup([{ exit: 0, stdout: "lines" }]);
    try {
      for (const job of ["abc", "12x", "", "-1", "1; rm -rf /", " 12"]) {
        expect(await pullRequestService().jobLog(ref, job)).toBeUndefined();
      }
      expect(await ctx.gh.calls()).toHaveLength(0);
    } finally {
      await teardown(ctx);
    }
  });
});

describe("pull-request update against the site (unit)", () => {
  it("sends the head and says that it pushed", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "update-push");
      const previous = writeCommit(base.repo, "b.txt", "b\n", "feat: b");
      const wrapper = pushWrappedRunner(base.bare, gitService().gitRunner);
      gitService().useRunner(wrapper);
      await ctx.gh.setAnswers([
        graphAnswer({ main: base.main, remoteHead: base.main }),
      ]);
      const result = await pullRequestService().update(
        base.workspaceId,
        updateRef,
        { worktree: base.repo, base: "main" }
      );
      expect(result).toEqual({ ok: true, head: previous, pushed: true });
      expect(
        git(base.bare, "rev-parse", "refs/heads/feature/x").trim()
      ).toBe(previous);
      const pushCall = wrapper.calls.find((argv) => argv[0] === "push");
      expect(pushCall).toBeDefined();
      expect(pushCall).toEqual([
        "push",
        "--porcelain",
        "--no-follow-tags",
        "--recurse-submodules=no",
        "origin",
        `${previous}:refs/heads/feature/x`,
      ]);
      expect(pushCall).not.toContain("--force");
      expect(pushCall!.some((arg) => arg.startsWith("+"))).toBe(false);
    } finally {
      await teardown(ctx);
    }
  });

  it("the same head pushes nothing", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "update-same");
      const head = writeCommit(base.repo, "b.txt", "b\n", "feat: b");
      const wrapper = pushWrappedRunner(base.bare, gitService().gitRunner);
      gitService().useRunner(wrapper);
      await ctx.gh.setAnswers([
        graphAnswer({ main: base.main, remoteHead: head }),
      ]);
      const result = await pullRequestService().update(
        base.workspaceId,
        updateRef,
        { worktree: base.repo, base: "main" }
      );
      expect(result).toEqual({ ok: true, head, pushed: false });
      expect(wrapper.calls.filter((argv) => argv[0] === "push")).toHaveLength(0);
      expect(
        git(base.bare, "for-each-ref", "--format=%(refname)").trim().split("\n")
      ).toEqual(["refs/heads/main"]);
    } finally {
      await teardown(ctx);
    }
  });

  it("commits of somebody else give behind, and the site keeps them", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "update-behind");
      const mine = writeCommit(base.repo, "b.txt", "mine\n", "my work");
      git(base.repo, "push", "-q", base.bare, "feature/x:refs/heads/feature/x");
      const theirs = remoteCommit(
        base.repo,
        base.bare,
        "feature/x",
        "theirs.txt",
        "theirs\n",
        "their work"
      , "feature/x");
      const wrapper = pushWrappedRunner(base.bare, gitService().gitRunner);
      gitService().useRunner(wrapper);
      await ctx.gh.setAnswers([
        graphAnswer({ main: base.main, remoteHead: theirs }),
      ]);
      const result = await pullRequestService().update(
        base.workspaceId,
        updateRef,
        { worktree: base.repo, base: "main" }
      );
      expect(result).toEqual({ ok: false, reason: "behind", detail: "behind" });
      expect(wrapper.calls.filter((argv) => argv[0] === "push")).toHaveLength(0);
      expect(git(base.bare, "rev-parse", "refs/heads/feature/x").trim()).toBe(
        theirs
      );
      expect(git(base.repo, "rev-parse", "HEAD").trim()).toBe(mine);
    } finally {
      await teardown(ctx);
    }
  });

  it("a merged one gives ended", async () => {
    const ended = await updateSetup("update-merged", { existing: false });
    try {
      const result = await pullRequestService().update(
        ended.workspaceId,
        updateRef,
        { worktree: ended.repo, base: "main" }
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("ended");
      expect(
        ended.wrapper.calls.filter((argv) => argv[0] === "push")
      ).toHaveLength(0);
    } finally {
      await teardown(ended.ctx);
    }

    const other = await updateSetup("update-other-number", { number: 99 });
    try {
      const result = await pullRequestService().update(
        other.workspaceId,
        updateRef,
        { worktree: other.repo, base: "main" }
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("ended");
    } finally {
      await teardown(other.ctx);
    }
  });

  it("answers a base that is not a valid branch name", async () => {
    const s = await updateSetup("update-invalid-base");
    try {
      const result = await pullRequestService().update(
        s.workspaceId,
        updateRef,
        { worktree: s.repo, base: "-bad" }
      );
      expect(result).toEqual({
        ok: false,
        reason: "refused",
        detail: "The base is not a valid branch name",
      });
    } finally {
      await teardown(s.ctx);
    }
  });

  it("shares the queue of the confirmation", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "update-queue");
      const head = writeCommit(base.repo, "b.txt", "b\n", "feat: b");
      const wrapper = pushWrappedRunner(base.bare, gitService().gitRunner);
      gitService().useRunner(wrapper);
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const calls: string[] = [];
      let graphCount = 0;
      const runner: GhRunner = {
        async run(
          argv: readonly string[],
          _options: GhRunOptions = {}
        ): Promise<GitRunResult> {
          if (argv.includes("graphql")) {
            calls.push("graphql");
            graphCount += 1;
            const answer =
              graphCount === 1
                ? graphAnswer({
                    main: base.main,
                    remoteHead: null,
                    existing: false,
                  })
                : graphAnswer({ main: base.main, remoteHead: head });
            return {
              exitCode: 0,
              stdout: answer.stdout ?? "",
              stderr: "",
              stdoutTruncated: false,
              stderrTruncated: false,
            };
          }
          calls.push(argv.join(" "));
          await gate;
          return {
            exitCode: 0,
            stdout: JSON.stringify({
              number: 12,
              html_url: "https://github.com/o/r/pull/12",
            }),
            stderr: "",
            stdoutTruncated: false,
            stderrTruncated: false,
          };
        },
        dispose(): void {
          // the test keeps the runner.
        },
      };
      pullRequestService().useGhRunner(runner);
      const creating = pullRequestService().create(
        base.workspaceId,
        {
          host: "github.com",
          remote: "origin",
          repository: "o/r",
          baseRepository: "o/r",
          branch: "feature/x",
          base: "main",
          head,
          remoteHead: null,
          title: "A title",
          description: "A description",
          draft: false,
        },
        { repo: base.repo, worktree: base.repo }
      );
      for (let index = 0; index < 300 && calls.length < 2; index += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(calls).toHaveLength(2);
      const updating = pullRequestService().update(
        base.workspaceId,
        updateRef,
        { worktree: base.repo, base: "main" }
      );
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(calls).toHaveLength(2);
      release();
      expect((await creating).ok).toBe(true);
      expect(await updating).toEqual({ ok: true, head, pushed: false });
      expect(calls[2]).toBe("graphql");
    } finally {
      await teardown(ctx);
    }
  });
});

describe("bring against a real repository (unit)", () => {
  it("brings a branch by a fast-forward", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "bring-ff");
      const c1 = writeCommit(base.repo, "b.txt", "b\n", "c1");
      git(base.repo, "push", "-q", base.bare, `${WRITE_REFS}:refs/heads/feature/x`);
      const c2 = remoteCommit(base.repo, base.bare, "feature/x", "c.txt", "c\n", "c2", "feature/x");
      const countBefore = git(base.repo, "rev-list", "--count", "HEAD").trim();
      const delivery = deliveryFor(base.bare);
      const result = await delivery.bring({
        path: base.repo,
        branch: "feature/x",
        from: "branch",
        base: "main",
        ref,
      });
      delivery.dispose();
      expect(result).toEqual({ ok: true, changed: true });
      expect(git(base.repo, "rev-parse", "HEAD").trim()).toBe(c2);
      expect(git(base.repo, "rev-parse", "HEAD^").trim()).toBe(c1);
      expect(git(base.repo, "rev-list", "--count", "HEAD").trim()).toBe(
        String(Number(countBefore) + 1)
      );
      expect(git(base.repo, "rev-list", "--merges", "--count", "HEAD").trim()).toBe(
        "0"
      );
    } finally {
      await teardown(ctx);
    }
  });

  it("only ahead changes nothing in a copy with commits or changes of its own", async () => {
    const ctx = await setup();
    try {
      // commits of its own
      const own = await bareRepo(ctx, "bring-own-commits");
      writeCommit(own.repo, "b.txt", "b\n", "c1");
      const mine = writeCommit(own.repo, "c.txt", "mine\n", "my work");
      const theirs = remoteCommit(
        own.repo,
        own.bare,
        "feature/x",
        "theirs.txt",
        "theirs\n",
        "their work"
      );
      const delivery = deliveryFor(own.bare);
      const first = await delivery.bring({
        path: own.repo,
        branch: "feature/x",
        from: "branch",
        base: "main",
        ref,
        onlyAhead: true,
      });
      delivery.dispose();
      expect(first.ok).toBe(false);
      if (!first.ok && first.reason !== "conflict") {
        expect(first.reason).toBe("failed");
        expect(first.detail).toContain("commits of its own");
      }
      expect(git(own.repo, "rev-parse", "HEAD").trim()).toBe(mine);
      expect(git(own.bare, "rev-parse", "refs/heads/feature/x").trim()).toBe(theirs);
      expect(git(own.repo, "status", "--porcelain").trim()).toBe("");

      // changes of its own in the file the branch changes
      const dirty = await bareRepo(ctx, "bring-own-changes");
      const c0 = writeCommit(dirty.repo, "b.txt", "b\n", "c1");
      git(dirty.repo, "push", "-q", dirty.bare, `${WRITE_REFS}:refs/heads/feature/x`);
      remoteCommit(
        dirty.repo,
        dirty.bare,
        "feature/x",
        "a.txt",
        "remote\n",
        "remote change",
        "feature/x"
      );
      writeFile(join(dirty.repo, "a.txt"), "mine\n", "utf8");
      const dirtyDelivery = deliveryFor(dirty.bare);
      const second = await dirtyDelivery.bring({
        path: dirty.repo,
        branch: "feature/x",
        from: "branch",
        base: "main",
        ref,
        onlyAhead: true,
      });
      dirtyDelivery.dispose();
      expect(second.ok).toBe(false);
      if (!second.ok && second.reason !== "conflict") {
        expect(second.reason).toBe("failed");
      }
      expect(git(dirty.repo, "rev-parse", "HEAD").trim()).toBe(c0);
      expect(git(dirty.repo, "status", "--porcelain").trim()).toBe("M a.txt");
      expect(await readFile(join(dirty.repo, "a.txt"), "utf8")).toBe("mine\n");
    } finally {
      await teardown(ctx);
    }
  });

  it("brings the base with a merge commit", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "bring-base");
      const feature = writeCommit(base.repo, "b.txt", "b\n", "feature work");
      remoteCommit(base.repo, base.bare, "main", "m.txt", "main work\n", "main work");
      const delivery = deliveryFor(base.bare);
      const result = await delivery.bring({
        path: base.repo,
        branch: "feature/x",
        from: "base",
        base: "main",
        ref,
      });
      delivery.dispose();
      expect(result).toEqual({ ok: true, changed: true });
      expect(git(base.repo, "log", "-1", "--format=%s").trim()).toBe(
        "Merge origin/main into feature/x"
      );
      const parents = git(base.repo, "rev-list", "--parents", "-n", "1", "HEAD")
        .trim()
        .split(" ");
      expect(parents).toHaveLength(3);
      expect(parents[1]).toBe(feature);
    } finally {
      await teardown(ctx);
    }
  });

  it("a conflict leaves the folder as it was, and with leaveConflict the marks stay", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "bring-conflict");
      const feature = writeCommit(base.repo, "a.txt", "feature\n", "feature change");
      remoteCommit(base.repo, base.bare, "main", "a.txt", "other\n", "main change");
      const delivery = deliveryFor(base.bare);
      const first = await delivery.bring({
        path: base.repo,
        branch: "feature/x",
        from: "base",
        base: "main",
        ref,
      });
      expect(first).toEqual({
        ok: false,
        reason: "conflict",
        files: ["a.txt"],
        from: "refs/remotes/origin/main",
      });
      expect(git(base.repo, "rev-parse", "HEAD").trim()).toBe(feature);
      expect(git(base.repo, "status", "--porcelain").trim()).toBe("");
      expect(await readFile(join(base.repo, "a.txt"), "utf8")).toBe("feature\n");

      const second = await delivery.bring({
        path: base.repo,
        branch: "feature/x",
        from: "base",
        base: "main",
        ref,
        leaveConflict: true,
      });
      delivery.dispose();
      expect(second).toEqual({
        ok: false,
        reason: "conflict",
        files: ["a.txt"],
        from: "refs/remotes/origin/main",
      });
      const marked = await readFile(join(base.repo, "a.txt"), "utf8");
      expect(marked).toContain("<<<<<<<");
      expect(marked).toContain(">>>>>>>");
      expect(git(base.repo, "rev-parse", "HEAD").trim()).toBe(feature);
    } finally {
      await teardown(ctx);
    }
  });

  it("a merge that fails gives failed and changes nothing", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "bring-unrelated");
      const feature = writeCommit(base.repo, "b.txt", "b\n", "feature work");
      git(base.repo, "checkout", "-q", "--orphan", "other");
      git(base.repo, "commit", "-q", "--allow-empty", "-m", "orphan root");
      git(base.repo, "push", "-q", base.bare, "other:refs/heads/other");
      git(base.repo, "checkout", "-q", "feature/x");
      const delivery = deliveryFor(base.bare);
      const result = await delivery.bring({
        path: base.repo,
        branch: "feature/x",
        from: "base",
        base: "other",
        ref,
      });
      delivery.dispose();
      expect(result).toEqual({
        ok: false,
        reason: "failed",
        detail: "The branch could not be merged",
      });
      expect(git(base.repo, "rev-parse", "HEAD").trim()).toBe(feature);
      expect(git(base.repo, "status", "--porcelain").trim()).toBe("");
    } finally {
      await teardown(ctx);
    }
  });

  it("the base of a fork with no remote gives no-remote and fetches nothing", async () => {
    const ctx = await setup();
    try {
      const base = await bareRepo(ctx, "bring-no-remote");
      writeCommit(base.repo, "b.txt", "b\n", "feature work");
      const calls: string[][] = [];
      const original = gitService().gitRunner;
      gitService().useRunner({
        async run(argv, cwd, options) {
          calls.push([...argv]);
          return original.run(argv, cwd, options);
        },
        dispose(): void {
          original.dispose();
        },
      });
      const delivery = deliveryFor(base.bare);
      const result = await delivery.bring({
        path: base.repo,
        branch: "feature/x",
        from: "base",
        base: "main",
        ref: {
          host: "github.com",
          repository: "up/r",
          number: 7,
          url: "https://github.com/up/r/pull/7",
        },
      });
      delivery.dispose();
      expect(result).toEqual({
        ok: false,
        reason: "no-remote",
        detail: "No remote of the folder is up/r",
      });
      expect(calls.filter((argv) => argv[0] === "fetch")).toHaveLength(0);
    } finally {
      await teardown(ctx);
    }
  });

  it("closes a folder whose commits were sent, after one squashed merge and the branch deleted", async () => {
    resetService("harness-git-task-delivery");
    const ctx = await setup();
    const delivery = Service.get<GitTaskDeliveryService>(
      "harness-git-task-delivery"
    );
    try {
      delivery.configureEnvironment(commandEnvironment);
      delivery.renewRunner();
      const base = await bareRepo(ctx, "close-sent");
      const worktree = await delivery.open({
        taskId: "22222222-aaaa-bbbb-cccc-000000000001",
        workspaceId: base.workspaceId,
      });
      const head = writeCommit(worktree.path, "b.txt", "b\n", "task work");
      // a squash merge on the site leaves another commit on main; the commit
      // of the folder exists in no other branch and its branch is deleted there
      git(base.repo, "checkout", "-q", "main");
      writeCommit(base.repo, "b.txt", "b\n", "squashed task work");
      git(base.repo, "push", "-q", base.bare, "main:refs/heads/main");
      const result = await delivery.close(worktree, base.workspaceId, {
        pushed: head,
      });
      expect(result.removed).toBe(true);
      expect(existsSync(worktree.path)).toBe(false);
      expect(git(base.repo, "branch", "--list", worktree.branch).trim()).toBe("");
    } finally {
      delivery.dispose();
      resetService("harness-git-task-delivery");
      await teardown(ctx);
    }
  });

  it("a file not committed still holds the folder", async () => {
    resetService("harness-git-task-delivery");
    const ctx = await setup();
    const delivery = Service.get<GitTaskDeliveryService>(
      "harness-git-task-delivery"
    );
    try {
      delivery.configureEnvironment(commandEnvironment);
      delivery.renewRunner();
      const base = await bareRepo(ctx, "close-dirty-file");
      const worktree = await delivery.open({
        taskId: "33333333-aaaa-bbbb-cccc-000000000001",
        workspaceId: base.workspaceId,
      });
      const head = writeCommit(worktree.path, "b.txt", "b\n", "task work");
      await writeFile(join(worktree.path, "uncommitted.txt"), "x\n", "utf8");
      const result = await delivery.close(worktree, base.workspaceId, {
        pushed: head,
      });
      expect(result.removed).toBe(false);
      expect(result.warning).toContain("uncommitted");
      expect(existsSync(worktree.path)).toBe(true);
      expect(
        git(base.repo, "branch", "--list", worktree.branch).trim()
      ).toContain(worktree.branch);
    } finally {
      delivery.dispose();
      resetService("harness-git-task-delivery");
      await teardown(ctx);
    }
  });
});
