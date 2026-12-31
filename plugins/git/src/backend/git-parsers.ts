/**
 * @module harness-git/backend/git-parsers
 * @description Pure git command builders and output parsers.
 * @summary Framework-free helpers used by the git services: argument lists,
 * porcelain, numstat, log, graph, worktree, branch and blame parsers, the
 * unified-diff line kinds, and the switch failure classifier.
 */
import type {
  GitBranchRow,
  GitErrorCode,
  GitGraphEntry,
  GitLineCounts,
  GitLogEntry,
  GitOperationError,
  GitStatusEntry,
  WorkspaceFilesGitBlame,
} from "../shared/contracts.js";
import { GIT_WORKTREE_BRANCH_PREFIX } from "../shared/contracts.js";

/** `git rev-parse --show-toplevel` — canonical repository root. */
export const topLevelArgv = (): string[] => ["rev-parse", "--show-toplevel"];

/** `git rev-parse --absolute-git-dir`. */
export const gitDirArgv = (): string[] => ["rev-parse", "--absolute-git-dir"];

/** `git rev-parse --is-inside-work-tree`. */
export const insideWorkTreeArgv = (): string[] => [
  "rev-parse",
  "--is-inside-work-tree",
];

/** `git rev-parse --abbrev-ref HEAD` — current branch (`HEAD` when detached). */
export const headBranchArgv = (): string[] => [
  "rev-parse",
  "--abbrev-ref",
  "HEAD",
];

/** `git rev-parse --short HEAD`. */
export const headShortArgv = (): string[] => ["rev-parse", "--short", "HEAD"];

/** `git for-each-ref refs/heads --format=%(refname:short)%00%(HEAD)%00%(objectname)`. */
export const forEachRefArgv = (): string[] => [
  "for-each-ref",
  "refs/heads",
  "--format=%(refname:short)%00%(HEAD)%00%(objectname)",
];

/**
 * `git status --porcelain` — worktree dirtiness and conflicts. Untracked files
 * and submodule changes are asked for explicitly: the repository's
 * configuration can hide them, and a removal relies on this answer.
 */
export const statusPorcelainArgv = (): string[] => [
  "status",
  "--porcelain",
  "--untracked-files=all",
  "--ignore-submodules=none",
];

/** `git status --porcelain=v1 -z --untracked-files=all`. */
export const statusPorcelainZArgv = (): string[] => [
  "status",
  "--porcelain=v1",
  "-z",
  "--untracked-files=all",
];

/** `git diff --name-only --diff-filter=U`. */
export const unmergedArgv = (): string[] => [
  "diff",
  "--name-only",
  "--diff-filter=U",
];

/** `git worktree list --porcelain` (with `-z` when supported). */
export const worktreeListArgv = (nul: boolean = false): string[] =>
  nul
    ? ["worktree", "list", "--porcelain", "-z"]
    : ["worktree", "list", "--porcelain"];

/** `git worktree add -b <branch> <path> <baseRef>`. */
export const worktreeAddArgv = (
  path: string,
  branch: string,
  baseRef: string
): string[] => ["worktree", "add", "-b", branch, path, baseRef];

/** `git worktree remove [--force] <path>`. */
export const worktreeRemoveArgv = (path: string, force: boolean): string[] =>
  force ? ["worktree", "remove", "--force", path] : ["worktree", "remove", path];

/** Count the commits of a branch that no other local or remote branch holds. */
export const branchOwnCommitsArgv = (name: string): string[] => [
  "rev-list",
  "--count",
  `refs/heads/${name}`,
  "--not",
  `--exclude=${name}`,
  "--branches",
  "--remotes",
];

/** `git rev-list --count <head>` without what a branch, tag or remote holds. */
export const unheldCommitsArgv = (head: string): string[] => [
  "rev-list",
  "--count",
  head,
  "--not",
  "--branches",
  "--tags",
  "--remotes",
];

/** `git update-ref -d refs/heads/<name> <oid>` — delete only if unmoved. */
export const branchDeleteAtArgv = (name: string, oid: string): string[] => [
  "update-ref",
  "-d",
  `refs/heads/${name}`,
  oid,
];

/** `git branch -D <name>`. */
export const branchDeleteForceArgv = (name: string): string[] => [
  "branch",
  "-D",
  name,
];

/** `git rev-parse --verify --quiet <rev>`. */
export const verifyRevArgv = (rev: string): string[] => [
  "rev-parse",
  "--verify",
  "--quiet",
  rev,
];

/** `git rev-parse --verify --quiet refs/heads/<branch>`. */
export const verifyRefArgv = (branch: string): string[] => [
  "rev-parse",
  "--verify",
  "--quiet",
  `refs/heads/${branch}`,
];

/** `git check-ref-format --branch <name>`. */
export const checkRefFormatArgv = (name: string): string[] => [
  "check-ref-format",
  "--branch",
  name,
];

/** `git switch --no-guess -- <branch>`. */
export const switchArgv = (branch: string): string[] => [
  "switch",
  "--no-guess",
  "--",
  branch,
];

