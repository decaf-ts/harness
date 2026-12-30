import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { Logger } from "@decaf-ts/logging";
import {
  GIT_PR_COMMITS_MAX,
  GIT_PUSH_TIMEOUT_MS,
  isGitHash,
  type GitPullRequestCode,
  type GitPullRequestCreateResult,
  type GitPullRequestRequest,
  type GitPullRequestView,
  type PullRequestProblem,
  type PullRequestState,
  type TaskPullRequest,
} from "../../shared/contracts.js";
import { validateBranchName } from "../../shared/branch-name.js";
import {
  GitNotFoundError,
  GitUnavailableError,
  GitValidationError,
} from "../../shared/errors.js";
import {
  GhFailedError,
  GhMissingError,
  GhTimeoutError,
  ManagedGhRunner,
  type GhRunOptions,
  type GhRunner,
} from "../gh-runner.js";
import type {
  GitEnvironmentBuilders,
  GitRunResult,
  GitRunOptions,
  GitRunner,
} from "../git-runner.js";
import {
  currentBranchArgv,
  isAncestorArgv,
  prPushDetailArgv,
  prPushListArgv,
  prRangeCommitsArgv,
  pushArgv,
  pushRemoteArgv,
  rangeCountArgv,
  remotePushUrlsArgv,
  remotesArgv,
  revListNotArgv,
  setUpstreamArgv,
  statusPorcelainZArgv,
  upstreamArgv,
  upstreamMergeConfigArgv,
  upstreamRemoteConfigArgv,
  verifyCommitArgv,
} from "../git-parsers.js";
import {
  classifyCreateFailure,
  classifyPushFailure,
  firstBlockingCode,
  isGitHubHost,
  isPullRequestUrl,
  parseRemoteAddress,
  saysAlreadyExists,
  suggestPullRequestTexts,
  validatePullRequestRequest,
  type PullRequestCommitText,
} from "../pull-request.js";
import {
  PULL_REQUEST_STATE_QUERY,
  readPullRequestState,
} from "../pull-request-state.js";
import { resolveTarget, type GitTargetOptions } from "../workspace-gate.js";
import { parsePorcelainZ } from "../git-parsers.js";
import type { GitRepositoryService } from "./GitRepositoryService.js";

/** What a remote name may look like before it is passed as an argument. */
const SAFE_REMOTE = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;

/** Hosts are letters, digits, dots and hyphens. */
const SAFE_HOST = /^[A-Za-z0-9.-]+$/;

/** One `owner` or `name` segment of a repository path. */
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

/** Most pages of checks one reading asks for. */
const CHECK_PAGES_MAX = 5;

/** Longest log kept in memory. */
const LOG_CACHE_MAX = 50;

/** Most lines of a failed log that come back. */
const LOG_LINES_MAX = 20;

/** Longest one line of a failed log. */
const LOG_LINE_MAX = 500;

/** Words of an error output that mean `gh` needs a sign-in. */
const SIGN_OUT_PATTERN =
  /\bHTTP 401\b|requires authentication|not logged into|must authenticate|Bad credentials/i;

/** Words of an error output that mean the account does not see the repository. */
const NOT_FOUND_PATTERN = /Could not resolve to a Repository|HTTP 404/i;

/** Codes of one GraphQL call, as read from `gh`. */
type GraphCode =
  | "gh-missing"
  | "gh-signed-out"
  | "github-unreachable"
  | "repository-not-found";

/** One GraphQL call: the data of the answer, or the stable code of its failure. */
type GraphAnswer = { data: Record<string, unknown> } | { code: GraphCode };

/** One JSON object value, or undefined for any other value. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** The `contexts` object of the checks of one page of the answer. */
function contextsOf(
  data: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const repository = asRecord(data?.["repository"]);
  const pullRequest = asRecord(repository?.["pullRequest"]);
  const commits = asRecord(pullRequest?.["commits"]);
  const nodes = commits?.["nodes"];
  const first = Array.isArray(nodes) ? asRecord(nodes[0]) : undefined;
  const commit = asRecord(first?.["commit"]);
  const rollup = asRecord(commit?.["statusCheckRollup"]);
  return asRecord(rollup?.["contexts"]);
}

/** Joins the checks of one more page into the answer of the first. */
function appendCheckPage(
  combined: Record<string, unknown>,
  page: Record<string, unknown>
): Record<string, unknown> {
  const target = contextsOf(combined);
  const incoming = contextsOf(page);
  if (target === undefined || incoming === undefined) return combined;
  const targetNodes = Array.isArray(target["nodes"]) ? target["nodes"] : [];
  const incomingNodes = Array.isArray(incoming["nodes"]) ? incoming["nodes"] : [];
  target["nodes"] = [...targetNodes, ...incomingNodes];
  if (incoming["pageInfo"] !== undefined) target["pageInfo"] = incoming["pageInfo"];
  return combined;
}

/** The problem of the shape that matches a code of `gh`. */
function problemOf(code: GraphCode): PullRequestProblem {
  if (code === "gh-missing") return "no-program";
  if (code === "gh-signed-out") return "signed-out";
  if (code === "repository-not-found") return "not-found";
  return "unreachable";
}

/** Options of one pull-request read: the target selection plus the typed base. */
export interface GitPullRequestOptions extends GitTargetOptions {
  /** Base branch typed by the person; absent uses the default branch of the base repository. */
  base?: string;
}

/** Test seam: shortened time limits in milliseconds. */
export interface GitPullRequestTimeouts {
  ghMs?: number;
  pushMs?: number;
}

interface GqlRef {
  target?: { oid?: string } | null;
}

interface GqlPullRequestNode {
  number?: number;
  url?: string;
  headRefName?: string;
  headRepository?: { nameWithOwner?: string } | null;
}

