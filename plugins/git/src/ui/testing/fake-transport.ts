/**
 * @module harness-git/ui/testing/fake-transport
 * @description In-memory transport of the git screen specs.
 */
import { vi } from "vitest";
import type {
  GitBranchChanges,
  GitPushResult,
  GitViewOptions,
  GitPullRequestCreateResult,
  GitPullRequestView,
  GitStatusResult,
  GitSwitchResult,
  GitWorktreeAddResult,
  GitWorktreeRemoveResult,
} from "../../shared/index";
import type { GitDiffQuery, GitSessionEvent, GitTarget, IGitTransport } from "../transport/git.transport";

/** A status of one repository with a staged, a modified and an untracked file. */
export const FAKE_STATUS: GitStatusResult = {
  isRepo: true,
  branch: "main",
  upstream: "origin/main",
  ahead: 1,
  behind: 0,
  root: "/w",
  repositories: ["/w"],
  truncated: false,
  entries: [
    { path: "src/a.ts", xy: "M ", staged: { additions: 1, deletions: 1 } },
    { path: "src/b.ts", xy: " M", unstaged: { additions: 2, deletions: 0 } },
    { path: "new.txt", xy: "??" },
  ],
};

/** A ready pull-request view: branch `feature/x` from `origin/main` with one commit to push. */
export const FAKE_PULL_REQUEST: GitPullRequestView = {
  host: "github.com",
  remote: "origin",
  repository: "o/r",
  baseRepository: "o/r",
  branch: "feature/x",
  base: "main",
  head: "1111111111111111111111111111111111111111",
  remoteHead: null,
  from: "2222222222222222222222222222222222222222",
  push: { total: 1, commits: [{ hash: "1111111111111111111111111111111111111111", subject: "Add the feature" }] },
  uncommitted: 0,
  title: "Add the feature",
  description: "",
};

/** The patch every diff of the fake answers. */
export const FAKE_PATCH = [
  "diff --git a/src/b.ts b/src/b.ts",
  "--- a/src/b.ts",
  "+++ b/src/b.ts",
  "@@ -1 +1 @@",
  "-old",
  "+new",
].join("\n");

/** A transport whose calls are spies over a fixed repository. */
export function fakeTransport(status: GitStatusResult = FAKE_STATUS) {
  const commit = {
    hash: "abc1234",
    hashFull: "abc1234def",
    parents: [],
    subject: "first commit",
    message: "",
    author: "someone",
    authorTime: 1000,
    refs: ["HEAD -> main"],
  };
  return {
    status: vi.fn(async () => status),
    worktrees: vi.fn(async () => ({
      root: "/w",
      worktrees: [{ path: "/w", branch: "main", head: "a", main: true, current: true, changes: 3 }],
    })),
    branches: vi.fn(async () => ({
      root: "/w",
      branch: "main",
      branches: [{ name: "main", current: true }],
      dirtyFiles: 3,
      untrackedFiles: 1,
      conflicts: 0,
      operationInProgress: false,
    })),
    branchChanges: vi.fn(async (): Promise<GitBranchChanges> => ({
      base: { name: "main", hash: "base000" },
      entries: [
        { path: "src/a.ts", letter: "M", counts: { additions: 1, deletions: 1 } },
        { path: "src/b.ts", letter: "M", counts: { additions: 2, deletions: 0 } },
        { path: "new.txt", letter: "U", counts: { additions: 1, deletions: 0 } },
      ],
      truncated: false,
      commitCount: 1,
    })),
    log: vi.fn(async () => [
      { hash: "abc1234", hashFull: "abc1234def", subject: "first commit", author: "someone", date: "2020-01-01", refs: "" },
    ]),
    graph: vi.fn(async () => ({ root: "/w", branch: "main", entries: [commit], hasMore: false })),
    diff: vi.fn(async (_workspaceId: string, _path?: string, _staged?: boolean, _target?: GitTarget, _query?: GitDiffQuery) => {
      void [_workspaceId, _path, _staged, _target, _query];
      return { diff: FAKE_PATCH };
    }),
    commitDiff: vi.fn(async (_workspaceId: string, _hash: string, _target?: GitTarget, _query?: { readonly ignoreWhitespace?: boolean }) => {
      void [_workspaceId, _hash, _target, _query];
      return { diff: FAKE_PATCH };
    }),
    show: vi.fn(async () => ({ content: "new\n" })),
    file: vi.fn(async () => ({ kind: "text" as const, content: "new\n", size: 4 })),
    stage: vi.fn(async () => undefined),
    unstage: vi.fn(async () => undefined),
    commit: vi.fn(async () => undefined),
    pushState: vi.fn(async () => ({ branch: "main", remote: "origin", upstream: "origin/main", ahead: 1 })),
    push: vi.fn(async (): Promise<GitPushResult> => ({ ok: true })),
    discard: vi.fn(async () => undefined),
    revert: vi.fn(async () => undefined),
    cherryPick: vi.fn(async () => undefined),
    switchBranch: vi.fn(async (): Promise<GitSwitchResult> => ({ ok: true, branch: "main" })),
    createBranch: vi.fn(
      async (_workspaceId: string, name: string): Promise<GitSwitchResult> => ({
        ok: true,
        branch: name,
      })
    ),
    addWorktree: vi.fn(
      async (_workspaceId: string, name: string): Promise<GitWorktreeAddResult> => ({
        ok: true,
        path: `/w/.harness/worktrees/${name}`,
        branch: `wt/${name}`,
        name,
      })
    ),
    removeWorktree: vi.fn(async (): Promise<GitWorktreeRemoveResult> => ({ ok: true })),
    config: vi.fn(async () => ({
      autoIsolate: false,
      autoBaseline: "current" as const,
      worktreesHome: "/w/.harness/worktrees",
      redactDiff: true,
      diffSideBySide: false,
      diffWrap: true,
      diffHideWhitespace: false,
      fileListOpen: false,
      fileListPosition: "left" as const,
      fileTree: false,
    })),
    setRedaction: vi.fn(async () => undefined),
    setViewOptions: vi.fn(async (_workspaceId: string, patch: Partial<GitViewOptions>): Promise<GitViewOptions> => ({
      diffSideBySide: false,
      diffWrap: true,
      diffHideWhitespace: false,
      fileListOpen: false,
      fileListPosition: "left",
      fileTree: false,
      ...patch,
    })),
    suggestInfo: vi.fn(async () => ({ enabled: true, available: true })),
    suggest: vi.fn(async () => ({ message: "suggested", provider: "p", model: "m" })),
    pullRequest: vi.fn(async (): Promise<GitPullRequestView> => FAKE_PULL_REQUEST),
    createPullRequest: vi.fn(
      async (): Promise<GitPullRequestCreateResult> => ({
        ok: true,
        number: 12,
        url: "https://github.com/o/r/pull/12",
        created: true,
      })
    ),
    suggestPullRequest: vi.fn(async () => ({
      title: "Suggested title",
      description: "Suggested description",
      provider: "p",
      model: "m",
    })),
    preview: vi.fn(async (_workspaceId: string, path: string) => `/git-preview/t/${path}`),
    history: vi.fn(async (_sessionId: string, _after?: number): Promise<{ records: GitSessionEvent[]; hasMore: boolean; cursor: number }> => {
      void [_sessionId, _after];
      return { records: [], hasMore: false, cursor: -1 };
    }),
  } satisfies Partial<IGitTransport>;
}