/** `git switch --no-guess -c <name>`. */
export const createBranchArgv = (name: string): string[] => [
  "switch",
  "--no-guess",
  "-c",
  name,
];

/** Git markers whose presence means an operation is in progress. */
export const OPERATION_MARKERS = [
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "BISECT_LOG",
  "rebase-merge",
  "rebase-apply",
  "sequencer",
] as const;

/** Resolve every operation marker path in one spawn. */
export const operationMarkersArgv = (): string[] => [
  "rev-parse",
  ...OPERATION_MARKERS.flatMap((marker) => ["--git-path", marker]),
];

/** Resolve one operation marker path. */
export const gitPathArgv = (marker: string): string[] => [
  "rev-parse",
  "--git-path",
  marker,
];

/** Options of {@link diffArgv}. */
export interface DiffArgvOptions {
  /** Revision to diff from the worktree (instead of the index): `HEAD` or a commit hash. */
  readonly base?: string;
  /** Ignore whitespace changes (`git diff -w`). */
  readonly ignoreWhitespace?: boolean;
}

/**
 * `git diff --no-ext-diff --no-textconv --no-color -U3 ...`. `renamedFrom` is the old path of a
 * staged rename: git pairs the two sides only when both are named. With `base` the diff runs from
 * that revision (or the merge-base given by the caller) to the worktree, and `renamedFrom` names
 * the old side of a rename.
 */
export const diffArgv = (
  path: string | undefined,
  staged: boolean,
  renamedFrom?: string,
  options: DiffArgvOptions = {}
): string[] => {
  const args = ["diff", "--no-ext-diff", "--no-textconv", "--no-color", "-U3"];
  if (options.ignoreWhitespace === true) args.push("-w");
  if (staged && options.base === undefined) args.push("--cached");
  if (renamedFrom !== undefined) args.push("-M");
  if (options.base !== undefined) args.push(options.base);
  if (path !== undefined) {
    args.push("--", ...(renamedFrom === undefined ? [] : [renamedFrom]), path);
  }
  return args;
};

/** `git show --no-ext-diff --no-textconv --no-color [--format=] -m --first-parent <hash>`; `-w` ignores whitespace. */
export const commitDiffArgv = (hash: string, ignoreWhitespace: boolean = false): string[] => [
  "show",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  ...(ignoreWhitespace ? ["-w"] : []),
  "--format=",
  "-m",
  "--first-parent",
  hash,
];

/** `git show <rev>:<path>`. */
export const showFileAtRevArgv = (rev: string, path: string): string[] => [
  "show",
  `${rev}:${path}`,
];

/** `git log -n <count> --skip <skip>` with the tab-separated row format. */
export const logArgv = (count: number, skip: number): string[] => [
  "log",
  "-n",
  String(count),
  "--skip",
  String(skip),
  "--decorate=short",
  "--pretty=format:%h%x1f%s%x1f%an%x1f%ai%x1f%H%x1f%D",
];

/** Graph log with full message and decorations. */
export const graphArgv = (
  limit: number,
  refs: readonly string[]
): string[] => [
  "log",
  "--topo-order",
  "--parents",
  "--decorate=short",
  ...refs,
  "--format=%H%x00%P%x00%an%x00%at%x00%D%x00%s%x00%B%x1e",
  "--max-count",
  String(limit),
];

/** `git blame --line-porcelain -L <line>,<line> -- <path>`. */
export const blameArgv = (path: string, line: number): string[] => [
  "blame",
  "--no-textconv",
  "--line-porcelain",
  "-L",
  `${line},${line}`,
  "--",
  path,
];

/** `git rev-list --left-right --count HEAD...@{upstream}`. */
export const revListCountArgv = (): string[] => [
  "rev-list",
  "--left-right",
  "--count",
  "HEAD...@{upstream}",
];

/** `git rev-parse --abbrev-ref --symbolic-full-name @{upstream}`. */
export const upstreamArgv = (): string[] => [
  "rev-parse",
  "--abbrev-ref",
  "--symbolic-full-name",
  "@{upstream}",
];

/** `git config --get branch.<branch>.remote` — configured upstream remote, even without a local reference. */
export const upstreamRemoteConfigArgv = (branch: string): string[] => [
  "config",
  "--get",
  `branch.${branch}.remote`,
];

/** `git config --get branch.<branch>.merge` — configured upstream merge ref, even without a local reference. */
export const upstreamMergeConfigArgv = (branch: string): string[] => [
  "config",
  "--get",
  `branch.${branch}.merge`,
];

/** `git add -A [-- <path>]`. */
export const stageArgv = (path: string | undefined): string[] => [
  "add",
  "-A",
  ...(path !== undefined ? ["--", path] : []),
];

/** `git reset -q [-- <path> [<renamedFrom>]]` — unstage a path, both sides of a rename. */
export const unstageArgv = (
  path: string | undefined,
  renamedFrom?: string
): string[] => [
  "reset",
  "-q",
  ...(path !== undefined ? ["--", path] : []),
  ...(path !== undefined && renamedFrom !== undefined ? [renamedFrom] : []),
];