interface GqlRepository {
  nameWithOwner?: string;
  defaultBranchRef?: { name?: string; target?: { oid?: string } } | null;
  headRef?: GqlRef | null;
  typedBaseRef?: GqlRef | null;
  pullRequestTemplates?: Array<{ filename?: string; body?: string }> | null;
  pullRequests?: { nodes?: GqlPullRequestNode[] | null } | null;
  parent?: GqlRepository | null;
}

const REPOSITORY_FIELDS = `
  nameWithOwner
  defaultBranchRef { name target { ... on Commit { oid } } }
  headRef: ref(qualifiedName: $headRef) { target { ... on Commit { oid } } }
  typedBaseRef: ref(qualifiedName: $baseRef) { target { ... on Commit { oid } } }
  pullRequestTemplates { filename body }
  pullRequests(headRefName: $branch, states: OPEN, first: 20) {
    nodes { number url headRefName headRepository { nameWithOwner } }
  }
`;

const PULL_REQUEST_QUERY = `query PullRequestState($owner: String!, $name: String!, $branch: String!, $headRef: String!, $baseRef: String!) {
  repository(owner: $owner, name: $name) {
    ${REPOSITORY_FIELDS}
    parent {
      ${REPOSITORY_FIELDS}
    }
  }
}`;

function parseCommitDetails(output: string): PullRequestCommitText[] {
  const commits: PullRequestCommitText[] = [];
  for (const raw of output.split("\x1e")) {
    const record = raw.replace(/^\n+/, "");
    if (record === "") continue;
    const [hash, subject, body] = record.split("\x1f");
    if (hash === undefined || subject === undefined) continue;
    commits.push({ hash, subject, body: body ?? "" });
  }
  return commits;
}

function parsePushList(output: string): { hash: string; subject: string }[] {
  const rows: { hash: string; subject: string }[] = [];
  for (const line of output.split("\n")) {
    if (line === "") continue;
    const [hash, subject] = line.split("\x1f");
    if (hash === undefined || subject === undefined) continue;
    rows.push({ hash, subject });
  }
  return rows;
}

