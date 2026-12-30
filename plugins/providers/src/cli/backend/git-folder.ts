import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** Longest wait for `git rev-parse` before the workspace counts as having no git folder. */
const GIT_TIMEOUT_MS = 3_000;

/**
 * @description The git folders of one workspace, as `git` itself reports them
 * @summary `dir` is the git folder of the workspace, `commonDir` the folder shared by its
 * worktrees, `hooks` the hooks folder (`core.hooksPath` included), `config` and `configWorktree`
 * the files a command could use to redirect the hooks folder, and `entry` the `.git` file or
 * folder of the repository root. `inside` is true only for a plain checkout whose git folder sits
 * in the workspace; a worktree has its `dir` and `commonDir` outside the workspace.
 * @interface WorkspaceGitFolder
 * @category Providers
 */
export interface WorkspaceGitFolder {
  /** Real path of `git rev-parse --absolute-git-dir`. */
  dir: string;
  /** Real path of `git rev-parse --git-common-dir`. */
  commonDir: string;
  /** Real path of `git rev-parse --git-path hooks`. */
  hooks: string;
  /** Real path of the `config` file of the git folder. */
  config: string;
  /** Real path of the `config.worktree` file of the git folder. */
  configWorktree: string;
  /** Real path of the `.git` entry of the repository root (a folder, or a file in a worktree). */
  entry: string;
  /** Whether the git folder is the common folder and sits inside the workspace. */
  inside: boolean;
  /** Whether the workspace is a linked worktree (`dir` differs from `commonDir`). */
  worktree: boolean;
}

/**
 * @description Whether a real path is inside a folder
 * @param {string} root - the folder.
 * @param {string} target - the path asked about.
 * @return {boolean} `true` when `target` is `root` or a path below it.
 * @function isInsideFolder
 * @category Providers
 */
export function isInsideFolder(root: string, target: string): boolean {
  const relationship = relative(resolve(root), resolve(target));
  return relationship !== ".." && !relationship.startsWith(`..${sep}`) && !isAbsolute(relationship);
}

/** Real path of a place, or of its nearest existing parent joined with what is missing. */
async function realPath(path: string): Promise<string> {
  const absolute = resolve(path);
  try {
    return await realpath(absolute);
  } catch {
    const parent = dirname(absolute);
    if (parent === absolute) return absolute;
    return join(await realPath(parent), relative(parent, absolute));
  }
}

/** The four `git rev-parse` lines, or `undefined` when the folder is not inside a git repository. */
function gitRevParse(cwd: string): Promise<string[] | undefined> {
  return new Promise((done) => {
    execFile(
      "git",
      [
        "rev-parse",
        "--absolute-git-dir",
        "--git-common-dir",
        "--git-path",
        "hooks",
        "--show-toplevel",
      ],
      {
        cwd,
        timeout: GIT_TIMEOUT_MS,
        windowsHide: true,
        env: {
          PATH: process.env.PATH ?? "",
          ...(process.env.HOME ? { HOME: process.env.HOME } : {}),
          ...(process.platform === "win32" && process.env.SystemRoot
            ? { SystemRoot: process.env.SystemRoot }
            : {}),
          GIT_TERMINAL_PROMPT: "0",
          LC_ALL: "C",
        },
      },
      (error, stdout) => {
        if (error) return done(undefined);
        const lines = stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        done(lines.length >= 4 ? lines.slice(0, 4) : undefined);
      }
    );
  });
}

/** A path printed by `git rev-parse`, made absolute and real. */
async function gitPath(cwd: string, value: string): Promise<string> {
  return realPath(isAbsolute(value) ? value : resolve(cwd, value));
}

/**
 * @description The git folders of a workspace, found by git itself
 * @summary Runs `git rev-parse` in the workspace with a minimal environment and a short time
 * limit; any failure counts as no git folder. A worktree has its `dir` and `commonDir` outside the
 * workspace, so `inside` stays false there and its git folder is not opened.
 * @param {string} cwd - the workspace folder.
 * @return {Promise<WorkspaceGitFolder | undefined>} the folders, or `undefined` when `cwd` is not in
 * a git repository or git does not answer.
 * @function resolveWorkspaceGit
 * @category Providers
 */
export async function resolveWorkspaceGit(
  cwd: string
): Promise<WorkspaceGitFolder | undefined> {
  const lines = await gitRevParse(cwd);
  if (!lines) return undefined;
  const [rawDir, rawCommon, rawHooks, rawTop] = lines as [string, string, string, string];
  const [dir, commonDir, hooks, top] = await Promise.all([
    gitPath(cwd, rawDir),
    gitPath(cwd, rawCommon),
    gitPath(cwd, rawHooks),
    gitPath(cwd, rawTop),
  ]);
  const config = await realPath(join(dir, "config"));
  const configWorktree = await realPath(join(dir, "config.worktree"));
  const workspace = await realPath(cwd);
  const entry = await realPath(join(top, ".git"));
  const worktree = dir !== commonDir;
  return {
    dir,
    commonDir,
    hooks,
    config,
    configWorktree,
    entry,
    inside: !worktree && isInsideFolder(workspace, dir),
    worktree,
  };
}