/** `git diff --cached --name-status -z -M --diff-filter=R` — staged renames. */
export const stagedRenamesArgv = (): string[] => [
  "diff",
  "--cached",
  "--name-status",
  "-z",
  "-M",
  "--diff-filter=R",
];

/** `git commit -F - [-- <paths...>]` (message on standard input; only the named paths when given). */
export const commitArgv = (paths?: readonly string[]): string[] => [
  "commit",
  "-F",
  "-",
  ...(paths && paths.length > 0 ? ["--", ...paths] : []),
];

/** `git add -A -- <paths...>` — literal pathspecs come from the runner. */
export const addPathsArgv = (paths: readonly string[]): string[] => ["add", "-A", "--", ...paths];

/** `git merge-base <left> <right>`. */
export const mergeBaseArgv = (left: string, right: string): string[] => ["merge-base", left, right];

/** `git symbolic-ref --short refs/remotes/<remote>/HEAD` — the remote default branch. */
export const remoteHeadArgv = (remote: string): string[] => [
  "symbolic-ref",
  "--short",
  `refs/remotes/${remote}/HEAD`,
];

/** `git diff --name-status -z -M <base>` — files differing between `base` and the worktree. */
export const branchChangesStatusArgv = (base: string): string[] => [
  "diff",
  "--no-ext-diff",
  "--no-textconv",
  "--name-status",
  "-z",
  "-M",
  base,
];

/** `git diff --numstat -z -M <base>` — line counts between `base` and the worktree. */
export const branchChangesNumstatArgv = (base: string): string[] => [
  "diff",
  "--no-ext-diff",
  "--no-textconv",
  "--numstat",
  "-z",
  "-M",
  base,
];

/** `git diff <from>...<to>` style `<from>..<to>` count: `git rev-list --count <from>..<to>`. */
export const commitCountArgv = (from: string, to: string): string[] => [
  "rev-list",
  "--count",
  `${from}..${to}`,
];

/**
 * `git push --porcelain --no-follow-tags --recurse-submodules=no --set-upstream <remote> <head>:refs/heads/<branch>`.
 * Never forces.
 */
export const pushSetUpstreamArgv = (
  remote: string,
  head: string,
  branch: string
): string[] => [
  "push",
  "--porcelain",
  "--no-follow-tags",
  "--recurse-submodules=no",
  "--set-upstream",
  remote,
  `${head}:refs/heads/${branch}`,
];

/** `git checkout -- <path>` — discard one path's worktree changes. */
export const discardArgv = (path: string): string[] => [
  "checkout",
  "--",
  path,
];

/** `git revert --no-edit <hash>`. */
export const revertArgv = (hash: string): string[] => [
  "revert",
  "--no-edit",
  hash,
];

/** `git cherry-pick <hash>`. */
export const cherryPickArgv = (hash: string): string[] => [
  "cherry-pick",
  hash,
];

/** `git branches` names for the branch filter. */
export const branchNamesArgv = (): string[] => [
  "for-each-ref",
  "--format=%(refname:short)",
  "refs/heads",
];

/** `git symbolic-ref --short HEAD` — checked-out branch name, also before the first commit; fails when detached. */
export const currentBranchArgv = (): string[] => [
  "symbolic-ref",
  "--short",
  "HEAD",
];

/** `git for-each-ref --format=%(push:remotename) refs/heads/<branch>` — remote git would push to. */
export const pushRemoteArgv = (branch: string): string[] => [
  "for-each-ref",
  "--format=%(push:remotename)",
  `refs/heads/${branch}`,
];

/** `git remote` — configured remote names. */
export const remotesArgv = (): string[] => ["remote"];

/** `git remote get-url --push --all <remote>` — every push address, one per line. */
export const remotePushUrlsArgv = (remote: string): string[] => [
  "remote",
  "get-url",
  "--push",
  "--all",
  remote,
];

/** `git rev-parse --verify --quiet <rev>^{commit}` — resolves only when it names a commit here. */
export const verifyCommitArgv = (rev: string): string[] => [
  "rev-parse",
  "--verify",
  "--quiet",
  `${rev}^{commit}`,
];

/** `git merge-base --is-ancestor <ancestor> <descendant>`. */
export const isAncestorArgv = (
  ancestor: string,
  descendant: string
): string[] => ["merge-base", "--is-ancestor", ancestor, descendant];

/**
 * `git rev-list --count <head> --not <excluded...>` — commits to push;
 * excluded entries are commit ids or a `--remotes=<remote>` option.
 */
export const revListNotArgv = (
  head: string,
  excluded: readonly string[]
): string[] => ["rev-list", "--count", head, "--not", ...excluded];

/** `git log -n <limit> --format=%H%x1f%s <head> --not <excluded...>`, newest first. */
export const prPushListArgv = (
  head: string,
  excluded: readonly string[],
  limit: number
): string[] => [
  "log",
  "-n",
  String(limit),
  "--format=%H%x1f%s",
  head,
  "--not",
  ...excluded,
];

