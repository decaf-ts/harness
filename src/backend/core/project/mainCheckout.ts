import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const WORKTREES_MARKER = "/.git/worktrees/";

/**
 * @description Main checkout of a linked git worktree
 * @summary Reads `<path>/.git`; when it is a file with a `gitdir: <dir>` line
 * and `<dir>` contains `/.git/worktrees/`, the main checkout is what stands
 * before that marker. A relative `<dir>` is resolved from the folder. Any
 * failure of the reading gives `undefined`. It runs no program.
 * @param {string} path - the folder to inspect.
 * @return {Promise<string | undefined>} the main checkout path, when `path` is a linked worktree.
 * @function mainCheckoutOf
 * @category Projects
 */
export async function mainCheckoutOf(path: string): Promise<string | undefined> {
  try {
    if (typeof path !== "string" || !path.trim().length) return undefined;
    const folder = resolve(path);
    const content = await readFile(resolve(folder, ".git"), "utf8");
    const line = content
      .split(/\r?\n/)
      .find((entry) => entry.trimStart().startsWith("gitdir:"));
    if (!line) return undefined;
    const raw = line.slice(line.indexOf("gitdir:") + "gitdir:".length).trim();
    if (!raw.length) return undefined;
    const gitdir = resolve(folder, raw);
    const index = gitdir.indexOf(WORKTREES_MARKER);
    if (index <= 0) return undefined;
    return gitdir.slice(0, index);
  } catch {
    return undefined;
  }
}