function countOf(result: GitRunResult): number {
  const value = Number(result.stdout.trim());
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

/**
 * @description Pull-request state, push and creation of the git plugin
 * @summary Registered as `harness-git-pull-request`. Reads one view of the
 * branch against GitHub through `gh api graphql` (JSON on standard input),
 * pushes the confirmed commit through the git runner of `harness-git-repository`
 * and creates the pull request through `gh api repos/<owner>/<name>/pulls`.
 * Nothing is stored; GitHub is asked each time. Errors of git and `gh` never
 * leave the service: only a stable code does.
 * @class GitPullRequestService
 * @extends Service
 */
@service("harness-git-pull-request")
export class GitPullRequestService extends Service {
  private _ghRunner: GhRunner;
  private environment?: GitEnvironmentBuilders;
  private timeouts: GitPullRequestTimeouts = {};
  private readonly pending = new Map<string, Promise<void>>();
  private readonly logs = new Map<string, string>();

  constructor(runner?: GhRunner) {
    super();
    this._ghRunner = runner ?? new ManagedGhRunner();
  }

  /**
   * @description Set the command environment builders for new `gh` runners
   * @param {GitEnvironmentBuilders | undefined} environment - the host builders.
   * @return {void}
   * @method
   */
  configureEnvironment(environment?: GitEnvironmentBuilders): void {
    this.environment = environment;
  }

  /**
   * @description Install a fresh `gh` runner (used when the plugin is enabled again)
   * @return {void}
   * @method
   */
  resetRunner(): void {
    this._ghRunner = new ManagedGhRunner(this.environment);
  }

  /**
   * @description Replace the `gh` runner (test and embedding seam)
   * @param {GhRunner} runner - the runner to use from now on.
   * @return {void}
   * @method
   */
  useGhRunner(runner: GhRunner): void {
    this._ghRunner = runner;
  }

  /**
   * @description Shorten the time limits of `gh` and of the push (tests)
   * @param {GitPullRequestTimeouts} timeouts - milliseconds; absent fields keep the defaults.
   * @return {void}
   * @method
   */
  useTimeouts(timeouts: GitPullRequestTimeouts): void {
    this.timeouts = { ...timeouts };
  }

  /**
   * @description Abort every `gh` command in flight
   * @return {void}
   * @method
   */
  dispose(): void {
    this._ghRunner.dispose();
  }

  private repository(): GitRepositoryService {
    return Service.get<GitRepositoryService>("harness-git-repository");
  }

  private gitRunner(): GitRunner {
    return this.repository().gitRunner;
  }

  private ghOptions(options: GhRunOptions = {}): GhRunOptions {
    return this.timeouts.ghMs !== undefined
      ? { ...options, timeoutMs: this.timeouts.ghMs }
      : options;
  }

  private read(
    runner: GitRunner,
    argv: readonly string[],
    cwd: string,
    signal?: AbortSignal
  ): Promise<GitRunResult> {
    return runner.run(argv, cwd, {
      read: true,
      ...(signal !== undefined ? { signal } : {}),
    });
  }

  /**
   * @description Whether `gh` knows the host: GitHub's own or one its sign-in confirms
   * @summary `ok` for `github.com` and hosts under `.ghe.com`; any other host
   * asks `gh auth status --hostname <host>` first. A missing program and a
   * time limit keep their own answer; any other refusal of the check is
   * `not-github`.
   * @param {string} host - lower-case host name.
   * @param {AbortSignal} [signal] - caller cancellation signal.
   * @return {Promise<"ok" | "gh-missing" | "github-unreachable" | "not-github">} the verdict.
   * @method
   */
  private async hostStatus(
    host: string,
    signal?: AbortSignal
  ): Promise<"ok" | "gh-missing" | "github-unreachable" | "not-github"> {
    if (isGitHubHost(host)) return "ok";
    try {
      const auth = await this._ghRunner.run(
        ["auth", "status", "--hostname", host],
        this.ghOptions({ ...(signal !== undefined ? { signal } : {}) })
      );
      return auth.exitCode === 0 ? "ok" : "not-github";
    } catch (error: unknown) {
      if (error instanceof GhMissingError) return "gh-missing";
      if (error instanceof GhTimeoutError) return "github-unreachable";
      return "not-github";
    }
  }

  /**
   * @description Run one GraphQL query on the host through `gh`
   * @summary Reads the answer by its envelope only: code 4 or the words of
   * sign-in in `errors[]` or the error output is `gh-signed-out`; a
   * `NOT_FOUND` error or a missing repository is `repository-not-found`; a
   * missing program is `gh-missing`; everything else that fails is
   * `github-unreachable`. No text of `gh` leaves this method.
   * @param {string} host - host of the repository.
   * @param {string} query - the GraphQL query.
   * @param {Record<string, unknown>} variables - query variables.
   * @param {AbortSignal} [signal] - caller cancellation signal.
   * @return {Promise<GraphAnswer>} the `data` of the answer or the stable code of its failure.
   * @method
   */
  private async graph(
    host: string,
    query: string,
    variables: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<GraphAnswer> {
    let read: GitRunResult;
    try {
      read = await this._ghRunner.run(
        ["api", "--hostname", host, "graphql", "--input", "-"],
        this.ghOptions({
          stdin: JSON.stringify({ query, variables }),
          ...(signal !== undefined ? { signal } : {}),
        })
      );
    } catch (error: unknown) {
      if (error instanceof GhMissingError) return { code: "gh-missing" };
      if (error instanceof GhTimeoutError) return { code: "github-unreachable" };
      if (error instanceof GhFailedError) return { code: "github-unreachable" };
      return { code: "github-unreachable" };
    }

    // gh says with code 4 that a sign-in is needed.
    if (read.exitCode === 4) {
      return { code: "gh-signed-out" };
    }
    let envelope: {
      data?: unknown;
      errors?: Array<{ type?: string; message?: string; path?: unknown[] }>;
    } | undefined;
    try {
      envelope = JSON.parse(read.stdout) as typeof envelope;
    } catch {
      envelope = undefined;
    }
    const errors = envelope?.errors ?? [];
    if (errors.length > 0) {
      // The words of a GraphQL error are read as error output; the repository
      // text (templates and all) never is.
      if (errors.some((error) => SIGN_OUT_PATTERN.test(error.message ?? ""))) {
        return { code: "gh-signed-out" };
      }
      if (
        errors.some(
          (error) =>
            error.type === "NOT_FOUND" ||
            NOT_FOUND_PATTERN.test(error.message ?? "")
        )
      ) {
        return { code: "repository-not-found" };
      }
      return { code: "github-unreachable" };
    }
    if (read.exitCode !== 0) {
      // A failed command is read by its error output only: stderr and errors[].
      if (SIGN_OUT_PATTERN.test(read.stderr)) {
        return { code: "gh-signed-out" };
      }
      if (NOT_FOUND_PATTERN.test(read.stderr)) {
        return { code: "repository-not-found" };
      }
      return { code: "github-unreachable" };
    }
    // Exit 0: trust only the JSON answer.
    if (envelope === undefined) {
      return { code: "github-unreachable" };
    }
    const data = asRecord(envelope.data);
    if (data === undefined || asRecord(data["repository"]) === undefined) {
      return { code: "repository-not-found" };
    }
    return { data };
  }

  /**
   * @description Read where the branch stands against GitHub
   * @summary Resolves the target, branch and head; the remote by
   * `%(push:remotename)`, else `origin`, else the only one; the push address
   * and its host and repository; asks `gh` (auth first for a host that is not
   * `github.com` nor under `.ghe.com`) for the repository, its parent, the
   * default base, the branch head, open pull requests and templates; and
   * answers one view with at most one blocking code, the first of the table
   * that holds.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestOptions} [options] - target selection and typed base.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPullRequestView>} the view; `blocked` when not ready.
   * @throws {GitValidationError} (400) for a base that is not a branch name.
   * @throws {GitNotFoundError} (404) outside a repository or for an unknown workspace.
   * @method
   */
  async view(
    workspaceId: string,
    options: GitPullRequestOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPullRequestView> {
    return this.readState(workspaceId, options, args);
  }

  /**
   * @description Read where the branch stands, keeping the push address for a confirmation
   * @summary The one decision of the pull-request state; a confirmation goes through
   * it again and compares the push address this read validated with the one read
   * once more right before the push, refusing `changed` when it is another.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestOptions} options - target selection and typed base.
   * @param {MaybeContextualArg<any>[]} args - trailing decaf contextual arguments.
   * @param {{ pushAddress?: string }} [capture] - receives the single validated push address.
   * @return {Promise<GitPullRequestView>} the view; `blocked` when not ready.
   * @method
   */
  private async readState(
    workspaceId: string,
    options: GitPullRequestOptions,
    args: MaybeContextualArg<any>[],
    capture?: { pushAddress?: string }
  ): Promise<GitPullRequestView> {
    const { log } = (await this.logCtx(args, "view", true)).for(this.view);
    const typedBase =
      options.base === undefined || options.base === ""
        ? undefined
        : options.base;
    if (typedBase !== undefined) {
      const problem = validateBranchName(typedBase);
      if (problem !== null) {
        throw new GitValidationError(
          `base is not a valid branch name (${problem})`
        );
      }
    }
    const runner = this.gitRunner();
    const signal = options.signal;
    const target = await resolveTarget(runner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const cwd = target.checkoutRoot;
    const verdict = (
      view: GitPullRequestView,
      signals: Partial<Record<GitPullRequestCode, boolean>>
    ): GitPullRequestView => {
      const blocked = firstBlockingCode(signals);
      if (blocked !== undefined) view.blocked = blocked;
      log.debug("Read pull request state", {
        blocked: blocked ?? null,
        existing: view.existing !== undefined,
      });
      return view;
    };

    const statusResult = await this.read(
      runner,
      statusPorcelainZArgv(),
      cwd,
      signal
    );
    const uncommitted =
      statusResult.exitCode === 0
        ? parsePorcelainZ(statusResult.stdout).length
        : 0;

    const branchResult = await this.read(
      runner,
      currentBranchArgv(),
      cwd,
      signal
    );
    const branchName =
      branchResult.exitCode === 0 ? branchResult.stdout.trim() : "";
    if (branchName === "" || validateBranchName(branchName) !== null) {
      return verdict(
        { uncommitted, title: "", description: "" },
        { detached: true }
      );
    }
    const view: GitPullRequestView = {
      branch: branchName,
      uncommitted,
      title: "",
      description: "",
    };

    const headResult = await this.read(
      runner,
      verifyCommitArgv(`refs/heads/${branchName}`),
      cwd,
      signal
    );
    const head =
      headResult.exitCode === 0 ? headResult.stdout.trim() || undefined : undefined;
    if (head !== undefined) view.head = head;

    const pushRemoteResult = await this.read(
      runner,
      pushRemoteArgv(branchName),
      cwd,
      signal
    );
    let remote =
      pushRemoteResult.exitCode === 0
        ? (pushRemoteResult.stdout.split("\n")[0] ?? "").trim()
        : "";
    if (remote === "") {
      const remotesResult = await this.read(runner, remotesArgv(), cwd, signal);
      const names =
        remotesResult.exitCode === 0
          ? remotesResult.stdout
              .split("\n")
              .map((name) => name.trim())
              .filter((name) => name !== "")
          : [];
      if (names.includes("origin")) remote = "origin";
      else if (names.length === 1) remote = names[0]!;
    }
    if (remote === "" || !SAFE_REMOTE.test(remote)) {
      return verdict(view, { "no-remote": true });
    }
    view.remote = remote;

    const urlsResult = await this.read(
      runner,
      remotePushUrlsArgv(remote),
      cwd,
      signal
    );
    const urls =
      urlsResult.exitCode === 0
        ? urlsResult.stdout
            .split("\n")
            .map((url) => url.trim())
            .filter((url) => url !== "")
        : [];
    if (urls.length !== 1) return verdict(view, { "remote-not-github": true });
    const parsed = parseRemoteAddress(urls[0]!);
    if (parsed === null) return verdict(view, { "remote-not-github": true });
    if (capture !== undefined) capture.pushAddress = urls[0]!;
    const { host } = parsed;
    const [owner, name] = parsed.repository.split("/") as [string, string];
    view.host = host;

    const known = await this.hostStatus(host, signal);
    if (known === "gh-missing") return verdict(view, { "gh-missing": true });
    if (known === "github-unreachable") {
      return verdict(view, { "github-unreachable": true });
    }
    if (known === "not-github") return verdict(view, { "remote-not-github": true });

    const answer = await this.graph(
      host,
      PULL_REQUEST_QUERY,
      {
        owner,
        name,
        branch: branchName,
        headRef: `refs/heads/${branchName}`,
        baseRef: `refs/heads/${typedBase ?? branchName}`,
      },
      signal
    );
    if ("code" in answer) {
      return verdict(view, { [answer.code]: true });
    }
    const repo = (answer.data["repository"] ?? null) as GqlRepository | null;
    if (repo === null) {
      return verdict(view, { "repository-not-found": true });
    }

    const repositoryName = repo.nameWithOwner ?? parsed.repository;
    const parent = repo.parent ?? null;
    const baseRepo = parent ?? repo;
    const baseRepositoryName = baseRepo.nameWithOwner ?? repositoryName;
    view.repository = repositoryName;
    view.baseRepository = baseRepositoryName;
    view.remoteHead = repo.headRef?.target?.oid ?? null;

    const baseDefault = baseRepo.defaultBranchRef;
    const base = typedBase ?? baseDefault?.name;
    const baseHeadOid = typedBase
      ? baseRepo.typedBaseRef?.target?.oid
      : baseDefault?.target?.oid;
    if (base !== undefined) view.base = base;
    const baseNotFound = base === undefined || baseHeadOid === undefined;

    const existingNodes = baseRepo.pullRequests?.nodes ?? [];
    const existingNode = existingNodes.find(
      (node) =>
        node.headRefName === branchName &&
        node.headRepository?.nameWithOwner === repositoryName &&
        typeof node.number === "number" &&
        isPullRequestUrl(node.url, host)
    );
    if (existingNode !== undefined) {
      view.existing = {
        number: existingNode.number as number,
        url: existingNode.url as string,
      };
      const template =
        (baseRepo.pullRequestTemplates ?? [])
          .map((entry) => entry.body ?? "")
          .find((body) => body.trim() !== "") ?? undefined;
      const proposed = suggestPullRequestTexts({
        branch: branchName,
        commits: [],
        ...(template !== undefined ? { template } : {}),
      });
      view.title = proposed.title;
      view.description = proposed.description;
      return verdict(view, {});
    }

    const knownHere = async (oid: string): Promise<boolean> => {
      if (!isGitHash(oid)) return false;
      const result = await this.read(
        runner,
        verifyCommitArgv(oid),
        cwd,
        signal
      );
      return result.exitCode === 0;
    };
    const remoteHead = view.remoteHead ?? null;
    const remoteHeadKnown = remoteHead !== null && (await knownHere(remoteHead));
    const baseHeadKnown =
      baseHeadOid !== undefined && (await knownHere(baseHeadOid));

    let excluded: string[];
    if (remoteHeadKnown && baseHeadKnown) {
      excluded = [remoteHead as string, baseHeadOid as string];
    } else if (remoteHeadKnown) {
      excluded = [remoteHead as string];
    } else if (baseHeadKnown) {
      excluded = [baseHeadOid as string];
    } else {
      excluded = [`--remotes=${remote}`];
    }

    const behind =
      head !== undefined &&
      remoteHead !== null &&
      (await this.read(
        runner,
        isAncestorArgv(remoteHead, head),
        cwd,
        signal
      )).exitCode !== 0;

    let from: string | undefined;
    if (baseHeadKnown) from = baseHeadOid as string;
    else if (base !== undefined) {
      const local = await this.read(
        runner,
        verifyCommitArgv(`refs/remotes/${remote}/${base}`),
        cwd,
        signal
      );
      if (local.exitCode === 0 && local.stdout.trim() !== "") {
        from = local.stdout.trim();
      }
    }
    if (from !== undefined) view.from = from;

    if (head !== undefined && remoteHead !== head) {
      const totalResult = await this.read(
        runner,
        revListNotArgv(head, excluded),
        cwd,
        signal
      );
      const listResult = await this.read(
        runner,
        prPushListArgv(head, excluded, GIT_PR_COMMITS_MAX),
        cwd,
        signal
      );
      view.push = {
        total: countOf(totalResult),
        commits: listResult.exitCode === 0 ? parsePushList(listResult.stdout) : [],
      };
    }

    // Without a base commit known here, commits cannot be counted against the
    // base: the branch is not called empty; GitHub answers for it.
    let noCommits = head === undefined;
    if (head !== undefined && from !== undefined) {
      const countResult = await this.read(
        runner,
        rangeCountArgv(from, head),
        cwd,
        signal
      );
      noCommits = countOf(countResult) === 0;
    }

    const template =
      (baseRepo.pullRequestTemplates ?? [])
        .map((entry) => entry.body ?? "")
        .find((body) => body.trim() !== "") ?? undefined;
    let commitsForText: PullRequestCommitText[] = [];
    if (head !== undefined) {
      const logResult =
        from !== undefined
          ? await this.read(runner, prRangeCommitsArgv(from, head), cwd, signal)
          : await this.read(
              runner,
              prPushDetailArgv(head, excluded, GIT_PR_COMMITS_MAX),
              cwd,
              signal
            );
      if (logResult.exitCode === 0) {
        commitsForText = parseCommitDetails(logResult.stdout);
      }
    }
    const proposed = suggestPullRequestTexts({
      branch: branchName,
      commits: commitsForText,
      ...(template !== undefined ? { template } : {}),
    });
    view.title = proposed.title;
    view.description = proposed.description;

    const signals: Partial<Record<GitPullRequestCode, boolean>> = {};
    if (baseNotFound) signals["base-not-found"] = true;
    if (
      repositoryName === baseRepositoryName &&
      base !== undefined &&
      branchName === base
    ) {
      signals["on-base"] = true;
    }
    if (behind) signals.behind = true;
    if (noCommits) signals["no-commits"] = true;
    return verdict(view, signals);
  }


  private async existingOf(
    workspaceId: string,
    options: GitPullRequestOptions,
    base: string,
    args: MaybeContextualArg<any>[]
  ): Promise<{ number: number; url: string } | undefined> {
    try {
      const again = await this.view(workspaceId, { ...options, base }, ...args);
      return again.existing;
    } catch {
      return undefined;
    }
  }

  /**
   * @description Push the confirmed commit and create the pull request
   * @summary Validates the confirmation, reads the state again for the typed
   * base, answers an existing pull request, refuses `changed` when one of the
   * eight confirmed fields (`host`, `remote`, `repository`, `baseRepository`,
   * `branch`, `base`, `head`, `remoteHead`) differs from what is there now, pushes only when
   * the branch head on GitHub is not the confirmed commit (never forced, no
   * tag, no submodule), sets an upstream when `branch.<name>.remote` or
   * `branch.<name>.merge` is missing (one missing counts as none), and
   * creates the pull request with its texts on standard input. A late answer
   * or "already exists" reads the state again before answering. The push goes
   * by the name of the remote after its push address is read again right before
   * it and must equal the confirmed one, which also keeps the remote-tracking
   * reference up to date; a change of the remote configuration in the
   * milliseconds between that read and the start of `git push` stays outside
   * this check. A branch counts as having an upstream only when both
   * `branch.<name>.remote` and `branch.<name>.merge` are configured.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - the confirmed fields of `GitPullRequestRequest`.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPullRequestCreateResult>} the created pull request or a refusal code with whether a push happened.
   * @throws {GitValidationError} (400) for an invalid confirmation, before any command.
   * @throws {GitNotFoundError} (404) outside a repository or for an unknown workspace.
   * @method
   */
  async create(
    workspaceId: string,
    body: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPullRequestCreateResult> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    const request: GitPullRequestRequest = validatePullRequestRequest(body);
    return this.serialize(
      this.queueKey(workspaceId, options),
      () => this.confirmCreate(workspaceId, request, options, args, log)
    );
  }

  /**
   * The one queue key of a confirmation and an update: one queue per workspace
   * and checkout path. The repository selection does not split it, so a
   * confirmation of a route (which may name a repository) and an update of the
   * same folder wait for each other.
   */
  private queueKey(
    workspaceId: string,
    options: { worktree?: string }
  ): string {
    return `${workspaceId}|${options.worktree ?? ""}`;
  }

  /** One confirmation at a time per workspace and checkout: the second waits and reads the state again. */
  private serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.pending.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    const settled = next.then(
      () => undefined,
      () => undefined
    );
    this.pending.set(key, settled);
    void settled.then(() => {
      if (this.pending.get(key) === settled) this.pending.delete(key);
    });
    return next;
  }

  /**
   * @description Read how a pull request stands on its host
   * @summary Asks the GraphQL query by number in the host and repository of
   * `ref`, whatever the folder of the server, joining at most five pages of
   * checks before the rule of one for each name. A host that is not GitHub's
   * asks `gh auth status --hostname` first. The codes of `gh` become the four
   * problems of the shape; no text of the program leaves here.
   * @param {TaskPullRequest} ref - host, repository and number of the pull request.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: true; state: PullRequestState } | { ok: false; reason: PullRequestProblem }>} the state, or why it could not be read.
   * @method
   */
  async state(
    ref: TaskPullRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<
    | { ok: true; state: PullRequestState }
    | { ok: false; reason: PullRequestProblem }
  > {
    await this.logCtx(args, "state", true);
    const host = (
      typeof ref?.host === "string" ? ref.host : ""
    )
      .trim()
      .toLowerCase();
    const repository = typeof ref?.repository === "string" ? ref.repository : "";
    const number = ref?.number;
    if (
      host === "" ||
      !SAFE_HOST.test(host) ||
      host.startsWith(".") ||
      host.endsWith(".") ||
      host.includes("..")
    ) {
      return { ok: false, reason: "unreachable" };
    }
    const parts = repository.split("/");
    if (
      parts.length !== 2 ||
      !SAFE_SEGMENT.test(parts[0]!) ||
      !SAFE_SEGMENT.test(parts[1]!) ||
      !Number.isInteger(number) ||
      (number as number) <= 0
    ) {
      return { ok: false, reason: "not-found" };
    }
    const [owner, name] = parts as [string, string];
    const known = await this.hostStatus(host);
    if (known === "gh-missing") return { ok: false, reason: "no-program" };
    if (known === "github-unreachable") return { ok: false, reason: "unreachable" };
    if (known === "not-github") return { ok: false, reason: "unreachable" };

    let combined: Record<string, unknown> | undefined;
    let cursor: string | null = null;
    for (let page = 0; page < CHECK_PAGES_MAX; page += 1) {
      const answer = await this.graph(host, PULL_REQUEST_STATE_QUERY, {
        owner,
        name,
        number,
        after: cursor,
      });
      if ("code" in answer) return { ok: false, reason: problemOf(answer.code) };
      combined =
        combined === undefined ? answer.data : appendCheckPage(combined, answer.data);
      const read = readPullRequestState({ data: combined });
      if (read.state === undefined) return { ok: false, reason: "not-found" };
      if (read.next === undefined || page === CHECK_PAGES_MAX - 1) {
        return { ok: true, state: read.state };
      }
      cursor = read.next;
    }
    return { ok: false, reason: "unreachable" };
  }

  /**
   * @description Read the failed steps of one job of the actions of the site
   * @summary Refuses a job that is not digits only. Asks
   * `gh run view --job <job> --log-failed -R <host>/<repository>`; a refusal,
   * a failure or nothing printed answers nothing. Answers the last 20 lines,
   * each cut at 500 characters, and keeps the last 50 answers in memory: the
   * log of a job that ended does not change.
   * @param {TaskPullRequest} ref - host and repository of the pull request.
   * @param {string} job - number of the job.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<string | undefined>} the lines, or undefined when they cannot be read.
   * @method
   */
  async jobLog(
    ref: TaskPullRequest,
    job: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    await this.logCtx(args, "jobLog", true);
    if (typeof job !== "string" || !/^[0-9]+$/.test(job)) return undefined;
    const cached = this.logs.get(job);
    if (cached !== undefined) return cached;
    const host = (typeof ref?.host === "string" ? ref.host : "")
      .trim()
      .toLowerCase();
    const repository = typeof ref?.repository === "string" ? ref.repository : "";
    const parts = repository.split("/");
    if (
      host === "" ||
      !SAFE_HOST.test(host) ||
      host.startsWith(".") ||
      host.endsWith(".") ||
      host.includes("..") ||
      parts.length !== 2 ||
      !SAFE_SEGMENT.test(parts[0]!) ||
      !SAFE_SEGMENT.test(parts[1]!)
    ) {
      return undefined;
    }
    let result: GitRunResult;
    try {
      result = await this._ghRunner.run(
        [
          "run",
          "view",
          "--job",
          job,
          "--log-failed",
          "-R",
          `${host}/${repository}`,
        ],
        this.ghOptions()
      );
    } catch {
      return undefined;
    }
    if (result.exitCode !== 0) return undefined;
    if (result.stdout.trim() === "") return undefined;
    const lines = result.stdout.replace(/\r\n/g, "\n").split("\n");
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    const value = lines
      .slice(-LOG_LINES_MAX)
      .map((line) => line.slice(0, LOG_LINE_MAX))
      .join("\n");
    if (value.trim() === "") return undefined;
    this.logs.set(job, value);
    while (this.logs.size > LOG_CACHE_MAX) {
      const oldest = this.logs.keys().next().value;
      if (oldest === undefined) break;
      this.logs.delete(oldest);
    }
    return value;
  }

  /**
   * @description Send the head of a folder to the branch of an open pull request
   * @summary In the queue of the confirmation: reads the state of the folder
   * with its validated push address; a base that is not a valid branch name
   * is refused with the sentence `The base is not a valid branch name`; a
   * blocking code is refused with that code; no open pull request, another
   * number or another host or base repository than `ref` is `ended`; the same
   * head on the site pushes nothing; a head of the site that is not in the
   * history of the head of the folder is `behind`; otherwise the head is
   * pushed never forced. A failure of the push is `behind` or `refused` with
   * its code in `detail`. No text of git or `gh` leaves here.
   * @param {string} workspaceId - registered workspace id.
   * @param {TaskPullRequest} ref - host, repository and number of the pull request.
   * @param {{ worktree: string; base: string }} options - folder of the task and base branch.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ ok: true; head: string; pushed: boolean } | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }>} the head sent or why not.
   * @method
   */
  async update(
    workspaceId: string,
    ref: TaskPullRequest,
    options: { worktree: string; base: string },
    ...args: MaybeContextualArg<any>
  ): Promise<
    | { ok: true; head: string; pushed: boolean }
    | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }
  > {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    return this.serialize(this.queueKey(workspaceId, options), async () => {
      const runner = this.gitRunner();
      const signal = undefined as AbortSignal | undefined;
      let cwd: string;
      try {
        const target = await resolveTarget(runner, workspaceId, {
          worktree: options.worktree,
        });
        if (target === null) {
          return {
            ok: false as const,
            reason: "refused" as const,
            detail: "The folder is not a git repository",
          };
        }
        cwd = target.checkoutRoot;
      } catch {
        return {
          ok: false as const,
          reason: "refused" as const,
          detail: "The folder is not a git repository",
        };
      }
      const capture: { pushAddress?: string } = {};
      let view: GitPullRequestView;
      try {
        view = await this.readState(
          workspaceId,
          { worktree: options.worktree, base: options.base },
          args,
          capture
        );
      } catch (error: unknown) {
        if (error instanceof GitValidationError) {
          return {
            ok: false as const,
            reason: "refused" as const,
            detail: "The base is not a valid branch name",
          };
        }
        return {
          ok: false as const,
          reason: "refused" as const,
          detail: "The folder is not a git repository",
        };
      }
      if (view.blocked !== undefined) {
        log.info("Pull request not updated", { code: view.blocked });
        return {
          ok: false as const,
          reason: "refused" as const,
          detail: view.blocked as string,
        };
      }
      if (
        view.existing === undefined ||
        view.existing.number !== ref.number ||
        view.host !== ref.host ||
        view.baseRepository !== ref.repository
      ) {
        return {
          ok: false as const,
          reason: "ended" as const,
          detail: "The pull request is no longer open on this branch",
        };
      }
      const head = view.head;
      const branch = view.branch;
      const remote = view.remote;
      if (head === undefined || branch === undefined || remote === undefined) {
        return {
          ok: false as const,
          reason: "refused" as const,
          detail: "The folder has no branch to send",
        };
      }
      const remoteHead = view.remoteHead ?? null;
      if (remoteHead === head) {
        return { ok: true as const, head, pushed: false };
      }
      if (remoteHead === null || !isGitHash(remoteHead)) {
        return { ok: false as const, reason: "behind" as const, detail: "behind" };
      }
      const ancestor = await this.read(
        runner,
        isAncestorArgv(remoteHead, head),
        cwd,
        signal
      );
      if (ancestor.exitCode !== 0) {
        return { ok: false as const, reason: "behind" as const, detail: "behind" };
      }
      const pushed = await this.pushHead(
        {
          head,
          remoteHead,
          remote,
          branch,
          ...(capture.pushAddress !== undefined
            ? { pushAddress: capture.pushAddress }
            : {}),
        },
        cwd,
        signal,
        log
      );
      if ("code" in pushed) {
        if (pushed.code === "behind") {
          return { ok: false as const, reason: "behind" as const, detail: "behind" };
        }
        return {
          ok: false as const,
          reason: "refused" as const,
          detail: pushed.code as string,
        };
      }
      return { ok: true as const, head, pushed: pushed.pushed };
    });
  }

  /**
   * @description Push one head to the branch of a remote, never forced
   * @summary Reads the push address of the remote once more and refuses
   * `changed` when it is not the validated one; pushes by the name of the
   * remote with `GIT_TERMINAL_PROMPT=0` and `LC_ALL=C`, sets an upstream when
   * the branch has none and answers `pushed: false` when the site already has
   * the head.
   * @param {{ head: string; remoteHead: string | null; remote: string; branch: string; pushAddress?: string }} input - commit, head on the site, remote, branch and validated address.
   * @param {string} cwd - folder of the checkout.
   * @param {AbortSignal | undefined} signal - caller cancellation signal.
   * @param {Logger} log - logger that holds codes only.
   * @return {Promise<{ pushed: boolean } | { code: GitPullRequestCode }>} whether something was pushed, or the stable code of the failure.
   * @method
   */
  private async pushHead(
    input: {
      head: string;
      remoteHead: string | null;
      remote: string;
      branch: string;
      pushAddress?: string;
    },
    cwd: string,
    signal: AbortSignal | undefined,
    log: Logger
  ): Promise<{ pushed: boolean } | { code: GitPullRequestCode }> {
    const { head, remoteHead, remote, branch, pushAddress } = input;
    if (remoteHead === head) return { pushed: false };
    if (pushAddress === undefined) {
      log.info("Pull request not pushed", { code: "changed" });
      return { code: "changed" };
    }
    const runner = this.gitRunner();
    // Read the push address once more right before the push: a remote whose
    // address changed since the confirmation is refused as changed and the
    // push goes by the name of the remote (no second URL rewrite, and git
    // keeps the tracking reference up to date).
    const currentUrls = await this.read(
      runner,
      remotePushUrlsArgv(remote),
      cwd,
      signal
    );
    const current =
      currentUrls.exitCode === 0
        ? currentUrls.stdout
            .split("\n")
            .map((url) => url.trim())
            .filter((url) => url !== "")
        : [];
    if (current.length !== 1 || current[0] !== pushAddress) {
      log.info("Pull request not pushed", { code: "changed" });
      return { code: "changed" };
    }
    const [upstream, remoteConfig, mergeConfig] = await Promise.all([
      this.read(runner, upstreamArgv(), cwd, signal),
      this.read(runner, upstreamRemoteConfigArgv(branch), cwd, signal),
      this.read(runner, upstreamMergeConfigArgv(branch), cwd, signal),
    ]);
    const hadUpstream =
      (upstream.exitCode === 0 && upstream.stdout.trim() !== "") ||
      (remoteConfig.exitCode === 0 &&
        remoteConfig.stdout.trim() !== "" &&
        mergeConfig.exitCode === 0 &&
        mergeConfig.stdout.trim() !== "");
    const pushOptions: GitRunOptions = {
      read: false,
      timeoutMs: this.timeouts.pushMs ?? GIT_PUSH_TIMEOUT_MS,
      env: { GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
      ...(signal !== undefined ? { signal } : {}),
    };
    let pushResult: GitRunResult;
    try {
      pushResult = await runner.run(
        pushArgv(remote, head, branch),
        cwd,
        pushOptions
      );
    } catch (error: unknown) {
      const code: GitPullRequestCode =
        error instanceof GitUnavailableError && /timed out/i.test(error.message)
          ? "push-timeout"
          : "push-refused";
      log.info("Pull request not pushed", { code });
      return { code };
    }
    if (pushResult.exitCode !== 0) {
      const code = classifyPushFailure(
        `${pushResult.stderr}\n${pushResult.stdout}`
      );
      log.info("Pull request not pushed", { code });
      return { code };
    }
    if (!hadUpstream) {
      try {
        await runner.run(setUpstreamArgv(remote, branch), cwd, {
          read: false,
          ...(signal !== undefined ? { signal } : {}),
        });
      } catch {
        // Setting the upstream is a convenience: its failure does not fail the delivery.
      }
    }
    return { pushed: true };
  }

  private async confirmCreate(
    workspaceId: string,
    request: GitPullRequestRequest,
    options: GitTargetOptions,
    args: MaybeContextualArg<any>[],
    log: Logger
  ): Promise<GitPullRequestCreateResult> {
    const runner = this.gitRunner();
    const signal = options.signal;
    const target = await resolveTarget(runner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const cwd = target.checkoutRoot;

    const capture: { pushAddress?: string } = {};
    const view = await this.readState(
      workspaceId,
      { ...options, base: request.base },
      args,
      capture
    );
    if (view.blocked !== undefined) {
      // A base that no longer serves is a state that changed since the confirmation.
      const code: GitPullRequestCode =
        view.blocked === "base-not-found" ? "changed" : view.blocked;
      log.info("Pull request not created", { code });
      return { ok: false, code, pushed: false };
    }
    if (view.existing !== undefined) {
      return {
        ok: true,
        number: view.existing.number,
        url: view.existing.url,
        created: false,
      };
    }
    const same =
      view.host === request.host &&
      view.remote === request.remote &&
      view.repository === request.repository &&
      view.baseRepository === request.baseRepository &&
      view.branch === request.branch &&
      view.base === request.base &&
      view.head === request.head &&
      (view.remoteHead ?? null) === request.remoteHead;
    if (!same) {
      log.info("Pull request not created", { code: "changed" });
      return { ok: false, code: "changed", pushed: false };
    }

    const head = view.head as string;
    const remoteHead = view.remoteHead ?? null;
    const host = request.host;
    const pushedResult = await this.pushHead(
      {
        head,
        remoteHead,
        remote: request.remote,
        branch: request.branch,
        ...(capture.pushAddress !== undefined
          ? { pushAddress: capture.pushAddress }
          : {}),
      },
      cwd,
      signal,
      log
    );
    if ("code" in pushedResult) {
      return { ok: false, code: pushedResult.code, pushed: false };
    }
    const pushed = pushedResult.pushed;

    const [owner, name] = request.baseRepository.split("/") as [string, string];
    const [headOwner, headName] = request.repository.split("/") as [
      string,
      string,
    ];
    const fork = request.repository !== request.baseRepository;
    const payload: Record<string, unknown> = {
      title: request.title,
      body: request.description,
      base: request.base,
      head: fork ? `${headOwner}:${request.branch}` : request.branch,
      draft: request.draft,
    };
    if (fork) payload["head_repo"] = headName;

    const endpoint = `repos/${owner}/${name}/pulls`;
    let result: GitRunResult;
    try {
      result = await this._ghRunner.run(
        ["api", "--hostname", host, endpoint, "--input", "-"],
        this.ghOptions({
          stdin: JSON.stringify(payload),
          ...(signal !== undefined ? { signal } : {}),
        })
      );
    } catch (error: unknown) {
      if (error instanceof GhTimeoutError) {
        const existing = await this.existingOf(
          workspaceId,
          options,
          request.base,
          args
        );
        if (existing !== undefined) {
          return {
            ok: true,
            number: existing.number,
            url: existing.url,
            created: false,
          };
        }
        log.info("Pull request not created", { code: "create-failed" });
        return { ok: false, code: "create-failed", pushed };
      }
      const code = classifyCreateFailure(
        error instanceof Error ? error.message : ""
      );
      log.info("Pull request not created", { code });
      return { ok: false, code, pushed };
    }

    const combined = `${result.stderr}\n${result.stdout}`;
    if (result.exitCode !== 0) {
      if (saysAlreadyExists(combined)) {
        const existing = await this.existingOf(
          workspaceId,
          options,
          request.base,
          args
        );
        if (existing !== undefined) {
          return {
            ok: true,
            number: existing.number,
            url: existing.url,
            created: false,
          };
        }
      }
      const code = classifyCreateFailure(combined);
      log.info("Pull request not created", { code });
      return { ok: false, code, pushed };
    }
    let created: { number?: unknown; html_url?: unknown } | undefined;
    try {
      created = JSON.parse(result.stdout) as typeof created;
    } catch {
      created = undefined;
    }
    if (
      created !== undefined &&
      typeof created.number === "number" &&
      isPullRequestUrl(created.html_url, request.host)
    ) {
      log.info("Created a pull request", { number: created.number });
      return {
        ok: true,
        number: created.number,
        url: created.html_url as string,
        created: true,
      };
    }
    if (saysAlreadyExists(combined)) {
      const existing = await this.existingOf(
        workspaceId,
        options,
        request.base,
        args
      );
      if (existing !== undefined) {
        return {
          ok: true,
          number: existing.number,
          url: existing.url,
          created: false,
        };
      }
    }
    log.info("Pull request not created", { code: "create-failed" });
    return { ok: false, code: "create-failed", pushed };
  }

}