/** `git log --reverse --format=%H%x1f%s%x1f%b%x1e <from>..<head>` — commits with bodies. */
export const prRangeCommitsArgv = (from: string, head: string): string[] => [
  "log",
  "--reverse",
  "--format=%H%x1f%s%x1f%b%x1e",
  `${from}..${head}`,
];

/** `git log --reverse -n <limit> --format=%H%x1f%s%x1f%b%x1e <head> --not <excluded...>`. */
export const prPushDetailArgv = (
  head: string,
  excluded: readonly string[],
  limit: number
): string[] => [
  "log",
  "--reverse",
  "-n",
  String(limit),
  "--format=%H%x1f%s%x1f%b%x1e",
  head,
  "--not",
  ...excluded,
];

/** `git push --porcelain --no-follow-tags --recurse-submodules=no <remote> <head>:refs/heads/<branch>`. */
export const pushArgv = (
  remote: string,
  head: string,
  branch: string
): string[] => [
  "push",
  "--porcelain",
  "--no-follow-tags",
  "--recurse-submodules=no",
  remote,
  `${head}:refs/heads/${branch}`,
];

/** `git branch --set-upstream-to=refs/remotes/<remote>/<branch> <branch>`. */
export const setUpstreamArgv = (remote: string, branch: string): string[] => [
  "branch",
  `--set-upstream-to=refs/remotes/${remote}/${branch}`,
  branch,
];

/** `git rev-list --count <from>..<head>` — commits of the branch that the base does not have. */
export const rangeCountArgv = (from: string, head: string): string[] => [
  "rev-list",
  "--count",
  `${from}..${head}`,
];

/**
 * `git fetch --no-tags --recurse-submodules=no <remote> +refs/heads/<branch>:refs/remotes/<remote>/<branch>`
 * @param {string} remote - configured remote name.
 * @param {string} branch - branch on the remote.
 * @return {string[]} the argv of the fetch.
 * @function fetchArgv
 */
export const fetchArgv = (remote: string, branch: string): string[] => [
  "fetch",
  "--no-tags",
  "--recurse-submodules=no",
  remote,
  `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`,
];

/**
 * `git merge --ff-only -- <ref>` — moves the checked-out branch ahead, never creates a commit.
 * @param {string} ref - branch or remote-tracking reference to move to.
 * @return {string[]} the argv of the fast-forward merge.
 * @function fastForwardArgv
 */
export const fastForwardArgv = (ref: string): string[] => [
  "merge",
  "--ff-only",
  "--",
  ref,
];

/** `git diff --no-ext-diff --no-textconv --no-color -U3 <from>...<head>`. */
export const rangeDiffArgv = (from: string, head: string): string[] => [
  "diff",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  "-U3",
  `${from}...${head}`,
];

/** `git log --format=%s <from>..<head>` — subjects of the commits of the branch. */
export const rangeSubjectsArgv = (from: string, head: string): string[] => [
  "log",
  "--format=%s",
  `${from}..${head}`,
];

/**
 * @description Parse `git status --porcelain=v1 -z` into entries
 * @summary Rename and copy entries carry the origin path as the next NUL field;
 * the new path is the display path and the origin field is skipped.
 * @param {string} output - raw NUL-framed porcelain output.
 * @return {GitStatusEntry[]} parsed entries in git order.
 * @function parsePorcelainZ
 */
export function parsePorcelainZ(output: string): GitStatusEntry[] {
  const tokens = output.split("\0");
  const entries: GitStatusEntry[] = [];
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index]!;
    index += 1;
    if (token === "") continue;
    const xy = token.slice(0, 2);
    const rest = token.slice(3);
    entries.push({ path: rest, xy });
    if (
      (xy[0] === "R" || xy[0] === "C") &&
      tokens[index] !== undefined &&
      tokens[index] !== ""
    ) {
      index += 1;
    }
  }
  return entries;
}

/**
 * @description Count dirty, untracked and conflict rows of a plain porcelain
 * @param {string} stdout - `git status --porcelain` output.
 * @return {{ dirtyFiles: number; untrackedFiles: number; conflicts: number }} counts.
 * @function parsePorcelain
 */
export function parsePorcelain(stdout: string): {
  dirtyFiles: number;
  untrackedFiles: number;
  conflicts: number;
} {
  let dirtyFiles = 0;
  let untrackedFiles = 0;
  let conflicts = 0;
  const unmerged = new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);
  for (const line of stdout.split("\n")) {
    if (line === "") continue;
    const xy = line.slice(0, 2);
    if (unmerged.has(xy)) conflicts += 1;
    else if (xy.startsWith("??")) untrackedFiles += 1;
    else dirtyFiles += 1;
  }
  return { dirtyFiles, untrackedFiles, conflicts };
}

/**
 * @description Keep literal status pathspecs below the command-line ceiling
 * @param {string} raw - raw porcelain `-z` output.
 * @return {string[] | undefined} the pathspec list, or undefined when past the byte cap.
 * @function numstatPathsOf
 */
export function numstatPathsOf(raw: string): string[] | undefined {
  const fields = raw.split("\0");
  const paths: string[] = [];
  const seen = new Set<string>();
  let bytes = 0;
  const add = (path: string): boolean => {
    if (path === "" || seen.has(path)) return true;
    bytes += Buffer.byteLength(path) + 1;
    if (bytes > 8000) return false;
    paths.push(path);
    seen.add(path);
    return true;
  };
  for (let index = 0; index < fields.length; index += 1) {
    const record = fields[index]!;
    if (record === "") continue;
    const xy = record.slice(0, 2);
    if (xy !== "??" && !add(record.slice(3))) return undefined;
    if ((xy[0] === "R" || xy[0] === "C") && fields[index + 1] !== undefined) {
      if (!add(fields[index + 1]!)) return undefined;
      index += 1;
    }
  }
  return paths;
}

/**
 * @description Parse `git diff --numstat -z` rows
 * @param {string} output - raw numstat output.
 * @return {Map<string, GitLineCounts>} counts by path.
 * @function parseNumstat
 */
export function parseNumstat(output: string): Map<string, GitLineCounts> {
  const counts = new Map<string, GitLineCounts>();
  const fields = output.split("\0");
  for (let index = 0; index < fields.length; index += 1) {
    const record = fields[index]!;
    if (record === "") continue;
    const first = record.indexOf("\t");
    const second = first < 0 ? -1 : record.indexOf("\t", first + 1);
    if (second < 0) continue;
    const added = record.slice(0, first);
    const deleted = record.slice(first + 1, second);
    let path = record.slice(second + 1);
    if (path === "") {
      path = fields[index + 2] ?? "";
      index += 2;
    }
    if (path === "") continue;
    counts.set(
      path,
      added === "-" || deleted === "-"
        ? { binary: true }
        : { additions: Number(added), deletions: Number(deleted) }
    );
  }
  return counts;
}

/** One raw worktree porcelain record. */
export interface GitWorktreeRecord {
  path: string;
  branch: string;
  head: string;
  locked: boolean;
  prunable: boolean;
}

/**
 * @description Parse `git worktree list --porcelain` output
 * @summary Accepts NUL-framed (`-z`) and newline-framed output. The branch is
 * `HEAD` when detached.
 * @param {string} output - raw porcelain output.
 * @return {GitWorktreeRecord[]} parsed records in git order.
 * @function parseWorktreeList
 */
export function parseWorktreeList(output: string): GitWorktreeRecord[] {
  const rows: GitWorktreeRecord[] = [];
  let path: string | undefined;
  let branch = "HEAD";
  let head = "";
  let locked = false;
  let prunable = false;
  const flush = (): void => {
    if (path !== undefined) {
      rows.push({ path, branch, head, locked, prunable });
    }
    path = undefined;
    branch = "HEAD";
    head = "";
    locked = false;
    prunable = false;
  };
  const sep = output.includes("\0") ? "\0" : "\n";
  const framed = output.endsWith(sep) ? output : `${output}${sep}`;
  for (const line of framed.split(sep)) {
    if (line === "") {
      flush();
    } else if (line.startsWith("worktree ")) {
      path = line.slice("worktree ".length);
    } else if (line.startsWith("branch refs/heads/")) {
      branch = line.slice("branch refs/heads/".length);
    } else if (line.startsWith("HEAD ")) {
      head = line.slice("HEAD ".length).trim();
    } else if (line === "locked" || line.startsWith("locked ")) {
      locked = true;
    } else if (line === "prunable" || line.startsWith("prunable ")) {
      prunable = true;
    }
  }
  return rows;
}

/** Branch names checked out in any worktree. */
export function parseWorktreeBranches(output: string): string[] {
  const branches: string[] = [];
  for (const row of parseWorktreeList(output)) {
    if (
      row.branch !== "HEAD" &&
      !branches.includes(row.branch)
    ) {
      branches.push(row.branch);
    }
  }
  return branches;
}

/**
 * @description Parse `git for-each-ref refs/heads --format=...` rows
 * @param {string} stdout - raw output.
 * @return {GitBranchRow[]} branches sorted by name.
 * @function parseBranches
 */
export function parseBranches(stdout: string): GitBranchRow[] {
  const rows: GitBranchRow[] = [];
  for (const line of stdout.split("\n")) {
    if (line === "") continue;
    const [name, head, oid] = line.split("\u0000");
    if (name === undefined || head === undefined || oid === undefined) continue;
    rows.push({ name, current: head === "*" });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}

/**
 * @description Parse `git log` tab-separated rows
 * @param {string} output - raw output of {@link logArgv}.
 * @return {GitLogEntry[]} parsed rows.
 * @function parseLogLines
 */
export function parseLogLines(output: string): GitLogEntry[] {
  const rows: GitLogEntry[] = [];
  for (const line of output.split("\n")) {
    if (line === "") continue;
    const [hash, subject, author, date, hashFull, refs] = line.split("\x1f");
    if (hash === undefined || subject === undefined) continue;
    rows.push({
      hash,
      subject,
      author: author ?? "",
      date: date ?? "",
      hashFull: hashFull ?? hash,
      refs: refs ?? "",
    });
  }
  return rows;
}

/**
 * @description Parse graph rows (`%H %P %an %at %D %s %B` split by `\x1e`)
 * @param {string} output - raw graph log output.
 * @return {GitGraphEntry[]} parsed entries newest first.
 * @function parseGraphRows
 */
export function parseGraphRows(output: string): GitGraphEntry[] {
  const entries: GitGraphEntry[] = [];
  for (const raw of output.split("\x1e")) {
    const fields = raw.replace(/^\n+/, "").split("\0");
    const [hashFull, parentsRaw, author, timeRaw, decoration, subject, message] =
      fields;
    if (!hashFull) continue;
    const refs: string[] = [];
    for (const ref of (decoration ?? "").split(", ").filter(Boolean)) {
      if (ref.startsWith("HEAD -> ")) {
        refs.push("HEAD", ref.slice("HEAD -> ".length));
      } else {
        refs.push(ref);
      }
    }
    entries.push({
      hash: hashFull.slice(0, 7),
      hashFull,
      parents: parentsRaw ? parentsRaw.split(" ").filter(Boolean) : [],
      subject: subject ?? "",
      message: (message ?? "").replace(/\n+$/, ""),
      author: author ?? "",
      authorTime: Number(timeRaw ?? "0"),
      refs: [...new Set(refs)],
    });
  }
  return entries;
}

/**
 * @description Parse one `git blame --line-porcelain` row
 * @param {string} raw - raw blame output for one line.
 * @param {number} line - the requested 1-based line.
 * @return {WorkspaceFilesGitBlame | null} the row, or null without a committed source.
 * @function parseBlame
 */
export function parseBlame(
  raw: string,
  line: number
): WorkspaceFilesGitBlame | null {
  let author = "";
  let timestamp = 0;
  let summary = "";
  let commit = "";
  for (const record of raw.split("\n")) {
    if (commit === "" && /^[\^]?[0-9a-f]{40} \d+ \d+/.test(record)) {
      commit = record.split(" ")[0]!.replace(/^\^/, "");
    } else if (record.startsWith("author ")) {
      author = record.slice(7);
    } else if (record.startsWith("author-time ")) {
      timestamp = Number(record.slice(12)) || 0;
    } else if (record.startsWith("summary ")) {
      summary = record.slice(8);
    }
  }
  if (author === "") return null;
  return {
    author,
    date: new Date(timestamp * 1000).toISOString(),
    summary,
    commit: commit || String(line),
  };
}

/** One parsed unified diff row. */
interface ParsedHunkRow {
  kind: "context" | "del" | "add";
  newLine?: number;
}

/**
 * @description Compute the changed lines of the new side of a unified diff
 * @summary Pairs removed and added runs as rewrites (`changed`), reports pure
 * additions as `added`, and anchors a pure removal at the previous new line as
 * `removed`.
 * @param {string} diffText - unified diff output.
 * @return {Map<number, "added" | "changed" | "removed">} kinds by 1-based new line.
 * @function parseDiffLineKinds
 */
export function parseDiffLineKinds(
  diffText: string
): Map<number, "added" | "changed" | "removed"> {
  const result = new Map<number, "added" | "changed" | "removed">();
  let rows: ParsedHunkRow[] = [];
  let newLine = 0;
  const flush = (): void => {
    if (rows.length === 0) return;
    const paired = pairHunkRows(rows);
    let lastNew = 0;
    for (const row of paired) {
      if (row.newLine !== undefined) lastNew = row.newLine;
      if (row.kind === "mod" && row.newLine !== undefined) {
        result.set(row.newLine, "changed");
      } else if (row.kind === "add" && row.newLine !== undefined) {
        result.set(row.newLine, "added");
      } else if (row.kind === "del") {
        const anchor = Math.max(1, lastNew);
        if (!result.has(anchor)) result.set(anchor, "removed");
      }
    }
    rows = [];
  };
  for (const line of diffText.split("\n")) {
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      flush();
      newLine = Number(header[1]);
      continue;
    }
    if (line.startsWith("@@")) {
      flush();
      continue;
    }
    if (
      line.startsWith("diff --git ") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ") ||
      line.startsWith("\\ No newline")
    ) {
      continue;
    }
    if (line.startsWith("+")) {
      rows.push({ kind: "add", newLine });
      newLine += 1;
    } else if (line.startsWith("-")) {
      rows.push({ kind: "del" });
    } else if (line.startsWith(" ")) {
      rows.push({ kind: "context", newLine });
      newLine += 1;
    }
  }
  flush();
  return result;
}

type PairedHunkRow =
  | { kind: "context" | "del" | "add" | "mod"; newLine?: number; oldLine?: number };

function pairHunkRows(rows: readonly ParsedHunkRow[]): PairedHunkRow[] {
  const out: PairedHunkRow[] = rows.map((row) => ({ ...row }));
  let k = 0;
  while (k < out.length) {
    if (out[k]!.kind !== "del") {
      k += 1;
      continue;
    }
    const delStart = k;
    while (k < out.length && out[k]!.kind === "del") k += 1;
    const addStart = k;
    while (k < out.length && out[k]!.kind === "add") k += 1;
    const pairs = Math.min(addStart - delStart, k - addStart);
    for (let p = 0; p < pairs; p += 1) {
      out[delStart + p] = { ...out[delStart + p]!, kind: "mod" };
      out[addStart + p] = { ...out[addStart + p]!, kind: "mod" };
    }
  }
  return out;
}

/** Stderr pattern that maps onto an overwrite guard code. */
interface OverwritePattern {
  code: Extract<
    GitErrorCode,
    | "tracked-changes-would-be-overwritten"
    | "untracked-changes-would-be-overwritten"
  >;
  header: RegExp;
}

const OVERWRITE_PATTERNS: OverwritePattern[] = [
  {
    code: "tracked-changes-would-be-overwritten",
    header:
      /Your local changes to the following files would be overwritten by checkout/,
  },
  {
    code: "untracked-changes-would-be-overwritten",
    header:
      /The following untracked working tree files would be overwritten by checkout/,
  },
  {
    code: "tracked-changes-would-be-overwritten",
    header: /Your local changes to the following files would be overwritten by merge/,
  },
];

/**
 * @description Extract the blocked-file list following an overwrite header
 * @param {string} stderr - full git stderr.
 * @param {RegExp} header - matched header pattern.
 * @return {{ paths: string[]; moreFiles: number }} up to two paths plus the rest count.
 * @function extractBlockedPaths
 */
export function extractBlockedPaths(
  stderr: string,
  header: RegExp
): { paths: string[]; moreFiles: number } {
  const start = stderr.indexOf("\n", stderr.search(header));
  if (start === -1) return { paths: [], moreFiles: 0 };
  const paths: string[] = [];
  for (const line of stderr.slice(start + 1).split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "" || !line.startsWith("\t")) break;
    const quoted = /^"(.+)"$/.exec(trimmed);
    const path =
      quoted === null
        ? trimmed.replace(/\\(.)/g, "$1")
        : (quoted[1] ?? "").replace(/\\(.)/g, "$1");
    paths.push(path);
  }
  return { paths: paths.slice(0, 2), moreFiles: Math.max(0, paths.length - 2) };
}

/**
 * @description Classify a failed switch or branch creation stderr
 * @param {string} stderr - git stderr.
 * @return {GitOperationError} the stable error.
 * @function classifySwitchFailure
 */
export function classifySwitchFailure(stderr: string): GitOperationError {
  const head = stderr.trim().split("\n")[0] ?? stderr;
  for (const pattern of OVERWRITE_PATTERNS) {
    if (pattern.header.test(stderr)) {
      const { paths, moreFiles } = extractBlockedPaths(stderr, pattern.header);
      return { code: pattern.code, message: head, paths, moreFiles };
    }
  }
  if (
    /did not match any file\(s\) known to git|invalid reference|not a valid branch/.test(
      stderr
    )
  ) {
    return { code: "target-branch-not-found", message: head };
  }
  if (/already used by worktree|is already checked out at/.test(stderr)) {
    return { code: "branch-in-other-worktree", message: head };
  }
  if (/local changes to the following files would be overwritten/.test(stderr)) {
    return { code: "tracked-changes-would-be-overwritten", message: head };
  }
  return { code: "internal", message: head || "git switch failed" };
}

/** Re-export the worktree branch prefix used by callers. */
export { GIT_WORKTREE_BRANCH_PREFIX };

/** `git rev-parse <rev>` — resolves a revision to its object id. */
export const revParseArgv = (rev: string): string[] => ["rev-parse", rev];

/** `git rev-parse --git-common-dir` — shared git directory of every worktree. */
export const gitCommonDirArgv = (): string[] => [
  "rev-parse",
  "--git-common-dir",
];

/** `git rev-parse HEAD` of a folder. */
export const revParseHeadArgv = (): string[] => ["rev-parse", "HEAD"];

/** `git rev-list --count <since>..<branch>` — commits of the branch after `since`. */
export const rangeCountOfArgv = (since: string, branch: string): string[] => [
  "rev-list",
  "--count",
  `${since}..${branch}`,
];

/** `git diff --numstat -z --no-renames <since>..<branch>`. */
export const numstatRangeArgv = (since: string, branch: string): string[] => [
  "diff",
  "--numstat",
  "-z",
  "--no-renames",
  `${since}..${branch}`,
];

/** `git diff --no-color --no-ext-diff --find-renames <from> <to>`. */
export const treeDiffArgv = (from: string, to: string): string[] => [
  "diff",
  "--no-color",
  "--no-ext-diff",
  "--find-renames",
  from,
  to,
];

/** `git diff --no-color --no-ext-diff --find-renames --stat <from> <to>`. */
export const treeDiffStatArgv = (from: string, to: string): string[] => [
  "diff",
  "--no-color",
  "--no-ext-diff",
  "--find-renames",
  "--stat",
  from,
  to,
];

/** `git diff --no-color --no-ext-diff --find-renames --name-only -z <from> <to>`. */
export const treeDiffNamesZArgv = (from: string, to: string): string[] => [
  "diff",
  "--no-color",
  "--no-ext-diff",
  "--find-renames",
  "--name-only",
  "-z",
  from,
  to,
];

/** `git diff --name-only -z HEAD...<branch>` — paths a merge of `branch` would change. */
export const rangeDiffNamesZArgv = (branch: string): string[] => [
  "diff",
  "--name-only",
  "-z",
  `HEAD...${branch}`,
];

/** `git diff --name-only --diff-filter=U -z` — unmerged paths. */
export const unmergedFilesZArgv = (): string[] => [
  "diff",
  "--name-only",
  "--diff-filter=U",
  "-z",
];

/** `git merge --no-ff --no-edit -m <message> -- <branch>`. */
export const mergeNoFfArgv = (message: string, branch: string): string[] => [
  "merge",
  "--no-ff",
  "--no-edit",
  "-m",
  message,
  "--",
  branch,
];

/** `git merge --abort`. */
export const mergeAbortArgv = (): string[] => ["merge", "--abort"];

/** `git merge --ff-only <ref>`. */
export const mergeFfOnlyArgv = (ref: string): string[] => [
  "merge",
  "--ff-only",
  ref,
];

/** `git diff --cached --quiet` — 0 when nothing is staged. */
export const stagedQuietArgv = (): string[] => [
  "diff",
  "--cached",
  "--quiet",
];

/** `git read-tree HEAD` — fills a fresh index with the commit tree. */
export const readTreeArgv = (): string[] => ["read-tree", "HEAD"];

/** `git write-tree` — writes the index as a tree and prints its id. */
export const writeTreeArgv = (): string[] => ["write-tree"];

/**
 * `git reflog show --format=%H HEAD` — every commit the folder's HEAD held,
 * newest first.
 */
export const reflogArgv = (): string[] => [
  "reflog",
  "show",
  "--format=%H",
  "HEAD",
];

/** `git for-each-ref --contains <commit> --format=%(refname:short) refs/heads`. */
export const branchesContainingArgv = (commit: string): string[] => [
  "for-each-ref",
  "--contains",
  commit,
  "--format=%(refname:short)",
  "refs/heads",
];

/** `git ls-files --others --ignored --exclude-from=<file> -z`. */
export const ignoredFromFileArgv = (file: string): string[] => [
  "ls-files",
  "--others",
  "--ignored",
  `--exclude-from=${file}`,
  "-z",
];

/** `git ls-files --others --ignored --exclude-standard -z`. */
export const ignoredStandardArgv = (): string[] => [
  "ls-files",
  "--others",
  "--ignored",
  "--exclude-standard",
  "-z",
];

/** One record of `git diff --name-status -z`. */
export interface NameStatusRecord {
  /** Status letter (`A`, `M`, `D`, `R`, `C`…); the score of a rename is dropped. */
  letter: string;
  /** Repository-relative path; the new path for a rename or copy. */
  path: string;
  /** Old path of a rename or copy. */
  from?: string;
}

/**
 * @description Parse `git diff --name-status -z` output
 * @summary Rename and copy records carry the old and the new path as the next two NUL fields;
 * other records carry one path field.
 * @param {string} output - raw NUL-framed output.
 * @return {NameStatusRecord[]} parsed records in git order.
 * @function parseNameStatusZ
 */
export function parseNameStatusZ(output: string): NameStatusRecord[] {
  const fields = output.split("\0");
  const records: NameStatusRecord[] = [];
  for (let index = 0; index < fields.length; ) {
    const status = fields[index] ?? "";
    if (status === "") {
      index += 1;
      continue;
    }
    const letter = status[0] ?? "M";
    if (letter === "R" || letter === "C") {
      const from = fields[index + 1] ?? "";
      const path = fields[index + 2] ?? "";
      if (path !== "") records.push({ letter, path, from });
      index += 3;
      continue;
    }
    const path = fields[index + 1] ?? "";
    if (path !== "") records.push({ letter, path });
    index += 2;
  }
  return records;
}

/** Describes why a `git push` was refused, from its stderr; `null` when it looks accepted. */
export function pushFailureCode(stderr: string): "behind" | "push-signed-out" | "push-refused" {
  if (/non-fast-forward|fetch first|\[rejected\].*\(fetch first\)|Updates were rejected because the remote contains work/i.test(stderr)) {
    return "behind";
  }
  if (
    /Authentication failed|could not read (?:Username|Password)|Permission denied|terminal prompts disabled|not authorized|Access denied|HTTP Basic: Access denied|requested URL returned error: 401|repository not found/i.test(
      stderr
    )
  ) {
    return "push-signed-out";
  }
  return "push-refused";
}
